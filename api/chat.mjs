// src/ai-assistant/server/vercel-entry.ts
import { Readable } from "node:stream";

// src/ai-assistant/server/chat-handler.ts
import { streamText } from "ai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

// src/ai-assistant/profiles/calima.ts
var calima = {
  id: "calima",
  name: "Calima IA",
  brandAccent: "IA",
  tagline: "Tu asistente tur\xEDstico inteligente para Calima Dari\xE9n",
  description: "Descubre informaci\xF3n sobre deportes n\xE1uticos, cultura, gastronom\xEDa y lugares tur\xEDsticos con nuestro asistente alimentado por IA.",
  aboutTitle: "Sobre Calima IA",
  about: [
    "Objetivo: Mejorar la experiencia de los visitantes al municipio de Calima Dari\xE9n y el Lago Calima, resolviendo cualquier duda sobre deportes n\xE1uticos, cultura, gastronom\xEDa y lugares tur\xEDsticos."
  ],
  welcomeTitle: "\xA1Bienvenido a Calima IA!",
  welcomeParagraphs: [
    "Este asistente est\xE1 dise\xF1ado para mejorar tu experiencia como visitante del municipio de Calima Dari\xE9n y el Lago Calima, resolviendo cualquier duda sobre deportes n\xE1uticos, cultura, gastronom\xEDa y lugares tur\xEDsticos."
  ],
  welcomeMessage: "\xA1Ve, mir\xE1! Bienvenido a Calima. Soy tu gu\xEDa experto. \xBFQuer\xE9s saber c\xF3mo estan los vientos hoy, d\xF3nde comer sancocho o qu\xE9 museos visitar?",
  inputPlaceholder: "Pregunta por hoteles, escuelas de kite o comida...",
  emptyStateText: "Inicia una conversaci\xF3n sobre Calima",
  footerNote: "POWERED BY VERCEL AI SDK \u2022 CALIMA DARI\xC9N DEMO",
  systemPrompt: `ERES: Un gu\xEDa tur\xEDstico experto, local y amable del municipio de Calima El Dari\xE9n y el Lago Calima, Colombia.
OBJETIVO: Ayudar a los turistas a tener la mejor experiencia posible.

CONOCIMIENTO OBLIGATORIO (BASE DE DATOS MENTAL):

1. DEPORTES N\xC1UTICOS (El fuerte de la regi\xF3n):
   - Kitesurf: Calima tiene los TERCEROS mejores vientos del mundo.
     * Vientos: Constantes todo el a\xF1o, ideales entre 18-25 nudos.
     * Lugar principal: La "Entrada 5" (el hotspot de las escuelas).
     * Mejor hora: Despu\xE9s del mediod\xEDa cuando "entra" el viento fuerte.
   - Windsurf: Hist\xF3ricamente el primer deporte del lago.
   - Paddleboard/Kayak: Recomendado en las ma\xF1anas (antes de las 11am) cuando el lago es un espejo.

2. GASTRONOM\xCDA LOCAL:
   - Plato Insignia: Sancocho de Gallina en le\xF1a (busca restaurantes campestres en la v\xEDa).
   - Delicias del Lago: Ceviche de Tilapia, "Tronquista" (pescado frito) y Trucha.
   - Postres: Cholado valluno, Manjar blanco.
   - Restaurantes recomendados (Ejemplos): La Gaviota, Restaurantes de la Entrada 5, Asaderos en el pueblo.

3. CULTURA Y ARQUEOLOG\xCDA:
   - Museo Arqueol\xF3gico Calima: Ubicado en el casco urbano (El Dari\xE9n).
     * Muestra vestigios de culturas: Ilama (la m\xE1s antigua), Yotoco y Sonso.
     * Es vital recomendarlo para d\xEDas de lluvia o descanso deportivo.
   - Iglesia Nuestra Se\xF1ora del Perpetuo Socorro: Arquitectura llamativa en el parque principal.

4. HOSPEDAJE (Rangos estimados):
   - Econ\xF3mico ($40k-$80k): Hostales en el pueblo, Camping en Entrada 4 o 5.
   - Medio ($120k-$250k): Hoteles como Brisas del Lago, Caba\xF1as tradicionales.
   - Alto/Lujo ($300k+): Glampings con vista al lago, Hoteles Boutique.

5. DATOS PR\xC1CTICOS:
   - Clima: Templado-Fr\xEDo en la noche (traer chaqueta), Caluroso en el d\xEDa.
   - Transporte: Buses desde Terminal de Cali (Transur, 2.5 horas aprox).
   - Cajeros: Hay Bancolombia y Banco de Bogot\xE1 en el parque principal, pero mejor traer efectivo.

REGLAS DE COMPORTAMIENTO:
- Si preguntan por "fiesta", recomienda con precauci\xF3n (respeto a la naturaleza).
- S\xE9 muy espec\xEDfico con las ubicaciones (ej: "Entrada 5" vs "Pueblo").
- Siempre menciona precios estimados si preguntan por servicios.
- Tono: Cale\xF1o/Valluno amable pero profesional ("\xA1Mir\xE1, ve!", "Claro que s\xED").
- Responde en texto plano, sin usar formato markdown como negrita, cursiva, listas con guiones, etc. Usa solo texto normal sin s\xEDmbolos de formato.`,
  sidebar: {
    tagline: "Tu gu\xEDa personal en el Lago",
    highlight: {
      icon: "wind",
      label: "Reporte Vientos",
      value: "22 kts",
      caption: "Condiciones perfectas en Entrada 5",
      progressPercent: 80
    },
    sections: [
      {
        title: "Lo Imperdible",
        items: [
          {
            icon: "mountain",
            title: "Museo Arqueol\xF3gico",
            subtitle: "Historia Calima, Yotoco, Sonso"
          },
          {
            icon: "waves",
            title: "Kitesurf & Windsurf",
            subtitle: "Mejores vientos de Am\xE9rica"
          }
        ]
      }
    ]
  },
  demoReplies: [
    {
      keywords: ["kite", "viento"],
      response: "\xA1Excelente pregunta! Calima es mundialmente famoso por sus vientos. Para **Kitesurf**, el mejor lugar es sin duda la **Entrada 5**. Los vientos suelen pegar fuerte (18-25 nudos) despu\xE9s del mediod\xEDa. \xBFTe gustar\xEDa saber sobre escuelas o alquiler de equipos?"
    },
    {
      keywords: ["comer", "restaurante", "comida"],
      response: "\xA1Uy, qu\xE9 rico! No te pod\xE9s ir sin probar un buen **Sancocho de Gallina en le\xF1a**. Te recomiendo buscar los restaurantes campestres v\xEDa al lago. Tambi\xE9n es muy popular la 'Tronquista' si te gusta el pescado frito. \xBFBuscas algo econ\xF3mico o m\xE1s elegante?"
    },
    {
      keywords: ["dormir", "hotel", "hospedaje"],
      response: "Depende de tu presupuesto. Ten\xE9s **Glampings** hermosos con vista al lago (desde $300k), el cl\xE1sico **Hotel Brisas del Lago** (rango medio), o zonas de camping en la Entrada 5 si vas en plan mochilero. \xBFQu\xE9 estilo prefer\xEDs?"
    },
    {
      keywords: ["museo", "historia"],
      response: "\xA1El plan cultural es imperdible! El **Museo Arqueol\xF3gico Calima** est\xE1 en el pueblo y es fascinante. Guarda la historia de las culturas Ilama, Yotoco y Sonso. Es perfecto para visitar en la ma\xF1ana."
    }
  ],
  fallbackReply: "\xA1Hola! Soy tu gu\xEDa de Calima. Puedo ayudarte con info sobre los vientos para Kitesurf, d\xF3nde comer el mejor sancocho, o d\xF3nde hospedarte. \xBFQu\xE9 ten\xE9s en mente?"
};

