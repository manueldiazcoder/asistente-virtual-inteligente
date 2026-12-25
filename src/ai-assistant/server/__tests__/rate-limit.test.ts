/**
 * Tests del límite diario por IP (R3): la ventana, el almacén en
 * memoria, el almacén de Upstash (con fetch stubbeado) y la política
 * de fail-open — todo lo que documenta ADR-0005.
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import {
  dailyWindow,
  parseDailyLimit,
  clientIp,
  createMemoryStore,
  createUpstashStore,
  consumeQuote,
  DEFAULT_DAILY_LIMIT,
} from "../rate-limit.ts";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("dailyWindow", () => {
  it("la clave es la fecha UTC y el TTL son los segundos hasta medianoche", () => {
    const now = Date.UTC(2026, 11, 25, 12, 0, 0); // 25 dic, 12:00 UTC
    expect(dailyWindow(now)).toEqual({ key: "2026-12-25", ttlSeconds: 43200 });
  });

  it("cerca de la medianoche el TTL nunca llega a cero", () => {
    const now = Date.UTC(2026, 11, 25, 23, 59, 59, 500);
    expect(dailyWindow(now).ttlSeconds).toBe(1);
  });

  it("en la medianoche exacta empieza la ventana del día siguiente", () => {
    const now = Date.UTC(2026, 11, 26, 0, 0, 0);
    expect(dailyWindow(now)).toEqual({ key: "2026-12-26", ttlSeconds: 86400 });
  });
});

describe("parseDailyLimit", () => {
  it("sin valor (o con basura) usa el límite por defecto de R3", () => {
    expect(parseDailyLimit()).toBe(DEFAULT_DAILY_LIMIT);
    expect(parseDailyLimit("")).toBe(DEFAULT_DAILY_LIMIT);
    expect(parseDailyLimit("   ")).toBe(DEFAULT_DAILY_LIMIT);
    expect(parseDailyLimit("abc")).toBe(DEFAULT_DAILY_LIMIT);
  });

  it("acepta límites configurables; 0 (o negativo) desactiva el límite", () => {
    expect(parseDailyLimit("5")).toBe(5);
    expect(parseDailyLimit("12.9")).toBe(12);
    expect(parseDailyLimit("0")).toBe(0);
    expect(parseDailyLimit("-3")).toBe(0);
  });
});

describe("clientIp", () => {
  it("toma la primera IP de x-forwarded-for (la del cliente)", () => {
    const request = new Request("http://localhost", {
      headers: { "x-forwarded-for": "203.0.113.7, 10.0.0.1" },
    });
    expect(clientIp(request)).toBe("203.0.113.7");
  });

  it("usa x-real-ip de apoyo y 'local' cuando no hay cabeceras", () => {
    const withReal = new Request("http://localhost", {
      headers: { "x-real-ip": "198.51.100.2" },
    });
    expect(clientIp(withReal)).toBe("198.51.100.2");
    expect(clientIp(new Request("http://localhost"))).toBe("local");
  });
});

describe("almacén en memoria", () => {
  it("permite hasta el límite y bloquea la siguiente con retryAfter", async () => {
    const store = createMemoryStore();

    expect((await store.hit("1.2.3.4", 2)).allowed).toBe(true);
    expect(await store.hit("1.2.3.4", 2)).toMatchObject({
      allowed: true,
      remaining: 0,
    });

    const third = await store.hit("1.2.3.4", 2);
    expect(third.allowed).toBe(false);
    expect(third.remaining).toBe(0);
    expect(third.retryAfter).toBeGreaterThan(0);
    expect(third.retryAfter).toBeLessThanOrEqual(86400);
  });

  it("las IPs no comparten cupo", async () => {
    const store = createMemoryStore();
    await store.hit("1.1.1.1", 1);

    expect((await store.hit("1.1.1.1", 1)).allowed).toBe(false);
    expect((await store.hit("2.2.2.2", 1)).allowed).toBe(true);
  });

  it("el cupo se renueva al cruzar la medianoche UTC", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-25T23:59:00Z"));
    const store = createMemoryStore();

    expect((await store.hit("3.3.3.3", 1)).allowed).toBe(true);
    expect((await store.hit("3.3.3.3", 1)).allowed).toBe(false);

    vi.setSystemTime(new Date("2026-12-26T00:01:00Z"));
    expect((await store.hit("3.3.3.3", 1)).allowed).toBe(true);
  });
});

describe("almacén de Upstash (REST sin SDK)", () => {
  const url = "https://example.upstash.io";
  const token = "test-token";

  it("cuenta con INCR + EXPIRE en una sola petición y lee el resultado", async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify([4, 1]), { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await createUpstashStore(url, token).hit("9.9.9.9", 3);

    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
    expect(result.retryAfter).toBeGreaterThan(0);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(calledUrl).toBe(url);
    expect(init.headers).toMatchObject({ Authorization: `Bearer ${token}` });

    const commands = JSON.parse(String(init.body)) as unknown[];
    expect(commands[0]).toBe("INCR");
    expect(commands[1]).toMatch(/^ratelimit:9\.9\.9\.9:\d{4}-\d{2}-\d{2}$/);
    expect(commands[2]).toBe("EXPIRE");
    expect(Number(commands[4])).toBeGreaterThan(0);
  });

  it("si Upstash responde con error HTTP, lanza (para el fail-open)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("boom", { status: 500 }))
    );
    await expect(
      createUpstashStore(url, token).hit("1.1.1.1", 30)
    ).rejects.toThrow(/500/);
  });

  it("si la red falla o la respuesta es basura, lanza (para el fail-open)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("red caída");
      })
    );
    await expect(
      createUpstashStore(url, token).hit("1.1.1.1", 30)
    ).rejects.toThrow(/red caída/);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response('"nope"', { status: 200 }))
    );
    await expect(
      createUpstashStore(url, token).hit("1.1.1.1", 30)
    ).rejects.toThrow(/respuesta inesperada/i);
  });
});

describe("consumeQuote (política fail-open)", () => {
  it("sin credenciales de Upstash usa el almacén en memoria", async () => {
    const result = await consumeQuote({}, "10.0.0.99", 30);
    expect(result).toEqual({ allowed: true, remaining: 29, retryAfter: 0 });
  });

  it("si el almacén falla, permite la consulta y avisa por log", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("red caída");
      })
    );

    const result = await consumeQuote(
      {
        UPSTASH_REDIS_REST_URL: "https://example.upstash.io",
        UPSTASH_REDIS_REST_TOKEN: "test-token",
      },
      "1.1.1.1",
      30
    );

    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(30);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/fail-open/));
  });
});
