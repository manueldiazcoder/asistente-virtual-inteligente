/**
 * ==============================================================================
 * SERVER: el corazón de POST /api/chat.
 * ==============================================================================
 *
 * Único punto del proyecto donde se llama a un modelo real. Lo usan:
 *   - api/chat.ts    → Vercel Serverless Function (vercel dev / producción)
 *   - vite.config.ts → plugin que lo ejecuta en `pnpm dev` (desarrollo)
 *
 * El handler no lee process.env directamente: la recibe como parámetro
 * (inyección de dependencias), así es testeable sin mocks de entorno y
 * portable a cualquier runtime (ADR-0003).
 *
 * Contrato (P2 del PRD):
 *   POST { profileId, messages }
 *     → 200 text/plain en streaming (cabecera X-Assistant-Mode: demo|alibaba)
 *     → 400 / 404 / 502 { error } en JSON
 *     → 429 { error, retryAfter } si se agota el cupo diario por IP (R3)
 *        o la cuota del proveedor (los dos casos llevan retryAfter cuando
 *        se conoce el tiempo de espera)
 */

import { streamText } from "ai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { getProfile } from "../profiles/registry.ts";
import type { AssistantProfile } from "../domain/models.ts";
import {
  clientIp,
  consumeQuote,
  parseDailyLimit,
  type RateLimitEnv,
  type RateLimitResult,
} from "./rate-limit.ts";
import {
  buildModelErrorMessage,
  getModelCandidates,
  getRetiredModelIds,
  isModelNotFoundError,
} from "../infrastructure/ai-models.ts";
import { discoverAliveModel } from "../infrastructure/model-discovery.ts";

/** Entorno que necesita el handler; lo aporta la entrada (api/ o el plugin). */
export interface ChatEnv extends RateLimitEnv {
  /** Key de Alibaba Cloud Model Studio (sin ella: modo demo). */
  ALIBABA_API_KEY?: string;
  /** Base URL del endpoint compatible con OpenAI (default: Singapur). */
  ALIBABA_BASE_URL?: string;
  /** ms de gracia para el primer token antes de pasar a la reserva. */
  FIRST_TOKEN_TIMEOUT_MS?: string;
  /** R7 — tope de tokens de salida (default: MAX_OUTPUT_TOKENS). */
  MAX_OUTPUT_TOKENS?: string;
  /** R7 — tamaño de la ventana de historial (default: HISTORY_WINDOW). */
  HISTORY_WINDOW?: string;
  /** Cadena de modelos de Alibaba en orden de intento (ver ai-models.ts). */
  AI_MODELS?: string;
  /** Interruptor del auto-descubrimiento (ADR-0009): on (default) | off. */
  AI_DISCOVERY?: string;
}

/** Cadencia del modo demo (latencia "de red" + retardo por token). */
export interface DemoTiming {
  latencyMs: number;
  tokenMs: number;
}

const DEFAULT_DEMO_TIMING: DemoTiming = { latencyMs: 600, tokenMs: 50 };

/** R7 — tope de tokens de salida por respuesta. */
export const MAX_OUTPUT_TOKENS = 300;

/** R7 — ventana de historial enviada al modelo (los últimos N mensajes). */
export const HISTORY_WINDOW = 10;

/**
 * Tope al primer token: un modelo colgado (caso real: gemini-flash-latest
 * el 2026-12-27) nunca produce el error "modelo no existe" que activa la
 * reserva, y la cadena se quedaría esperando para siempre. Pasados estos
 * ms sin el primer trozo, se aborta y se intenta el siguiente modelo.
 *
 * OJO: esto NO es configuración — el valor editable vive en `.env`
 * (FIRST_TOKEN_TIMEOUT_MS). Esta constante es solo el colchón por si la
 * variable falta en alguna entrada que no lee `.env` (pnpm start, o una
 * instancia de Vercel sin la casilla marcada): sin ella, un hueco en la
 * config desactivaría la protección en silencio.
 */
export const FIRST_TOKEN_TIMEOUT_MS = 20_000;

