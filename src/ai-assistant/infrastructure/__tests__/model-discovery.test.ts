/**
 * Tests del auto-descubrimiento de modelos (ADR-0009).
 *
 * Protegen las tres garantías del nivel 4: no gastar cuota en lo que se
 * sabe caído (excluidos/retired), sondear barato y con tope, y cachear
 * el modelo vivo encontrado. Ninguno toca red: fetch se inyecta.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  auditModelCatalog,
  discoverAliveModel,
  isTextChatModel,
  listModelIds,
  rankDiscoveryCandidates,
  resetDiscoveryCache,
  MAX_PROBES,
  DISCOVERY_CACHE_TTL_MS,
} from "../model-discovery.ts";

const OPTIONS = { apiKey: "test-key", baseURL: "https://api.test/v1" };

/** fetch doble: /models → lista dada; probes → el estado por modelo. */
const fetchWith = (
  modelIds: string[],
  alive: Record<string, boolean>
): ReturnType<typeof vi.fn> =>
  vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("/models")) {
      return {
        ok: true,
        json: async () => ({ data: modelIds.map((id) => ({ id })) }),
      } as Response;
    }
    const probeBody = JSON.parse(String(init?.body)) as { model: string };
    const aliveModel = alive[probeBody.model] ?? false;
    return {
      ok: aliveModel,
      status: aliveModel ? 200 : 403,
      json: async () => ({}),
    } as Response;
  });