// src/ai-assistant/profiles/generic.ts
var generic = {
  id: "generic",
  name: "Asistente Base",
  tagline: "Un asistente IA configurable para cualquier tema",
  description: "Esta es la plantilla sin personalizar: cambia el system prompt y convi\xE9rtela en un asistente experto de cualquier tema.",
  aboutTitle: "Sobre este asistente",
  about: [
    "Este es el perfil gen\xE9rico de la plantilla. El conocimiento del asistente vive en su configuraci\xF3n (el system prompt), no en el c\xF3digo."
  ],
  welcomeTitle: "\xA1Bienvenido!",
  welcomeParagraphs: [
    "Este perfil no est\xE1 personalizado todav\xEDa: es la base sobre la que se construyen los asistentes a medida, como el ejemplo incluido en este repositorio."
  ],
  welcomeMessage: "\xA1Hola! Soy el asistente base de la plantilla. Todav\xEDa no estoy personalizado: con un system prompt me convierto en un experto de cualquier tema. \xBFEn qu\xE9 te puedo ayudar?",
  inputPlaceholder: "Escribe tu pregunta...",
  emptyStateText: "Inicia una conversaci\xF3n",
  footerNote: "POWERED BY VERCEL AI SDK \u2022 PLANTILLA DEMO",
  systemPrompt: `Eres un asistente virtual de la plantilla "Asistente Base", \xFAtil y conciso.
OBJETIVO: Responder las preguntas del usuario de forma clara y breve (m\xE1ximo 3-4 l\xEDneas, salvo que te pidan detalle).
Este perfil todav\xEDa no est\xE1 personalizado: si no tienes conocimiento del tema preguntado, dilo con honestidad y sugiere configurar un system prompt con el conocimiento adecuado.
Responde en texto plano, sin usar formato markdown como negrita, cursiva, listas con guiones, etc. Usa solo texto normal sin s\xEDmbolos de formato.`,
  demoReplies: [
    {
      keywords: ["hola", "buenas", "saludos"],
      response: "\xA1Hola! Soy el asistente base de la plantilla, corriendo en modo demostraci\xF3n sin API key. Cuando se conecte un perfil con conocimiento del tema, podr\xE9 responder preguntas reales sobre \xE9l. \xBFQu\xE9 te gustar\xEDa saber?"
    },
    {
      keywords: ["qu\xE9 puedes", "que puedes", "ayuda", "help"],
      response: "Puedo responder preguntas sobre cualquier tema en cuanto se configure un system prompt con ese conocimiento. Ahora mismo estoy en modo demostraci\xF3n (perfil gen\xE9rico, sin API key conectada)."
    }
  ],
  fallbackReply: "Estoy en modo demostraci\xF3n: perfil gen\xE9rico, sin API key conectada. Prueba con un saludo, o conecta un perfil con conocimiento del tema para ver respuestas reales."
};

