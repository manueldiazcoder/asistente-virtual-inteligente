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
 *     → 200 text/plain en streaming (cabecera X-Assistant-Mode: demo|gemini)
 *     → 400 / 404 / 502 { error } en JSON
 *     → 429 { error, retryAfter } si se agota el cupo diario por IP (R3)
 *        o la cuota del proveedor (los dos casos llevan retryAfter cuando
 *        se conoce el tiempo de espera)
 */

import { streamText } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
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
  isModelNotFoundError,
} from "../infrastructure/ai-models.ts";

/** Entorno que necesita el handler; lo aporta la entrada (api/ o el plugin). */
export interface ChatEnv extends RateLimitEnv {
  GEMINI_API_KEY?: string;
  /** R7 — tope de tokens de salida (default: MAX_OUTPUT_TOKENS). */
  MAX_OUTPUT_TOKENS?: string;
  /** R7 — tamaño de la ventana de historial (default: HISTORY_WINDOW). */
  HISTORY_WINDOW?: string;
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

const textHeaders = (mode: "demo" | "gemini"): Record<string, string> => ({
  "Content-Type": "text/plain; charset=utf-8",
  "X-Assistant-Mode": mode,
  "Cache-Control": "no-store",
});

const delay = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Oculta claves que una API pudiera filtrar en su mensaje de error
 * (Gemini llega a devolver la key invalidada en el texto).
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

  const response = env.GEMINI_API_KEY
    ? await liveResponse(profile, windowed, env.GEMINI_API_KEY, maxOutputTokens)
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

/**
 * Modo real: streaming desde Gemini con los topes de R7. Se lee el
 * primer trozo ANTES de devolver la Response: así un fallo inicial
 * (cuota agotada, clave inválida) sale con su status correcto en vez de
 * romper un stream ya iniciado.
 */
const liveResponse = async (
  profile: AssistantProfile,
  messages: InboundMessage[],
  apiKey: string,
  maxOutputTokens: number
): Promise<Response> => {
  const modelMessages = messages.map((m) => ({
    role: m.role as "user" | "assistant" | "system",
    content: m.content,
  }));
  const attempted: string[] = [];
  let lastError: unknown;

  // Se intenta el modelo preferido y, si la API dice que ya no existe, se
  // baja a la siguiente reserva. Otros fallos (cuota, clave, red) no tienen
  // nada que ver con el modelo, así que salen de inmediato.
  //
  // OJO (AI SDK v5): los errores NO llegan lanzados — el SDK los entrega
  // por `onError` y CIERRA el stream (read() → done). Sin capturarlos, un
  // fallo de la API se interpretaría como "respuesta vacía" → 200.
  for (const modelId of getModelCandidates("gemini")) {
    attempted.push(modelId);
    let apiError: unknown;
    try {
      const { textStream } = streamText({
        model: createGoogleGenerativeAI({ apiKey }).chat(modelId),
        system: profile.systemPrompt,
        messages: modelMessages,
        maxOutputTokens,
        onError: ({ error }) => {
          apiError = error;
        },
      });
      const reader = textStream.getReader();
      const first = await reader.read();
      if (first.done) {
        if (apiError === undefined) {
          // El modelo no generó ningún token: vacío legítimo, no error.
          return new Response("", { headers: textHeaders("gemini") });
        }
        if (isModelNotFoundError(apiError)) {
          lastError = apiError;
          continue; // modelo retirado: se intenta la reserva
        }
        return errorResponse(apiError);
      }
      return new Response(pumpFrom(reader, first.value), {
        headers: textHeaders("gemini"),
      });
    } catch (error) {
      // El SDK v5 casi nunca lanza; se cubre el caso (errores síncronos).
      if (!isModelNotFoundError(error)) return errorResponse(error);
      lastError = error;
    }
  }

  return json(502, {
    error: buildModelErrorMessage("gemini", attempted, lastError),
  });
};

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
];

const errorResponse = (error: unknown): Response => {
  const reason = redact(error instanceof Error ? error.message : String(error));
  const statusCode = (error as { statusCode?: number } | null)?.statusCode;
  if (statusCode === 429 || QUOTA_PATTERNS.some((pattern) => pattern.test(reason))) {
    return json(429, {
      error:
        "Se agotó la cuota de la API de Gemini. Vuelve a intentarlo más tarde.",
    });
  }
  return json(502, { error: `El proveedor de IA falló: ${reason}` });
};
