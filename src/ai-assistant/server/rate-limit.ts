/**
 * ==============================================================================
 * SERVER: límite de consultas por IP en ventana diaria (R3).
 * ==============================================================================
 *
 * Decisión completa en docs/adr/0005-rate-limit-por-ip.md:
 *   - Ventana diaria fija en UTC (clave con fecha, TTL hasta medianoche).
 *   - Almacén Upstash (REST, sin SDK) si hay credenciales; si no, memoria.
 *   - Fail-open: si el almacén falla, la consulta pasa (con log).
 *
 * El handler consume el cupo ANTES de parsear el cuerpo y antes de tocar
 * el proveedor: es el guardián del borde.
 */

/** Variables de entorno del límite; cada entrada (api/ o plugin) las reenvía. */
export interface RateLimitEnv {
  /** Consultas por IP al día. Por defecto 30; `0` lo desactiva. */
  RATE_LIMIT_PER_DAY?: string;
  /** Upstash Redis REST. Si falta cualquiera de las dos, manda la memoria. */
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
}

export interface RateLimitResult {
  /** false → responder 429 sin llegar al proveedor. */
  allowed: boolean;
  /** Consultas que quedan hoy para esta IP. */
  remaining: number;
  /** Segundos hasta el reinicio de la ventana (0 si `allowed`). */
  retryAfter: number;
}

export interface RateLimitStore {
  /** Consume una consulta. Puede lanzar: el caller aplica el fail-open. */
  hit(ip: string, limit: number): Promise<RateLimitResult>;
}

/** Límite por defecto de R3. */
export const DEFAULT_DAILY_LIMIT = 30;

/**
 * Ventana diaria fija: la clave lleva la fecha UTC y el TTL son los
 * segundos que quedan hasta la medianoche siguiente.
 */
export const dailyWindow = (
  now: number
): { key: string; ttlSeconds: number } => {
  const date = new Date(now);
  const pad = (value: number): string => String(value).padStart(2, "0");
  const key = `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(
    date.getUTCDate()
  )}`;
  const nextMidnightUtc = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate() + 1
  );
  return { key, ttlSeconds: Math.max(1, Math.ceil((nextMidnightUtc - now) / 1000)) };
};

/** Lee el límite de la env var; basura → default, `0` → desactivado. */
export const parseDailyLimit = (raw?: string): number => {
  if (raw === undefined || raw.trim() === "") return DEFAULT_DAILY_LIMIT;
  const value = Number(raw);
  if (!Number.isFinite(value)) return DEFAULT_DAILY_LIMIT;
  return Math.max(0, Math.floor(value));
};

/** IP del cliente: primer valor de x-forwarded-for (el que fija Vercel). */
export const clientIp = (request: Request): string => {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const real = request.headers.get("x-real-ip")?.trim();
  if (real) return real;
  return "local";
};

interface Counter {
  count: number;
  /** ms en los que este contador deja de valer. */
  expiresAt: number;
}

/** Tope de IPs rastreadas en memoria: al superarlo se podan las caducadas. */
const MAX_TRACKED_IPS = 5_000;

/** Contador por proceso: suficiente para desarrollo y la demo (ADR-0005). */
export const createMemoryStore = (): RateLimitStore => {
  const counters = new Map<string, Counter>();

  return {
    async hit(ip, limit) {
      const now = Date.now();
      const { key, ttlSeconds } = dailyWindow(now);
      const id = `${ip}|${key}`;

      let counter = counters.get(id);
      if (!counter || counter.expiresAt <= now) {
        counter = { count: 0, expiresAt: now + ttlSeconds * 1000 };
        counters.set(id, counter);
      }
      counter.count += 1;

      // Higiene: las claves de días anteriores nunca se vuelven a consultar.
      // Se podan al llegar al tope y, en el peor caso, se vacía el mapa:
      // un cupo que se reinicia es preferible a crecer sin control.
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
        retryAfter: allowed
          ? 0
          : Math.max(1, Math.ceil((counter.expiresAt - now) / 1000)),
      };
    },
  };
};

/** Instancia por defecto (la de producción sin Upstash). */
export const memoryStore: RateLimitStore = createMemoryStore();

/**
 * Upstash vía su API REST: un pipeline `INCR` + `EXPIRE` por consulta.
 * El TTL se refresca en cada hit hasta la medianoche, así que la clave
 * siempre caduca. Sin SDK: un POST con Bearer token (ADR-0005).
 */
export const createUpstashStore = (
  url: string,
  token: string
): RateLimitStore => ({
  async hit(ip, limit) {
    const now = Date.now();
    const { key, ttlSeconds } = dailyWindow(now);
    const id = `ratelimit:${ip}:${key}`;

    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(["INCR", id, "EXPIRE", id, ttlSeconds]),
    });
    if (!response.ok) {
      throw new Error(`Upstash respondió ${response.status}`);
    }

    const results = (await response.json()) as unknown[];
    const used = Number(Array.isArray(results) ? results[0] : NaN);
    if (!Number.isFinite(used)) {
      throw new Error("Respuesta inesperada de Upstash");
    }

    const allowed = used <= limit;
    return {
      allowed,
      remaining: Math.max(0, limit - used),
      retryAfter: allowed ? 0 : ttlSeconds,
    };
  },
});

/** Elige el almacén: Upstash si hay credenciales completas, si no memoria. */
export const getRateLimitStore = (env: RateLimitEnv): RateLimitStore =>
  env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN
    ? createUpstashStore(env.UPSTASH_REDIS_REST_URL, env.UPSTASH_REDIS_REST_TOKEN)
    : memoryStore;

/**
 * Consume una consulta del cupo. Política fail-open (ADR-0005): si el
 * almacén no responde, la consulta se permite y se avisa por log — el
 * techo de costo real es el free tier de Alibaba + los topes de R7.
 */
export async function consumeQuote(
  env: RateLimitEnv,
  ip: string,
  limit: number
): Promise<RateLimitResult> {
  try {
    return await getRateLimitStore(env).hit(ip, limit);
  } catch (error) {
    console.warn(
      `[rate-limit] Almacén no disponible; se permite la consulta (fail-open): ${
        error instanceof Error ? error.message : String(error)
      }`
    );
    return { allowed: true, remaining: limit, retryAfter: 0 };
  }
}
