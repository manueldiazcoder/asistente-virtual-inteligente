/**
 * ==============================================================================
 * CAPA 2: INFRASTRUCTURE — Auto-descubrimiento de modelos vivos (ADR-0009).
 * ==============================================================================
 *
 * Cuando la cadena configurada (AI_MODELS → catálogo → registro) se agota,
 * este módulo consulta `GET /models` con la misma API key, filtra los
 * candidatos de texto y sondea de a uno hasta encontrar uno con cuota viva.
 * Es el mismo flujo manual que se hizo el 2027-01-01 para rearmar la cadena
 * (deepseek y qwen3.5 habían agotado su cuota), automatizado.
 *
 * Tres reglas de seguridad:
 *   - Sonda barata: probe de 10 tokens con timeout corto; solo se usan
 *     máx. MAX_PROBES candidatos por descubrimiento.
 *   - Los `retired` del catálogo local y los ya intentados no se prueban
 *     (no se gasta cuota en algo que se sabe caído).
 *   - Caché en memoria: el modelo vivo encontrado se reutiliza durante
 *     CACHE_TTL_MS sin volver a listar ni a sondear.
 *
 * Nota: "aparecer en /models" no implica tener cuota — por eso el probe
 * real es imprescindible (deepseek-v4-flash-0731 aparecía en la lista y
 * devolvía 403 insufficient_quota).
 */

/** Endpoint OpenAI-compatible por defecto (misma región que el handler). */
export const DEFAULT_BASE_URL =
  "https://dashscope-intl.aliyuncs.com/compatible-mode/v1";

/** Candidatos sondeados como máximo por descubrimiento. */
export const MAX_PROBES = 3;

/** ms de gracia del probe antes de dar el candidato por colgado. */
export const PROBE_TIMEOUT_MS = 15_000;

/** Vigencia del modelo descubierto en memoria. */
export const DISCOVERY_CACHE_TTL_MS = 10 * 60_000;

/**
 * IDs que NO son chat de texto: embeddings, audio, imagen, visión,
 * realtime, omni (multimodal), OCR, rerank, búsqueda e investigación.
 * Probarlos como "reserva" daría respuestas rotas o errores.
 */
const NON_CHAT_PATTERNS = [
  /embedding/i,
  /audio/i,
  /image/i,
  /video/i,
  /realtime/i,
  /omni/i,
  /ocr/i,
  /tts/i,
  /asr/i,
  /rerank/i,
  /search/i,
  /wan/i, // wanx/wan: difusión de imagen/video
  /diffusion/i,
  /vl[-.]/i, // qwen3-vl, qwen-vl: visión
  /vision/i,
  /mindlab/i,
  /decision[-.]?model/i,
];

/**
 * Familias preferidas, EN ORDEN de sonda: qwen4 (el preferido verificado
 * en vivo el 2027-01-01) va primero; el índice en esta lista es el score.
 * El resto de familias de texto quedan después, con el orden del
 * catálogo /models (Array.sort es estable).
 */
const PREFERRED_PATTERNS = [
  /^qwen4-/i,
  /^qwen3\.8/i,
  /^deepseek-v4\.1/i,
  /^glm-5/i,
  /^kimi/i,
];

/** ¿Este ID parece un modelo de chat de texto usable como reserva? */
export const isTextChatModel = (id: string): boolean =>
  NON_CHAT_PATTERNS.every((pattern) => !pattern.test(id));

/** Score de sonda: índice en las familias preferidas; el resto, al final. */
const preferenceScore = (id: string): number => {
  const index = PREFERRED_PATTERNS.findIndex((pattern) => pattern.test(id));
  return index === -1 ? PREFERRED_PATTERNS.length : index;
};

/** Opciones del descubrimiento; fetch y reloj se inyectan para tests. */
export interface DiscoveryOptions {
  readonly apiKey: string;
  readonly baseURL?: string;
  /** IDs ya intentados en la cadena actual (no volver a probarlos). */
  readonly excluded?: readonly string[];
  /** IDs `retired` del catálogo local (no gasta cuota en ellos). */
  readonly retired?: readonly string[];
  readonly maxProbes?: number;
  readonly probeTimeoutMs?: number;
  /** Para simular el paso del tiempo en tests del caché. */
  readonly now?: number;
  readonly fetchImpl?: typeof fetch;
}

/**
 * Candidatos a sondear, en orden: sin repetidos, sin los excluidos ni
 * retirados, solo chat de texto, con las familias preferidas primero.
 * Función pura: es la pieza central de los tests.
 */
export const rankDiscoveryCandidates = (
  ids: readonly string[],
  options: { excluded?: readonly string[]; retired?: readonly string[] } = {}
): string[] => {
  const { excluded = [], retired = [] } = options;
  const seen = new Set<string>();
  return ids
    .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
    .filter((id) => {
      if (excluded.includes(id) || retired.includes(id)) return false;
      if (seen.has(id)) return false;
      seen.add(id);
      return isTextChatModel(id);
    })
    .sort((a, b) => preferenceScore(a) - preferenceScore(b));
};