beforeEach(() => {
  resetDiscoveryCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("isTextChatModel", () => {
  it("descarta lo que no es chat de texto", () => {
    // Embeddings, audio, imagen, visión, realtime, omni: no sirven como
    // reserva de un asistente conversacional.
    const NOT_CHAT = [
      "text-embedding-v3",
      "qwen-audio-3.1-realtime-flash",
      "qwen-image-3.0-pro",
      "qwen3.8-omni-flash",
      "qwen3-vl-plus",
      "qwen-vl-ocr",
      "qwen-rerank-v3",
      "wan2.6-t2v",
      "decision-model",
    ];
    for (const id of NOT_CHAT) expect(isTextChatModel(id)).toBe(false);
  });

  it("acepta los modelos de texto", () => {
    const CHAT = ["qwen4-35b-a3b", "qwen3.8-flash", "deepseek-v4.1-flash", "glm-5.4", "kimi-k3"];
    for (const id of CHAT) expect(isTextChatModel(id)).toBe(true);
  });
});

describe("rankDiscoveryCandidates", () => {
  it("las familias preferidas van primero", () => {
    // qwen4-35b-a3b fue el preferido verificado en vivo; el orden de la
    // sonda determina el modelo que usará la demo en un rescate.
    const ranked = rankDiscoveryCandidates([
      "glm-5.2",
      "qwen3.7-plus",
      "qwen4-max",
      "qwen3.8-flash",
    ]);
    expect(ranked[0]).toMatch(/^qwen4-/);
    expect(ranked[1]).toMatch(/^qwen3\.8/);
  });

  it("excluye los ya intentados, los retirados y los repetidos", () => {
    const ranked = rankDiscoveryCandidates(
      ["qwen4-max", "qwen4-max", "old-model", "qwen3.8-flash"],
      { excluded: ["qwen4-max"], retired: ["old-model"] }
    );
    expect(ranked).toEqual(["qwen3.8-flash"]);
  });
});

describe("listModelIds", () => {
  it("parsea la lista del proveedor", async () => {
    const fetchImpl = fetchWith(["qwen4-35b-a3b", "qwen-image-3.0"], {});
    await expect(
      listModelIds("k", "https://api.test/v1", fetchImpl as unknown as typeof fetch)
    ).resolves.toEqual(["qwen4-35b-a3b", "qwen-image-3.0"]);
  });

  it("respuesta no-ok o cuerpo raros → lista vacía, sin lanzar", async () => {
    const notOk = vi.fn(async () => ({ ok: false }) as Response);
    await expect(
      listModelIds("k", "https://api.test/v1", notOk as unknown as typeof fetch)
    ).resolves.toEqual([]);

    const weird = vi.fn(async () => ({
      ok: true,
      json: async () => ({ data: "no-es-array" }),
    }) as Response);
    await expect(
      listModelIds("k", "https://api.test/v1", weird as unknown as typeof fetch)
    ).resolves.toEqual([]);
  });
});

describe("auditModelCatalog", () => {
  it("sondea todo el catálogo de texto y clasifica cada veredicto", async () => {
    // La auditoría NO excluye retired (su valor es ver si volvieron) ni
    // limita por defecto: es el inventario completo del nivel 4.
    const fetchImpl = fetchWith(
      ["qwen4-35b-a3b", "qwen3.8-flash", "qwen-image-3.0", "old-model"],
      { "qwen4-35b-a3b": true, "qwen3.8-flash": false, "old-model": false }
    );

    const entries = await auditModelCatalog({
      ...OPTIONS,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    // Los de imagen quedaron fuera del filtro de texto.
    expect(entries.map((entry) => entry.id)).toEqual([
      "qwen4-35b-a3b",
      "qwen3.8-flash",
      "old-model",
    ]);
    expect(entries[0]).toMatchObject({ verdict: "alive", status: 200 });
    expect(entries[1]).toMatchObject({ verdict: "no-quota", status: 403 });
    expect(entries[2]).toMatchObject({ verdict: "no-quota", status: 403 });
  });

  it("respeta maxProbes como tope de la tabla", async () => {
    const fetchImpl = fetchWith(
      ["qwen4-35b-a3b", "qwen3.8-flash", "qwen4-max"],
      {}
    );
    const entries = await auditModelCatalog({
      ...OPTIONS,
      maxProbes: 2,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(entries).toHaveLength(2);
  });
});

describe("discoverAliveModel", () => {
  it("sondea hasta encontrar uno con cuota viva", async () => {
    // El primero del catálogo está sin cuota (403) — como deepseek el
    // 2027-01-01 —; el segundo responde. Debe devolver el segundo.
    const fetchImpl = fetchWith(
      ["qwen4-35b-a3b", "qwen3.8-flash", "qwen4-max"],
      { "qwen4-35b-a3b": false, "qwen3.8-flash": true }
    );

    const model = await discoverAliveModel({
      ...OPTIONS,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(model).toBe("qwen3.8-flash");
    // /models + sondas en orden de score: qwen4-35b-a3b (0, sin cuota),
    // qwen4-max (0, sin cuota) y qwen3.8-flash (1, viva).
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });

  it("si ninguno tiene cuota, devuelve null sin gastar más probes", async () => {
    const fetchImpl = fetchWith(["qwen4-35b-a3b", "qwen3.8-flash"], {
      "qwen4-35b-a3b": false,
      "qwen3.8-flash": false,
    });

    const model = await discoverAliveModel({
      ...OPTIONS,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(model).toBeNull();
    // /models + exactamente MAX_PROBES sondas como máximo (aquí2 IDs).
    expect(fetchImpl.mock.calls.length).toBeLessThanOrEqual(1 + MAX_PROBES);
  });

  it("candela el modelo vivo: el siguiente rescate no vuelve a listar", async () => {
    const fetchImpl = fetchWith(["qwen4-35b-a3b"], { "qwen4-35b-a3b": true });
    const fetchType = fetchImpl as unknown as typeof fetch;

    await expect(
      discoverAliveModel({ ...OPTIONS, fetchImpl: fetchType })
    ).resolves.toBe("qwen4-35b-a3b");
    const callsAfterFirst = fetchImpl.mock.calls.length; // /models + probe

    // Dentro del TTL: solo el probe del caché (sin GET /models).
    await expect(
      discoverAliveModel({
        ...OPTIONS,
        fetchImpl: fetchType,
        now: Date.now() + DISCOVERY_CACHE_TTL_MS - 1000,
      })
    ).resolves.toBe("qwen4-35b-a3b");
    expect(fetchImpl.mock.calls.length).toBe(callsAfterFirst + 1);

    // Vencido el TTL: vuelve a consultar /models.
    await discoverAliveModel({
      ...OPTIONS,
      fetchImpl: fetchType,
      now: Date.now() + DISCOVERY_CACHE_TTL_MS + 1000,
    });
    expect(fetchImpl.mock.calls.length).toBeGreaterThan(callsAfterFirst + 1);

    // El caché no sirve si el modelo quedó en la cadena actual.
    resetDiscoveryCache();
    await discoverAliveModel({ ...OPTIONS, fetchImpl: fetchType });
    await expect(
      discoverAliveModel({
        ...OPTIONS,
        fetchImpl: fetchType,
        excluded: ["qwen4-35b-a3b"],
      })
    ).resolves.toBeNull();
  });
});