/** Endpoint OpenAI-compatible por defecto: Singapur, región con free tier. */
export const DEFAULT_ALIBABA_BASE_URL =
  "https://dashscope-intl.aliyuncs.com/compatible-mode/v1";

/** Entero positivo de env var; si falta o es basura, se usa el default. */
const positiveInt = (raw: string | undefined, fallback: number): number => {
  const value = Number(raw);
  return raw !== undefined &&
    raw.trim() !== "" &&
    Number.isFinite(value) &&
    value > 0
    ? Math.floor(value)
    : fallback;
};

/**
 * Interruptor del auto-descubrimiento (ADR-0009): `AI_DISCOVERY`.
 * Cualquier valor vacío o no reconocido deja el nivel 4 ACTIVADO —
 * apagarlo debe ser una decisión explícita, no un olvido.
 */
const isDiscoveryEnabled = (raw: string | undefined): boolean =>
  !raw || !["off", "false", "0", "no"].includes(raw.trim().toLowerCase());

/** Mensaje aceptado por el endpoint (el cliente no envía ids ni timestamps). */
interface InboundMessage {
  role: "user" | "assistant";
  content: string;
}

const json = (status: number, body: Record<string, unknown>): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });

const textHeaders = (
  mode: "demo" | "alibaba",
  model?: string
): Record<string, string> => ({
  "Content-Type": "text/plain; charset=utf-8",
  "X-Assistant-Mode": mode,
  // Modelo que respondió: permite verificar en producción cuál de la
  // cadena (o cuál descubierto) contestó, sin mirar logs del proveedor.
  ...(model ? { "X-Assistant-Model": model } : {}),
  "Cache-Control": "no-store",
});

const delay = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Oculta claves que una API pudiera filtrar en su mensaje de error
 * (llegan a devolver la key invalidada en el texto).
 */
const redact = (text: string): string =>
  text.replace(/AIza[\w-]{10,}|sk-[A-Za-z0-9_-]{10,}/g, "[clave oculta]");

/** Filtra entradas que no sean mensajes usables (rol + contenido). */
const parseMessages = (raw: unknown[]): InboundMessage[] =>
  raw.filter((m): m is InboundMessage => {
    if (typeof m !== "object" || m === null) return false;
    const { role, content } = m as Record<string, unknown>;
    return (
      (role === "user" || role === "assistant") &&
      typeof content === "string" &&
      content.trim().length > 0
    );
  });

/**
 * Handler principal: valida, resuelve el perfil y decide entre modo demo
 * (sin key) o el modelo real. Nunca lanza: todos los fallos esperables
 * salen como respuesta JSON con su status.
 */
export async function handleChat(
  request: Request,
  env: ChatEnv,
  demoTiming: DemoTiming = DEFAULT_DEMO_TIMING
): Promise<Response> {
  // R3: el límite por IP es lo PRIMERO — guardián del borde, antes de
  // parsear el cuerpo y antes de tocar el proveedor (ADR-0005). Una
  // petición malformada también consume cupo.
  const limit = parseDailyLimit(env.RATE_LIMIT_PER_DAY);
  let rate: RateLimitResult | null = null;
  if (limit > 0) {
    rate = await consumeQuote(env, clientIp(request), limit);
    if (!rate.allowed) return rateLimitResponse(limit, rate);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json(400, { error: "El cuerpo debe ser JSON válido." });
  }

  const { profileId, messages } = (body ?? {}) as {
    profileId?: unknown;
    messages?: unknown;
  };

  if (typeof profileId !== "string" || !Array.isArray(messages)) {
    return json(400, {
      error: "Se espera { profileId: string, messages: [...] }.",
    });
  }

  const parsed = parseMessages(messages);
  if (parsed.length === 0) {
    return json(400, {
      error:
        "messages no contiene mensajes válidos (role user|assistant con content no vacío).",
    });
  }

  let profile: AssistantProfile;
  try {
    profile = getProfile(profileId);
  } catch (error) {
    return json(404, {
      error: error instanceof Error ? error.message : "Perfil desconocido.",
    });
  }

  // R7: tope de salida y ventana de historial configurables por env
  // var (PRD: "configurable"); por defecto 300 tokens y 10 mensajes.
  const maxOutputTokens = positiveInt(env.MAX_OUTPUT_TOKENS, MAX_OUTPUT_TOKENS);
  const historyWindow = positiveInt(env.HISTORY_WINDOW, HISTORY_WINDOW);

  // R7: al modelo solo viajan los últimos `historyWindow` mensajes.
  const windowed = parsed.slice(-historyWindow);

  const response = env.ALIBABA_API_KEY
    ? await liveResponse(profile, windowed, {
        apiKey: env.ALIBABA_API_KEY,
        baseURL: env.ALIBABA_BASE_URL || DEFAULT_ALIBABA_BASE_URL,
        maxOutputTokens,
        firstTokenTimeoutMs: positiveInt(
          env.FIRST_TOKEN_TIMEOUT_MS,
          FIRST_TOKEN_TIMEOUT_MS
        ),
        modelsEnv: env.AI_MODELS,
        discovery: isDiscoveryEnabled(env.AI_DISCOVERY),
      })
    : demoResponse(profile, parsed, demoTiming);

  // Telemetría mínima del cupo en las respuestas exitosas (R3).
  if (rate) {
    response.headers.set("X-RateLimit-Limit", String(limit));
    response.headers.set("X-RateLimit-Remaining", String(rate.remaining));
  }
  return response;
}