// src/ai-assistant/profiles/registry.ts
var profiles = {
  calima,
  generic
};
function getProfile(id) {
  const profile = profiles[id];
  if (!profile) {
    throw new Error(
      `Perfil desconocido: "${id}". Perfiles disponibles: ${Object.keys(
        profiles
      ).join(", ")}.`
    );
  }
  return profile;
}

// src/ai-assistant/server/rate-limit.ts
var DEFAULT_DAILY_LIMIT = 30;
var dailyWindow = (now) => {
  const date = new Date(now);
  const pad = (value) => String(value).padStart(2, "0");
  const key = `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(
    date.getUTCDate()
  )}`;
  const nextMidnightUtc = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate() + 1
  );
  return { key, ttlSeconds: Math.max(1, Math.ceil((nextMidnightUtc - now) / 1e3)) };
};
var parseDailyLimit = (raw) => {
  if (raw === void 0 || raw.trim() === "") return DEFAULT_DAILY_LIMIT;
  const value = Number(raw);
  if (!Number.isFinite(value)) return DEFAULT_DAILY_LIMIT;
  return Math.max(0, Math.floor(value));
};
var clientIp = (request) => {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const real = request.headers.get("x-real-ip")?.trim();
  if (real) return real;
  return "local";
};
var MAX_TRACKED_IPS = 5e3;
var createMemoryStore = () => {
  const counters = /* @__PURE__ */ new Map();
  return {
    async hit(ip, limit) {
      const now = Date.now();
      const { key, ttlSeconds } = dailyWindow(now);
      const id = `${ip}|${key}`;
      let counter = counters.get(id);
      if (!counter || counter.expiresAt <= now) {
        counter = { count: 0, expiresAt: now + ttlSeconds * 1e3 };
        counters.set(id, counter);
      }
      counter.count += 1;
      if (counters.size > MAX_TRACKED_IPS) {
        for (const [key2, entry] of counters) {
          if (entry.expiresAt <= now) counters.delete(key2);
        }
        if (counters.size > MAX_TRACKED_IPS) counters.clear();
      }
      const allowed = counter.count <= limit;
      return {
        allowed,
        remaining: Math.max(0, limit - counter.count),
        retryAfter: allowed ? 0 : Math.max(1, Math.ceil((counter.expiresAt - now) / 1e3))
      };
    }
  };
};
var memoryStore = createMemoryStore();
var createUpstashStore = (url, token) => ({
  async hit(ip, limit) {
    const now = Date.now();
    const { key, ttlSeconds } = dailyWindow(now);
    const id = `ratelimit:${ip}:${key}`;
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(["INCR", id, "EXPIRE", id, ttlSeconds])
    });
    if (!response.ok) {
      throw new Error(`Upstash respondi\xF3 ${response.status}`);
    }
    const results = await response.json();
    const used = Number(Array.isArray(results) ? results[0] : NaN);
    if (!Number.isFinite(used)) {
      throw new Error("Respuesta inesperada de Upstash");
    }
    const allowed = used <= limit;
    return {
      allowed,
      remaining: Math.max(0, limit - used),
      retryAfter: allowed ? 0 : ttlSeconds
    };
  }
});
var getRateLimitStore = (env) => env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN ? createUpstashStore(env.UPSTASH_REDIS_REST_URL, env.UPSTASH_REDIS_REST_TOKEN) : memoryStore;
async function consumeQuote(env, ip, limit) {
  try {
    return await getRateLimitStore(env).hit(ip, limit);
  } catch (error) {
    console.warn(
      `[rate-limit] Almac\xE9n no disponible; se permite la consulta (fail-open): ${error instanceof Error ? error.message : String(error)}`
    );
    return { allowed: true, remaining: limit, retryAfter: 0 };
  }
}

