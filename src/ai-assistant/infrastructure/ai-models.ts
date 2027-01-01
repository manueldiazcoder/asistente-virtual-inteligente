/**
 * ==============================================================================
 * CAPA 2: INFRASTRUCTURE
 * Registro central de modelos por proveedor.
 * ==============================================================================
 *
 * Único punto del proyecto donde se declara qué modelo usa cada proveedor.
 * Cuando un proveedor retire un modelo, se cambia aquí y en ningún otro sitio.
 *
 * Cada proveedor tiene un modelo preferido y una lista de reservas: si la API
 * responde que el modelo no existe, se intenta la siguiente reserva antes de
 * fallar. Eso evita que una retirada de modelo deje el asistente inservible.
 *
 * Documentación oficial consultada (2026-10-12):
 *   OpenAI:    https://developers.openai.com/api/docs/models
 *   Anthropic: https://platform.claude.com/docs/en/models/overview
 *   Gemini:    https://ai.google.dev/gemini-api/docs/models
 *   Alibaba:   https://www.alibabacloud.com/help/en/model-studio/model-pricing
 *              (verificado en vivo el 2026-12-27 con la key del proyecto)
 */

import { MODEL_CATALOG } from "./ai-models.config.ts";

export type RealProviderId = "openai" | "claude" | "gemini" | "alibaba";

export interface ProviderModelConfig {
  /** Nombre del proveedor tal como aparece en los mensajes de error. */
  readonly label: string;
  /** Modelo preferido. */
  readonly primary: string;
  /** Modelos de reserva, en orden de preferencia. */
  readonly fallbacks: readonly string[];
  /** Dónde mirar los identificadores vigentes. */
  readonly docsUrl: string;
  /** Última fecha en que este registro se contrastó con la documentación oficial. */
  readonly lastVerified: string;
}

export const AI_MODELS: Record<RealProviderId, ProviderModelConfig> = {
  openai: {
    label: "OpenAI",
    // Alias de Chat Completions que OpenAI actualiza solo hacia el último modelo
    // de su familia de chat. Evita quedarse sin modelo cuando sacan una versión.
    primary: "gpt-5.1-chat-latest",
    fallbacks: ["gpt-4o", "gpt-4o-mini"],
    docsUrl: "https://developers.openai.com/api/docs/models",
    lastVerified: "2026-10-12",
  },
  claude: {
    label: "Anthropic Claude",
    // ID sin fecha: snapshot fijo. Retiro comprometido no antes de 2027-09-28.
    primary: "claude-sonnet-5-5",
    // Legacy listados como "still available" en la documentación oficial.
    fallbacks: ["claude-sonnet-4-5", "claude-haiku-4-5"],
    docsUrl: "https://platform.claude.com/docs/en/models/overview",
    lastVerified: "2026-10-12",
  },
  gemini: {
    label: "Google Gemini",
    // Alias oficial de Google: apunta siempre al último Flash disponible.
    //
    // OJO (verificación en vivo 2026-12-27): `gemini-flash-latest` se
    // cuelga SIN responder en esta cuenta (5/5 intentos sin primer
    // byte), así que no va en la cadena: un modelo que cuelga bloquea
    // el handler a la espera del primer token. Primero va el alias
    // verificado en funcionamiento; los fallbacks fallan rápido
    // (404/retirado) en lugar de colgarse.
    primary: "gemini-3.5-flash",
    fallbacks: ["gemini-flash-lite-latest", "gemini-2.5-flash"],
    docsUrl: "https://ai.google.dev/gemini-api/docs/models",
    lastVerified: "2026-12-27",
  },
  alibaba: {
    label: "Alibaba (DeepSeek/Qwen)",
    // OJO: esto es solo el ÚLTIMO RECURSO. La cadena real se resuelve en
    // getModelCandidates(): primero AI_MODELS (.env / dashboard de Vercel),
    // después el catálogo (ai-models.config.ts) y solo si faltan ambos,
    // este registro. Preferido verificado en vivo el 2027-01-01: HTTP 200
    // en 1.5 s con la key del proyecto (Model Studio, Singapur).
    primary: "qwen4-35b-a3b",
    fallbacks: ["qwen3.8-flash", "qwen4-max"],
    docsUrl: "https://www.alibabacloud.com/help/en/model-studio/model-pricing",
    lastVerified: "2027-01-01",
  },
};