/** 429 del límite diario: JSON con retryAfter + cabeceras estándar (R3). */
const rateLimitResponse = (limit: number, rate: RateLimitResult): Response => {
  const response = json(429, {
    error: `Se agotó el cupo diario de ${limit} consultas.`,
    retryAfter: rate.retryAfter,
  });
  response.headers.set("Retry-After", String(rate.retryAfter));
  response.headers.set("X-RateLimit-Limit", String(limit));
  response.headers.set("X-RateLimit-Remaining", "0");
  return response;
};

/** Modo demo: streaming de las demoReplies del perfil, sin red (ADR-0003). */
const demoResponse = (
  profile: AssistantProfile,
  messages: InboundMessage[],
  timing: DemoTiming
): Response => {
  const last = messages[messages.length - 1].content.toLowerCase();
  const match = profile.demoReplies.find((reply) =>
    reply.keywords.some((keyword) => last.includes(keyword))
  );
  const reply = match ? match.response : profile.fallbackReply;

  const encoder = new TextEncoder();
  const words = reply.split(" ");
  let index = 0;

  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (index === 0 && timing.latencyMs > 0) {
        await delay(timing.latencyMs);
      }
      if (index >= words.length) {
        controller.close();
        return;
      }
      controller.enqueue(encoder.encode(`${words[index++]} `));
      if (timing.tokenMs > 0) await delay(timing.tokenMs);
    },
  });

  return new Response(stream, { headers: textHeaders("demo") });
};

/** Resultado de un intento de modelo: guía qué hace el handler después. */
type AttemptOutcome =
  /** El modelo respondió (o terminó vacío): se devuelve la Response. */
  | { kind: "responded"; response: Response }
  /** Modelo retirado o colgado: se baja a la siguiente reserva. */
  | { kind: "gone"; error: unknown }
  /** Cuota agotada de ESTE modelo (la cuota es por modelo, ADR-0009). */
  | { kind: "quota"; error: unknown }
  /** Clave inválida, red u otro fallo: sale de inmediato, sin reservas. */
  | { kind: "failed"; error: unknown };

/**
 * Modo real: streaming desde Alibaba (Model Studio) con los topes de
 * R7. Se lee el primer trozo ANTES de devolver la Response: así un
 * fallo inicial (cuota agotada, clave inválida) sale con su status
 * correcto en vez de romper un stream ya iniciado.
 *
 * Cadena de rescate en 4 niveles (ADR-0008 + ADR-0009):
 *   1. AI_MODELS (env) → 2. catálogo → 3. registro → 4. discovery
 * El nivel 4 consulta GET /models con la misma key y sondea candidatos
 * de texto hasta encontrar uno con cuota viva.
 */