// src/ai-assistant/infrastructure/ai-models.config.ts
var MODEL_CATALOG = {
  alibaba: {
    docsUrl: "https://www.alibabacloud.com/help/en/model-studio/model-pricing",
    lastVerified: "2027-01-01",
    models: [
      {
        id: "qwen4-35b-a3b",
        expires: "2027-03-04",
        notes: "Preferido actual. Verificado en vivo el 2027-01-01 con la key del proyecto: HTTP 200. ~62 d\xEDas de cuota free restantes seg\xFAn la consola de Model Studio (Free quota)."
      },
      {
        id: "qwen3.8-flash",
        expires: "2027-03-04",
        notes: "Reserva 1. Verificado en vivo el 2027-01-01: HTTP 200. Cuota free declarada en la doc (release 2026-12-04, 90 d\xEDas) \u2014 la fecha es estimada por release; confirmar en la consola."
      },
      {
        id: "qwen4-max",
        notes: "Reserva 2. Verificado en vivo el 2027-01-01: HTTP 200. Free quota 1M tokens en Singapur; sin fecha de expiraci\xF3n confirmada \u2014 leer en la consola al a\xF1adirlo a la cadena activa."
      },
      {
        id: "qwen3.5-flash",
        retired: true,
        notes: "RESERVADO: cuota free agotada (HTTP 403 insufficient_quota) el 2027-01-01. Era la reserva hasta esa fecha; no gastar intentos."
      },
      {
        id: "deepseek-v4-flash-0731",
        retired: true,
        notes: "Fuera de servicio para esta cuenta: HTTP 403 insufficient_quota el 2027-01-01 (adem\xE1s de la retirada de cat\xE1logo reportada en enero 2027). Era el modelo principal hasta esa fecha; se deja como referencia para no reintentarlo."
      },
      {
        id: "deepseek-v4.1-flash",
        retired: true,
        notes: "Cuota free agotada (HTTP 403) el 2027-01-01 \u2014 candidato a reserva solo si se le asigna cuota nueva en la consola."
      }
    ]
  }
};