/**
 * Devuelve la cadena de modelos de un proveedor, en orden de intento.
 *
 * Resolución en tres niveles (de mayor a menor precedencia):
 *   1. `AI_MODELS` en el entorno ("modelo1,modelo2"): un solo sitio para
 *      cambiar la cadena activa — .env en local, dashboard de Vercel en
 *      producción. No hay que tocar código.
 *   2. Catálogo ai-models.config.ts: alternativas documentadas por los
 *      devs (con su fecha de expiración), excluyendo las `retired`.
 *   3. Registro en código: último recurso si falta todo lo anterior.
 */
export const getModelCandidates = (
  provider: RealProviderId,
  env: Record<string, string | undefined> = process.env
): readonly string[] => {
  //1) Override por variable de entorno (aplica al proveedor vivo: alibaba).
  if (provider === "alibaba") {
    const fromEnv = (env.AI_MODELS ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean);
    if (fromEnv.length > 0) return fromEnv;
  }

  //2) Catálogo de alternativas, sin las marcadas como retiradas.
  const fromCatalog = (MODEL_CATALOG[provider]?.models ?? [])
    .filter((model) => !model.retired)
    .map((model) => model.id);
  if (fromCatalog.length > 0) return fromCatalog;

  //3) Registro en código (último recurso).
  const config = AI_MODELS[provider];
  return [config.primary, ...config.fallbacks];
};

/** Patrones que las tres APIs usan para decir que un modelo no existe. */
const MODEL_NOT_FOUND_PATTERNS = [
  "model_not_found",
  "does not exist",
  // Texto literal de Google para un modelo retirado a cuentas nuevas
  // (verificado en vivo 2026-12-27): "is no longer available to new
  // users". Sin este patrón, un modelo retirado no activa la reserva.
  "is no longer available",
  "no se encontró el modelo",
  "model: ",
  "not_found_error",
  "is not found",
  "no models found",
  "unsupported model",
  "is unsupported",
  // Texto literal de Alibaba DashScope para un ID retirado del catálogo
  // (verificado en vivo 2026-12-27): "Model not exist." — no coincide
  // con "does not exist", así que sin este patrón la reserva no salta.
  "model not exist",
  "model not found",
];

/**
 * Detecta si un error significa "ese modelo ya no existe o no está disponible
 * para esta cuenta". El resto de fallos (clave inválida, sin saldo, red) se
 * dejan pasar tal cual: no tienen nada que ver con el modelo.
 */
export const isModelNotFoundError = (error: unknown): boolean => {
  if (!(error instanceof Error)) return false;
  const message = error.message.toLowerCase();
  return MODEL_NOT_FOUND_PATTERNS.some((pattern) =>
    message.includes(pattern.toLowerCase())
  );
};

/**
 * Mensaje de error accionable: dice qué falló, qué modelos se intentaron y
 * dónde cambiarlos. Pensado para leerse en consola en mitad de una entrevista
 * y arreglarse en un minuto.
 */
export const buildModelErrorMessage = (
  provider: RealProviderId,
  attempted: readonly string[],
  cause: unknown
): string => {
  const config = AI_MODELS[provider];
  const reason = cause instanceof Error ? cause.message : String(cause);

  return [
    `${config.label}: no se pudo generar respuesta con ninguno de los modelos configurados.`,
    `Modelos intentados: ${attempted.join(", ")}.`,
    `Causa reportada por la API: ${reason}`,
    "",
    "Qué hacer:",
    `1. Abre ${config.docsUrl} y copia un identificador vigente para ${config.label}.`,
    '2. Ponlo en .env → AI_MODELS="modelo-nuevo,modelos-reserva" (en Vercel: Settings → Environment Variables).',
    "3. Documenta la alternativa con su expiración en src/ai-assistant/infrastructure/ai-models.config.ts.",
    "",
    `Última verificación del catálogo: ${config.lastVerified}.`,
  ].join("\n");
};

/**
 * IDs `retired` del catálogo de un proveedor: referencias históricas que
 * NO deben gastar intentos ni en la cadena ni en el auto-descubrimiento
 * del nivel 4 (ADR-0009).
 */
export const getRetiredModelIds = (
  provider: RealProviderId
): readonly string[] =>
  (MODEL_CATALOG[provider]?.models ?? [])
    .filter((model) => model.retired)
    .map((model) => model.id);