const liveResponse = async (
  profile: AssistantProfile,
  messages: InboundMessage[],
  options: {
    apiKey: string;
    baseURL: string;
    maxOutputTokens: number;
    firstTokenTimeoutMs: number;
    /** Cadena de modelos del entorno (`AI_MODELS`), si la hay (ADR-0008). */
    modelsEnv?: string;
    /** Nivel 4 activo (ADR-0009, default: on). */
    discovery?: boolean;
  }
): Promise<Response> => {
  const {
    apiKey,
    baseURL,
    maxOutputTokens,
    firstTokenTimeoutMs,
    modelsEnv,
    discovery = true,
  } = options;
  const modelMessages = messages.map((m) => ({
    role: m.role as "user" | "assistant" | "system",
    content: m.content,
  }));

  // Un solo provider (ADR-0007): endpoint compatible con OpenAI de
  // Model Studio. `enable_thinking: false` porque con el tope de 300
  // tokens de R7 el razonamiento se comería la respuesta — verificado
  // en vivo con deepseek y qwen: sin reasoning_content, respuesta
  // completa dentro del tope.
  const provider = createOpenAICompatible({
    name: "alibaba",
    baseURL,
    apiKey,
    transformRequestBody: (body) => ({ ...body, enable_thinking: false }),
  });

  /**
   * Intenta UN modelo y clasifica el resultado. No decide el flujo:
   * eso lo hace el bucle de la cadena (y el rescate del nivel 4).
   *
   * OJO (AI SDK v5): los errores NO llegan lanzados — el SDK los entrega
   * por `onError` y CIERRA el stream (read() → done). Sin capturarlos, un
   * fallo de la API se interpretaría como "respuesta vacía" → 200.
   */
  const attemptModel = async (modelId: string): Promise<AttemptOutcome> => {
    let apiError: unknown;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const { textStream } = streamText({
        model: provider.chatModel(modelId),
        system: profile.systemPrompt,
        messages: modelMessages,
        maxOutputTokens,
        abortSignal: controller.signal,
        onError: ({ error }) => {
          apiError = error;
        },
      });
      const reader = textStream.getReader();

      // Tope al primer token: si no llega nada en el plazo, se aborta
      // y se pasa al siguiente modelo (la lección de gemini-flash-latest:
      // un cuelgue no dispara por sí solo el patrón "modelo no existe").
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(
            new FirstTokenTimeoutError(
              `Sin primer token del modelo ${modelId} en ${firstTokenTimeoutMs} ms (¿cuelgue del proveedor?).`
            )
          );
        }, firstTokenTimeoutMs);
      });
      const readPromise = reader.read();
      // Si gana el timeout, el rechazo posterior del read abortado no
      // debe quedar como promesa sin manejar.
      void readPromise.catch(() => undefined);

      const first = await Promise.race([readPromise, timeout]);
      if (first.done) {
        if (apiError === undefined) {
          // El modelo no generó ningún token: vacío legítimo, no error.
          return {
            kind: "responded",
            response: new Response("", {
              headers: textHeaders("alibaba", modelId),
            }),
          };
        }
        if (isModelNotFoundError(apiError))
          return { kind: "gone", error: apiError };
        if (isQuotaError(apiError)) return { kind: "quota", error: apiError };
        return { kind: "failed", error: apiError };
      }
      return {
        kind: "responded",
        response: new Response(pumpFrom(reader, first.value), {
          headers: textHeaders("alibaba", modelId),
        }),
      };
    } catch (error) {
      // Cuelgue del modelo: se intenta la siguiente reserva.
      if (error instanceof FirstTokenTimeoutError)
        return { kind: "gone", error };
      // El SDK v5 casi nunca lanza; se cubre el caso (errores síncronos).
      if (isModelNotFoundError(error)) return { kind: "gone", error };
      if (isQuotaError(error)) return { kind: "quota", error };
      return { kind: "failed", error };
    } finally {
      clearTimeout(timer);
    }
  };

  const attempted: string[] = [];
  let lastError: unknown;
  let quotaError: unknown;

  // Se intenta el modelo preferido y, si la API dice que ya no existe
  // (o se cuelga sin responder), se baja a la siguiente reserva. La
  // cuota agotada TAMBIÉN baja: Alibaba da 1M de tokens por modelo, así
  // que un modelo sin cuota no implica que la reserva esté sin cuota
  // (caso real 2027-01-01: deepseek sin cuota, qwen4 con ella). Solo
  // fallos ajenos al modelo (clave, red) salen de inmediato.
  for (const modelId of getModelCandidates("alibaba", {
    AI_MODELS: modelsEnv,
  })) {
    attempted.push(modelId);
    const outcome = await attemptModel(modelId);
    if (outcome.kind === "responded") return outcome.response;
    if (outcome.kind === "failed") return errorResponse(outcome.error);
    if (outcome.kind === "quota") {
      quotaError = outcome.error;
      continue;
    }
    lastError = outcome.error; // gone
  }

  // Nivel 4 (ADR-0009): la cadena entera se agotó — auto-descubrimiento.
  // GET /models con la misma key, candidatos de texto que no estén en la
  // cadena ni retirados, sondas baratas (10 tokens) hasta MAX_PROBES.
  if (discovery) {
    const discovered = await discoverAliveModel({
      apiKey,
      baseURL,
      excluded: attempted,
      retired: getRetiredModelIds("alibaba"),
    });
    if (discovered) {
      attempted.push(discovered);
      const outcome = await attemptModel(discovered);
      if (outcome.kind === "responded") {
        outcome.response.headers.set("X-Assistant-Discovered", "true");
        return outcome.response;
      }
      // El descubierto también falló: NO se reintenta discovery (evita
      // bucles); se cae en el error de abajo.
      if (outcome.kind === "failed") return errorResponse(outcome.error);
      if (outcome.kind === "quota") quotaError = outcome.error;
      else lastError = outcome.error;
    }
  }

  // Sin rescate: ¿hubo cuota agotada en algún intento? → 429 con su
  // mensaje; si todo fue modelo retirado/colgado → 502 accionable.
  if (quotaError !== undefined) return errorResponse(quotaError);
  return json(502, {
    error: buildModelErrorMessage("alibaba", attempted, lastError),
  });
};