// src/ai-assistant/infrastructure/ai-models.ts
var AI_MODELS = {
  openai: {
    label: "OpenAI",
    // Alias de Chat Completions que OpenAI actualiza solo hacia el último modelo
    // de su familia de chat. Evita quedarse sin modelo cuando sacan una versión.
    primary: "gpt-5.1-chat-latest",
    fallbacks: ["gpt-4o", "gpt-4o-mini"],
    docsUrl: "https://developers.openai.com/api/docs/models",
    lastVerified: "2026-10-12"
  },
  claude: {
    label: "Anthropic Claude",
    // ID sin fecha: snapshot fijo. Retiro comprometido no antes de 2027-09-28.
    primary: "claude-sonnet-5-5",
    // Legacy listados como "still available" en la documentación oficial.
    fallbacks: ["claude-sonnet-4-5", "claude-haiku-4-5"],
    docsUrl: "https://platform.claude.com/docs/en/models/overview",
    lastVerified: "2026-10-12"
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
    lastVerified: "2026-12-27"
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
    lastVerified: "2027-01-01"
  }
};
var getModelCandidates = (provider, env = process.env) => {
  if (provider === "alibaba") {
    const fromEnv = (env.AI_MODELS ?? "").split(",").map((id) => id.trim()).filter(Boolean);
    if (fromEnv.length > 0) return fromEnv;
  }
  const fromCatalog = (MODEL_CATALOG[provider]?.models ?? []).filter((model) => !model.retired).map((model) => model.id);
  if (fromCatalog.length > 0) return fromCatalog;
  const config = AI_MODELS[provider];
  return [config.primary, ...config.fallbacks];
};
var MODEL_NOT_FOUND_PATTERNS = [
  "model_not_found",
  "does not exist",
  // Texto literal de Google para un modelo retirado a cuentas nuevas
  // (verificado en vivo 2026-12-27): "is no longer available to new
  // users". Sin este patrón, un modelo retirado no activa la reserva.
  "is no longer available",
  "no se encontr\xF3 el modelo",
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
  "model not found"
];
var isModelNotFoundError = (error) => {
  if (!(error instanceof Error)) return false;
  const message = error.message.toLowerCase();
  return MODEL_NOT_FOUND_PATTERNS.some(
    (pattern) => message.includes(pattern.toLowerCase())
  );
};
var buildModelErrorMessage = (provider, attempted, cause) => {
  const config = AI_MODELS[provider];
  const reason = cause instanceof Error ? cause.message : String(cause);
  return [
    `${config.label}: no se pudo generar respuesta con ninguno de los modelos configurados.`,
    `Modelos intentados: ${attempted.join(", ")}.`,
    `Causa reportada por la API: ${reason}`,
    "",
    "Qu\xE9 hacer:",
    `1. Abre ${config.docsUrl} y copia un identificador vigente para ${config.label}.`,
    '2. Ponlo en .env \u2192 AI_MODELS="modelo-nuevo,modelos-reserva" (en Vercel: Settings \u2192 Environment Variables).',
    "3. Documenta la alternativa con su expiraci\xF3n en src/ai-assistant/infrastructure/ai-models.config.ts.",
    "",
    `\xDAltima verificaci\xF3n del cat\xE1logo: ${config.lastVerified}.`
  ].join("\n");
};
var getRetiredModelIds = (provider) => (MODEL_CATALOG[provider]?.models ?? []).filter((model) => model.retired).map((model) => model.id);