/** `GET /models` → IDs disponibles para la key. Nunca lanza. */
export const listModelIds = async (
  apiKey: string,
  baseURL: string,
  fetchImpl: typeof fetch = fetch
): Promise<string[]> => {
  try {
    const response = await fetchImpl(`${baseURL}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!response.ok) return [];
    const payload = (await response.json()) as { data?: unknown };
    if (!Array.isArray(payload?.data)) return [];
    return payload.data
      .map((entry) => (entry as { id?: unknown } | null)?.id)
      .filter((id): id is string => typeof id === "string");
  } catch {
    return [];
  }
};

/** ¿Responde el modelo con cuota? Probe de 10 tokens; nunca lanza. */
export type ProbeVerdict =
  /**200: responde y tiene cuota. */
  | "alive"
  /** 403: en catálogo pero sin cuota free (caso deepseek 2027-01-01). */
  | "no-quota"
  /** 404/400: fuera de catálogo o ID inválido. */
  | "gone"
  /** Timeout, red,401 u otro estado: no se pudo determinar. */
  | "failed";

export interface ProbeResult {
  readonly verdict: ProbeVerdict;
  /** HTTP del proveedor, si lo hubo (para la tabla del script). */
  readonly status?: number;
}

/** Sonda barata de10 tokens contra un modelo concreto. Nunca lanza. */
export const probeModel = async (
  model: string,
  options: {
    apiKey: string;
    baseURL: string;
    probeTimeoutMs: number;
    fetchImpl: typeof fetch;
  }
): Promise<ProbeResult> => {
  const { apiKey, baseURL, probeTimeoutMs, fetchImpl } = options;
  try {
    const response = await fetchImpl(`${baseURL}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: "Responde solo con: OK" }],
        max_tokens: 10,
        enable_thinking: false,
      }),
      signal: AbortSignal.timeout(probeTimeoutMs),
    });
    if (response.ok) return { verdict: "alive", status: response.status };
    if (response.status === 403) return { verdict: "no-quota", status: 403 };
    if (response.status === 404 || response.status === 400)
      return { verdict: "gone", status: response.status };
    return { verdict: "failed", status: response.status };
  } catch {
    return { verdict: "failed" };
  }
};

/** Modelo vivo encontrado recientemente (evita re-descubrir en cada 502). */
let discoveredCache: { model: string; at: number } | null = null;

/** Limpia el caché (tests y reinicios de lógica). */
export const resetDiscoveryCache = (): void => {
  discoveredCache = null;
};

/**
 * Busca un modelo con cuota viva entre los disponibles para la key.
 * Orden: caché vigente → lista /models → rankea → sonda hasta MAX_PROBES.
 * Devuelve el ID del primer modelo que responda, o null.
 */
export const discoverAliveModel = async (
  options: DiscoveryOptions
): Promise<string | null> => {
  const {
    apiKey,
    baseURL = DEFAULT_BASE_URL,
    excluded = [],
    retired = [],
    maxProbes = MAX_PROBES,
    probeTimeoutMs = PROBE_TIMEOUT_MS,
    now = Date.now(),
    fetchImpl = fetch,
  } = options;
  const probeOptions = { apiKey, baseURL, probeTimeoutMs, fetchImpl };

  //1) Caché: un solo probe antes de volver a consultar /models.
  if (
    discoveredCache &&
    now - discoveredCache.at < DISCOVERY_CACHE_TTL_MS &&
    !excluded.includes(discoveredCache.model)
  ) {
    if ((await probeModel(discoveredCache.model, probeOptions)).verdict === "alive") {
      return discoveredCache.model;
    }
    discoveredCache = null;
  }

  //2) Catálogo vivo del proveedor → candidatos → sondas.
  const ids = await listModelIds(apiKey, baseURL, fetchImpl);
  const candidates = rankDiscoveryCandidates(ids, { excluded, retired }).slice(
    0,
    maxProbes
  );

  for (const model of candidates) {
    if ((await probeModel(model, probeOptions)).verdict === "alive") {
      discoveredCache = { model, at: now };
      return model;
    }
  }
  return null;
};

/** Fila de la auditoría manual (`pnpm models:discover`). */
export interface AuditEntry {
  readonly id: string;
  readonly verdict: ProbeVerdict;
  readonly status?: number;
}

/**
 * Auditoría de mantenimiento: sondea TODOS los modelos de chat de texto
 * disponibles para la key y devuelve su veredicto, en orden de familia
 * preferida. Es el mismo flujo que el nivel 4, pero exhaustivo y sin
 * caché — pensado para correrlo a mano ANTES de que la cadena se agote.
 *
 * No excluye los `retired`: el valor de la auditoría es ver siguen
 * caídos o volvieron a la vida.
 */
export const auditModelCatalog = async (
  options: DiscoveryOptions
): Promise<AuditEntry[]> => {
  const {
    apiKey,
    baseURL = DEFAULT_BASE_URL,
    maxProbes = Number.POSITIVE_INFINITY,
    probeTimeoutMs = PROBE_TIMEOUT_MS,
    fetchImpl = fetch,
  } = options;
  const probeOptions = { apiKey, baseURL, probeTimeoutMs, fetchImpl };

  const ids = await listModelIds(apiKey, baseURL, fetchImpl);
  const candidates = rankDiscoveryCandidates(ids).slice(0, maxProbes);

  const entries: AuditEntry[] = [];
  for (const id of candidates) {
    const probe = await probeModel(id, probeOptions);
    entries.push({ id, verdict: probe.verdict, status: probe.status });
  }
  return entries;
};