/** Marca un fallo por cuelgue del primer token (no es error de modelo). */
class FirstTokenTimeoutError extends Error {}

/** Convierte el stream de strings del SDK en bytes listos para HTTP. */
const pumpFrom = (
  reader: ReadableStreamDefaultReader<string>,
  first: string
): ReadableStream<Uint8Array> => {
  const encoder = new TextEncoder();
  let primed = false;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        if (!primed) {
          primed = true;
          controller.enqueue(encoder.encode(first));
          return;
        }
        const { done, value } = await reader.read();
        if (done) controller.close();
        else controller.enqueue(encoder.encode(value));
      } catch (error) {
        controller.error(error);
      }
    },
  });
};

/** Errores de la API que significan "cuota agotada" (mapeados a 429). */
const QUOTA_PATTERNS = [
  /quota/i,
  /rate.?limit/i,
  /\b429\b/,
  /resource.?exhausted/i,
  /too many requests/i,
  // Texto literal de Alibaba con Free Quota Only activo (documentación
  // oficial de Model Studio): HTTP 403 "The free tier of the model has
  // been exhausted", código AllocationQuota.FreeTierOnly. Sin estos
  // patrones saldría como 502 genérico en vez de 429 accionable.
  /free.?tier/i,
  /allocationquota/i,
];

/** ¿Este error significa "cuota agotada" (→429)? Extraído para que el
 *  handler distinga cuota de fallo de modelo antes de decidir. */
const isQuotaError = (error: unknown): boolean => {
  const reason = redact(error instanceof Error ? error.message : String(error));
  const statusCode = (error as { statusCode?: number } | null)?.statusCode;
  return (
    statusCode === 429 || QUOTA_PATTERNS.some((pattern) => pattern.test(reason))
  );
};

const errorResponse = (error: unknown): Response => {
  if (isQuotaError(error)) {
    return json(429, {
      error:
        "Se agotó la cuota de la API de Alibaba. Vuelve a intentarlo más tarde.",
    });
  }
  const reason = redact(error instanceof Error ? error.message : String(error));
  return json(502, { error: `El proveedor de IA falló: ${reason}` });
};