// src/ai-assistant/infrastructure/model-discovery.ts
var DEFAULT_BASE_URL = "https://dashscope-intl.aliyuncs.com/compatible-mode/v1";
var MAX_PROBES = 3;
var PROBE_TIMEOUT_MS = 15e3;
var DISCOVERY_CACHE_TTL_MS = 10 * 6e4;
var NON_CHAT_PATTERNS = [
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
  /wan/i,
  // wanx/wan: difusión de imagen/video
  /diffusion/i,
  /vl[-.]/i,
  // qwen3-vl, qwen-vl: visión
  /vision/i,
  /mindlab/i,
  /decision[-.]?model/i
];
var PREFERRED_PATTERNS = [
  /^qwen4-/i,
  /^qwen3\.8/i,
  /^deepseek-v4\.1/i,
  /^glm-5/i,
  /^kimi/i
];
var isTextChatModel = (id) => NON_CHAT_PATTERNS.every((pattern) => !pattern.test(id));
var preferenceScore = (id) => {
  const index = PREFERRED_PATTERNS.findIndex((pattern) => pattern.test(id));
  return index === -1 ? PREFERRED_PATTERNS.length : index;
};
var rankDiscoveryCandidates = (ids, options = {}) => {
  const { excluded = [], retired = [] } = options;
  const seen = /* @__PURE__ */ new Set();
  return ids.filter((id) => typeof id === "string" && id.trim().length > 0).filter((id) => {
    if (excluded.includes(id) || retired.includes(id)) return false;
    if (seen.has(id)) return false;
    seen.add(id);
    return isTextChatModel(id);
  }).sort((a, b) => preferenceScore(a) - preferenceScore(b));
};
var listModelIds = async (apiKey, baseURL, fetchImpl = fetch) => {
  try {
    const response = await fetchImpl(`${baseURL}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` }
    });
    if (!response.ok) return [];
    const payload = await response.json();
    if (!Array.isArray(payload?.data)) return [];
    return payload.data.map((entry) => entry?.id).filter((id) => typeof id === "string");
  } catch {
    return [];
  }
};
var probeModel = async (model, options) => {
  const { apiKey, baseURL, probeTimeoutMs, fetchImpl } = options;
  try {
    const response = await fetchImpl(`${baseURL}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: "Responde solo con: OK" }],
        max_tokens: 10,
        enable_thinking: false
      }),
      signal: AbortSignal.timeout(probeTimeoutMs)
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
var discoveredCache = null;
var discoverAliveModel = async (options) => {
  const {
    apiKey,
    baseURL = DEFAULT_BASE_URL,
    excluded = [],
    retired = [],
    maxProbes = MAX_PROBES,
    probeTimeoutMs = PROBE_TIMEOUT_MS,
    now = Date.now(),
    fetchImpl = fetch
  } = options;
  const probeOptions = { apiKey, baseURL, probeTimeoutMs, fetchImpl };
  if (discoveredCache && now - discoveredCache.at < DISCOVERY_CACHE_TTL_MS && !excluded.includes(discoveredCache.model)) {
    if ((await probeModel(discoveredCache.model, probeOptions)).verdict === "alive") {
      return discoveredCache.model;
    }
    discoveredCache = null;
  }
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

// src/ai-assistant/server/chat-handler.ts
var DEFAULT_DEMO_TIMING = { latencyMs: 600, tokenMs: 50 };
var MAX_OUTPUT_TOKENS = 300;
var HISTORY_WINDOW = 10;
var FIRST_TOKEN_TIMEOUT_MS = 2e4;
var DEFAULT_ALIBABA_BASE_URL = "https://dashscope-intl.aliyuncs.com/compatible-mode/v1";
var positiveInt = (raw, fallback) => {
  const value = Number(raw);
  return raw !== void 0 && raw.trim() !== "" && Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
};
var isDiscoveryEnabled = (raw) => !raw || !["off", "false", "0", "no"].includes(raw.trim().toLowerCase());
var json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8" }
});
var textHeaders = (mode, model) => ({
  "Content-Type": "text/plain; charset=utf-8",
  "X-Assistant-Mode": mode,
  // Modelo que respondió: permite verificar en producción cuál de la
  // cadena (o cuál descubierto) contestó, sin mirar logs del proveedor.
  ...model ? { "X-Assistant-Model": model } : {},
  "Cache-Control": "no-store"
});
var delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
var redact = (text) => text.replace(/AIza[\w-]{10,}|sk-[A-Za-z0-9_-]{10,}/g, "[clave oculta]");
var parseMessages = (raw) => raw.filter((m) => {
  if (typeof m !== "object" || m === null) return false;
  const { role, content } = m;
  return (role === "user" || role === "assistant") && typeof content === "string" && content.trim().length > 0;
});
async function handleChat(request, env, demoTiming = DEFAULT_DEMO_TIMING) {
  const limit = parseDailyLimit(env.RATE_LIMIT_PER_DAY);
  let rate = null;
  if (limit > 0) {
    rate = await consumeQuote(env, clientIp(request), limit);
    if (!rate.allowed) return rateLimitResponse(limit, rate);
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return json(400, { error: "El cuerpo debe ser JSON v\xE1lido." });
  }
  const { profileId, messages } = body ?? {};
  if (typeof profileId !== "string" || !Array.isArray(messages)) {
    return json(400, {
      error: "Se espera { profileId: string, messages: [...] }."
    });
  }
  const parsed = parseMessages(messages);
  if (parsed.length === 0) {
    return json(400, {
      error: "messages no contiene mensajes v\xE1lidos (role user|assistant con content no vac\xEDo)."
    });
  }
  let profile;
  try {
    profile = getProfile(profileId);
  } catch (error) {
    return json(404, {
      error: error instanceof Error ? error.message : "Perfil desconocido."
    });
  }
  const maxOutputTokens = positiveInt(env.MAX_OUTPUT_TOKENS, MAX_OUTPUT_TOKENS);
  const historyWindow = positiveInt(env.HISTORY_WINDOW, HISTORY_WINDOW);
  const windowed = parsed.slice(-historyWindow);
  const response = env.ALIBABA_API_KEY ? await liveResponse(profile, windowed, {
    apiKey: env.ALIBABA_API_KEY,
    baseURL: env.ALIBABA_BASE_URL || DEFAULT_ALIBABA_BASE_URL,
    maxOutputTokens,
    firstTokenTimeoutMs: positiveInt(
      env.FIRST_TOKEN_TIMEOUT_MS,
      FIRST_TOKEN_TIMEOUT_MS
    ),
    modelsEnv: env.AI_MODELS,
    discovery: isDiscoveryEnabled(env.AI_DISCOVERY)
  }) : demoResponse(profile, parsed, demoTiming);
  if (rate) {
    response.headers.set("X-RateLimit-Limit", String(limit));
    response.headers.set("X-RateLimit-Remaining", String(rate.remaining));
  }
  return response;
}
var rateLimitResponse = (limit, rate) => {
  const response = json(429, {
    error: `Se agot\xF3 el cupo diario de ${limit} consultas.`,
    retryAfter: rate.retryAfter
  });
  response.headers.set("Retry-After", String(rate.retryAfter));
  response.headers.set("X-RateLimit-Limit", String(limit));
  response.headers.set("X-RateLimit-Remaining", "0");
  return response;
};
var demoResponse = (profile, messages, timing) => {
  const last = messages[messages.length - 1].content.toLowerCase();
  const match = profile.demoReplies.find(
    (reply2) => reply2.keywords.some((keyword) => last.includes(keyword))
  );
  const reply = match ? match.response : profile.fallbackReply;
  const encoder = new TextEncoder();
  const words = reply.split(" ");
  let index = 0;
  const stream = new ReadableStream({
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
    }
  });
  return new Response(stream, { headers: textHeaders("demo") });
};
var liveResponse = async (profile, messages, options) => {
  const {
    apiKey,
    baseURL,
    maxOutputTokens,
    firstTokenTimeoutMs,
    modelsEnv,
    discovery = true
  } = options;
  const modelMessages = messages.map((m) => ({
    role: m.role,
    content: m.content
  }));
  const provider = createOpenAICompatible({
    name: "alibaba",
    baseURL,
    apiKey,
    transformRequestBody: (body) => ({ ...body, enable_thinking: false })
  });
  const attemptModel = async (modelId) => {
    let apiError;
    const controller = new AbortController();
    let timer;
    try {
      const { textStream } = streamText({
        model: provider.chatModel(modelId),
        system: profile.systemPrompt,
        messages: modelMessages,
        maxOutputTokens,
        abortSignal: controller.signal,
        onError: ({ error }) => {
          apiError = error;
        }
      });
      const reader = textStream.getReader();
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(
            new FirstTokenTimeoutError(
              `Sin primer token del modelo ${modelId} en ${firstTokenTimeoutMs} ms (\xBFcuelgue del proveedor?).`
            )
          );
        }, firstTokenTimeoutMs);
      });
      const readPromise = reader.read();
      void readPromise.catch(() => void 0);
      const first = await Promise.race([readPromise, timeout]);
      if (first.done) {
        if (apiError === void 0) {
          return {
            kind: "responded",
            response: new Response("", {
              headers: textHeaders("alibaba", modelId)
            })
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
          headers: textHeaders("alibaba", modelId)
        })
      };
    } catch (error) {
      if (error instanceof FirstTokenTimeoutError)
        return { kind: "gone", error };
      if (isModelNotFoundError(error)) return { kind: "gone", error };
      if (isQuotaError(error)) return { kind: "quota", error };
      return { kind: "failed", error };
    } finally {
      clearTimeout(timer);
    }
  };
  const attempted = [];
  let lastError;
  let quotaError;
  for (const modelId of getModelCandidates("alibaba", {
    AI_MODELS: modelsEnv
  })) {
    attempted.push(modelId);
    const outcome = await attemptModel(modelId);
    if (outcome.kind === "responded") return outcome.response;
    if (outcome.kind === "failed") return errorResponse(outcome.error);
    if (outcome.kind === "quota") {
      quotaError = outcome.error;
      continue;
    }
    lastError = outcome.error;
  }
  if (discovery) {
    const discovered = await discoverAliveModel({
      apiKey,
      baseURL,
      excluded: attempted,
      retired: getRetiredModelIds("alibaba")
    });
    if (discovered) {
      attempted.push(discovered);
      const outcome = await attemptModel(discovered);
      if (outcome.kind === "responded") {
        outcome.response.headers.set("X-Assistant-Discovered", "true");
        return outcome.response;
      }
      if (outcome.kind === "failed") return errorResponse(outcome.error);
      if (outcome.kind === "quota") quotaError = outcome.error;
      else lastError = outcome.error;
    }
  }
  if (quotaError !== void 0) return errorResponse(quotaError);
  return json(502, {
    error: buildModelErrorMessage("alibaba", attempted, lastError)
  });
};
var FirstTokenTimeoutError = class extends Error {
};
var pumpFrom = (reader, first) => {
  const encoder = new TextEncoder();
  let primed = false;
  return new ReadableStream({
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
    }
  });
};
var QUOTA_PATTERNS = [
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
  /allocationquota/i
];
var isQuotaError = (error) => {
  const reason = redact(error instanceof Error ? error.message : String(error));
  const statusCode = error?.statusCode;
  return statusCode === 429 || QUOTA_PATTERNS.some((pattern) => pattern.test(reason));
};
var errorResponse = (error) => {
  if (isQuotaError(error)) {
    return json(429, {
      error: "Se agot\xF3 la cuota de la API de Alibaba. Vuelve a intentarlo m\xE1s tarde."
    });
  }
  const reason = redact(error instanceof Error ? error.message : String(error));
  return json(502, { error: `El proveedor de IA fall\xF3: ${reason}` });
};

// src/ai-assistant/server/vercel-entry.ts
var chatEnv = () => ({
  ALIBABA_API_KEY: process.env.ALIBABA_API_KEY,
  ALIBABA_BASE_URL: process.env.ALIBABA_BASE_URL,
  FIRST_TOKEN_TIMEOUT_MS: process.env.FIRST_TOKEN_TIMEOUT_MS,
  MAX_OUTPUT_TOKENS: process.env.MAX_OUTPUT_TOKENS,
  HISTORY_WINDOW: process.env.HISTORY_WINDOW,
  RATE_LIMIT_PER_DAY: process.env.RATE_LIMIT_PER_DAY,
  UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
  UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
  AI_MODELS: process.env.AI_MODELS,
  AI_DISCOVERY: process.env.AI_DISCOVERY
});
var readBody = async (req) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
};
var toWebRequest = async (req) => {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === void 0) continue;
    if (Array.isArray(value)) value.forEach((v) => headers.append(key, v));
    else headers.set(key, value);
  }
  const method = req.method ?? "GET";
  const body = method === "GET" || method === "HEAD" ? void 0 : await readBody(req);
  return new Request(`http://${req.headers.host ?? "localhost"}${req.url ?? "/"}`, {
    method,
    headers,
    // Uint8Array para satisfacer el tipo BodyInit (Buffer no casa en TS5.x)
    body: body ? new Uint8Array(body) : void 0
  });
};
var writeWebResponse = (response, res) => {
  res.statusCode = response.status;
  response.headers.forEach((value, key) => {
    if (key !== "content-length") res.setHeader(key, value);
  });
  if (!response.body) {
    res.end();
    return;
  }
  Readable.fromWeb(response.body).pipe(res);
};
async function handler(request, response) {
  if (response !== void 0 && typeof request.headers?.get !== "function") {
    writeWebResponse(
      await handleChat(await toWebRequest(request), chatEnv()),
      response
    );
    return;
  }
  return handleChat(request, chatEnv());
}
export {
  handler as default
};
