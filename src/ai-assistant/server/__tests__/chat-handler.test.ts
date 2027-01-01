/**
 * Tests del handler de POST /api/chat: validación, modo demo y los
 * topes de costo de R7 (ventana de 10 mensajes, 300 tokens de salida).
 *
 * No tocan red: el modo live se cubre con un doble del SDK de AI; la
 * conectividad real queda en chat.smoke.test.ts (con ALIBABA_API_KEY).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { streamText } from "ai";
import {
  handleChat,
  HISTORY_WINDOW,
  MAX_OUTPUT_TOKENS,
  type DemoTiming,
} from "../chat-handler.ts";
import { getProfile, profiles } from "../../profiles/registry.ts";

vi.mock("ai", () => ({ streamText: vi.fn() }));

/** Sin esperas: el modo demo es instantáneo en los tests. */
const INSTANT: DemoTiming = { latencyMs: 0, tokenMs: 0 };

/**
 * Id válido derivado del registro: los tests hablan de "cualquier
 * perfil válido" en vez de nombrar uno concreto — el AC de ADR-0002
 * exige que el nombre de un perfil concreto no aparezca fuera de
 * profiles/, ni siquiera en los comentarios.
 */
const VALID_PROFILE_ID = Object.keys(profiles)[0];

/**
 * IP única por petición por defecto: cada test tiene su propio cupo de
 * R3 y nunca contamina a los demás. Los tests del límite pasan una IP
 * explícita para compartir contador.
 */
const post = (body: unknown, ip: string = crypto.randomUUID()): Request =>
  new Request("http://localhost/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify(body),
  });

const streamOf = (...chunks: string[]): ReadableStream<string> =>
  new ReadableStream<string>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });

const mockStreamText = vi.mocked(streamText);

/** Arguments registrados por el único llamado a streamText. */
const streamArgs = () =>
  mockStreamText.mock.calls[0][0] as unknown as {
    messages: Array<{ content: string }>;
    maxOutputTokens?: number;
    system?: string;
  };

beforeEach(() => {
  mockStreamText.mockReset();
  // El nivel 4 (ADR-0009) consulta GET /models cuando la cadena se
  // agota: sin este stub los tests tocarían red real. Devuelve lista
  // vacía → el descubrimiento no encuentra nada y el flujo de error
  // queda igual que antes. Los tests del discovery lo re-stubbean.
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: [] }),
    })
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("handleChat", () => {
  it("rechaza cuerpos inválidos con 400", async () => {
    const noBody = new Request("http://localhost/api/chat", {
      method: "POST",
    });
    expect((await handleChat(noBody, {}, INSTANT)).status).toBe(400);
    expect(
      (await handleChat(post({ messages: [] }), {}, INSTANT)).status
    ).toBe(400);
    expect(
      (await handleChat(post({ profileId: VALID_PROFILE_ID }), {}, INSTANT)).status
    ).toBe(400);
    expect(
      (
        await handleChat(
          post({ profileId: VALID_PROFILE_ID, messages: [{ foo: 1 }] }),
          {},
          INSTANT
        )
      ).status
    ).toBe(400);
  });

  it("devuelve 404 con la lista de perfiles ante un perfil desconocido", async () => {
    const response = await handleChat(
      post({
        profileId: "no-existe",
        messages: [{ role: "user", content: "hola" }],
      }),
      {},
      INSTANT
    );
    expect(response.status).toBe(404);
    const body = (await response.json()) as { error: string };
    expect(body.error).toContain(
      `Perfiles disponibles: ${Object.keys(profiles).join(", ")}`
    );
  });

  it("modo demo: sin API key hace streaming de la respuesta demo del perfil", async () => {
    const response = await handleChat(
      post({
        profileId: "generic",
        messages: [{ role: "user", content: "hola" }],
      }),
      {},
      INSTANT
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("X-Assistant-Mode")).toBe("demo");
    expect(response.headers.get("Content-Type")).toMatch(/text\/plain/);
    expect(await response.text()).toMatch(/asistente base/i);
  });

  it("modo demo: responde el fallback cuando ninguna palabra clave coincide", async () => {
    const response = await handleChat(
      post({
        profileId: "generic",
        messages: [{ role: "user", content: "xyzqwerty" }],
      }),
      {},
      INSTANT
    );
    expect(await response.text()).toMatch(/demostración/i);
  });

  it("R7: al modelo llegan los últimos 10 mensajes, 300 tokens y el prompt del perfil", async () => {
    mockStreamText.mockReturnValue({
      textStream: streamOf("ok"),
    } as unknown as ReturnType<typeof streamText>);

    const messages = Array.from({ length: 15 }, (_, i) => ({
      role: i % 2 === 0 ? ("user" as const) : ("assistant" as const),
      content: `mensaje-${i + 1}`,
    }));

    const response = await handleChat(
      post({ profileId: VALID_PROFILE_ID, messages }),
      { ALIBABA_API_KEY: "test-key" },
      INSTANT
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("X-Assistant-Mode")).toBe("alibaba");

    expect(mockStreamText).toHaveBeenCalledTimes(1);
    const args = streamArgs();
    expect(args.messages).toHaveLength(HISTORY_WINDOW);
    expect(args.messages[0].content).toBe("mensaje-6");
    expect(args.messages[HISTORY_WINDOW - 1].content).toBe("mensaje-15");
    expect(args.maxOutputTokens).toBe(MAX_OUTPUT_TOKENS);
    expect(args.system).toBe(getProfile(VALID_PROFILE_ID).systemPrompt);
  });

  it("R7: MAX_OUTPUT_TOKENS y HISTORY_WINDOW se cambian por env var", async () => {
    mockStreamText.mockReturnValue({
      textStream: streamOf("ok"),
    } as unknown as ReturnType<typeof streamText>);

    const messages = Array.from({ length: 8 }, (_, i) => ({
      role: i % 2 === 0 ? ("user" as const) : ("assistant" as const),
      content: `mensaje-${i + 1}`,
    }));

    const response = await handleChat(
      post({ profileId: "generic", messages }),
      { ALIBABA_API_KEY: "test-key", MAX_OUTPUT_TOKENS: "120", HISTORY_WINDOW: "4" },
      INSTANT
    );

    expect(response.status).toBe(200);
    const args = streamArgs();
    expect(args.maxOutputTokens).toBe(120);
    expect(args.messages).toHaveLength(4);
    expect(args.messages[0].content).toBe("mensaje-5");
  });

  it("R7: valores inválidos en las env vars caen a los defaults", async () => {
    mockStreamText.mockReturnValue({
      textStream: streamOf("ok"),
    } as unknown as ReturnType<typeof streamText>);

    const messages = Array.from({ length: 15 }, (_, i) => ({
      role: i % 2 === 0 ? ("user" as const) : ("assistant" as const),
      content: `mensaje-${i + 1}`,
    }));

    await handleChat(
      post({ profileId: "generic", messages }),
      { ALIBABA_API_KEY: "test-key", MAX_OUTPUT_TOKENS: "abc", HISTORY_WINDOW: "0" },
      INSTANT
    );

    const args = streamArgs();
    expect(args.maxOutputTokens).toBe(MAX_OUTPUT_TOKENS);
    expect(args.messages).toHaveLength(HISTORY_WINDOW);
  });

  it("devuelve 429 en JSON cuando la API reporta cuota agotada", async () => {
    // La cuota es POR MODELO (1M de tokens c/u): el handler baja a la
    // reserva antes de rendirse, y solo responde 429 cuando TODA la
    // cadena se quedó sin cuota (ADR-0009). Cada intento necesita un
    // stream nuevo: el SDK real crea uno por invocación.
    mockStreamText.mockImplementation(
      () =>
        ({
          textStream: new ReadableStream<string>({
            pull(controller) {
              controller.error(
                new Error("429 RESOURCE_EXHAUSTED: Quota exceeded for quota metric")
              );
            },
          }),
        }) as unknown as ReturnType<typeof streamText>
    );

    const response = await handleChat(
      post({
        profileId: "generic",
        messages: [{ role: "user", content: "hola" }],
      }),
      { ALIBABA_API_KEY: "test-key" },
      INSTANT
    );

    expect(response.status).toBe(429);
    const body = (await response.json()) as { error: string };
    expect(body.error).toMatch(/cuota/i);
    // La cuota de un modelo no rinde a las reservas: se gastó la cadena
    // completa (y el discovery no encontró nada con la key del test).
    expect(mockStreamText.mock.calls.length).toBeGreaterThanOrEqual(3);
  });

  it("SDK v5: un error por onError con stream cerrado responde 429, no 200 vacío", async () => {
    // Así se comporta el SDK real: cierra el stream y reporta por onError
    // (verificado contra la API con una key inválida).
    mockStreamText.mockImplementation((options) => {
      options.onError?.({
        error: Object.assign(
          new Error("429 RESOURCE_EXHAUSTED: Quota exceeded for quota metric"),
          { statusCode: 429 }
        ),
      });
      return {
        textStream: new ReadableStream<string>({
          start(controller) {
            controller.close();
          },
        }),
      } as unknown as ReturnType<typeof streamText>;
    });

    const response = await handleChat(
      post({
        profileId: "generic",
        messages: [{ role: "user", content: "hola" }],
      }),
      { ALIBABA_API_KEY: "test-key" },
      INSTANT
    );

    expect(response.status).toBe(429);
    const body = (await response.json()) as { error: string };
    expect(body.error).toMatch(/cuota/i);
  });

  it("Free Quota Only de Alibaba: 403 al agotarse la cuota responde 429, no 502", async () => {
    // Mensaje literal de la documentación oficial de Model Studio cuando
    // el interruptor Free Quota Only está activo y la cuota se agota
    // (HTTP 403, código AllocationQuota.FreeTierOnly). Verificado contra
    // la doc el 2026-12-27 al recomendar activar el interruptor.
    mockStreamText.mockImplementation((options) => {
      options.onError?.({
        error: Object.assign(
          new Error(
            "The free tier of the model has been exhausted. If you wish to continue access the model on a paid basis, please disable the \"use free tier only\" mode in the management console. (AllocationQuota.FreeTierOnly)"
          ),
          { statusCode: 403 }
        ),
      });
      return {
        textStream: new ReadableStream<string>({
          start(controller) {
            controller.close();
          },
        }),
      } as unknown as ReturnType<typeof streamText>;
    });

    const response = await handleChat(
      post({
        profileId: "generic",
        messages: [{ role: "user", content: "hola" }],
      }),
      { ALIBABA_API_KEY: "test-key" },
      INSTANT
    );

    expect(response.status).toBe(429);
    const body = (await response.json()) as { error: string };
    expect(body.error).toMatch(/cuota/i);
  });

  it("SDK v5: si el modelo no existe (error por onError), baja a la reserva", async () => {
    mockStreamText
      .mockImplementationOnce((options) => {
        options.onError?.({
          error: new Error("models/deprecated-x does not exist"),
        });
        return {
          textStream: new ReadableStream<string>({
            start(controller) {
              controller.close();
            },
          }),
        } as unknown as ReturnType<typeof streamText>;
      })
      .mockReturnValueOnce({
        textStream: streamOf("ok"),
      } as unknown as ReturnType<typeof streamText>);

    const response = await handleChat(
      post({
        profileId: "generic",
        messages: [{ role: "user", content: "hola" }],
      }),
      { ALIBABA_API_KEY: "test-key" },
      INSTANT
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("ok");
    // Primera reserva falló → se intentó el segundo modelo.
    expect(mockStreamText).toHaveBeenCalledTimes(2);
  });

  it("devuelve 502 con instrucciones si ningún modelo está disponible", async () => {
    mockStreamText.mockImplementation(() => {
      throw new Error("models/deprecated-x does not exist");
    });

    const response = await handleChat(
      post({
        profileId: "generic",
        messages: [{ role: "user", content: "hola" }],
      }),
      { ALIBABA_API_KEY: "test-key" },
      INSTANT
    );

    expect(response.status).toBe(502);
    const body = (await response.json()) as { error: string };
    expect(body.error).toMatch(/Modelos intentados/);
    // Lista la cadena real resuelta (catálogo: el preferido primero).
    expect(body.error).toMatch(/qwen4-35b-a3b/);
  });

  it("nivel 4: si toda la cadena se agota, rescata un modelo vivo de /models", async () => {
    // Toda la cadena (3 modelos) dice "Model not exist" — el escenario
    // de rotación de catálogo. El nivel 4 consulta /models, sondea el
    // candidato encontrado y responde con él (ADR-0009).
    mockStreamText
      .mockImplementationOnce(() => {
        throw new Error("Model not exist.");
      })
      .mockImplementationOnce(() => {
        throw new Error("Model not exist.");
      })
      .mockImplementationOnce(() => {
        throw new Error("Model not exist.");
      })
      .mockReturnValueOnce({
        textStream: streamOf("rescatado"),
      } as unknown as ReturnType<typeof streamText>);

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/models")) {
          return {
            ok: true,
            json: async () => ({ data: [{ id: "qwen-rescate" }] }),
          } as Response;
        }
        // Sonda del candidato: viva.
        return { ok: true, status: 200, json: async () => ({}) } as Response;
      })
    );

    const response = await handleChat(
      post({
        profileId: "generic",
        messages: [{ role: "user", content: "hola" }],
      }),
      { ALIBABA_API_KEY: "test-key" },
      INSTANT
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("rescatado");
    expect(response.headers.get("X-Assistant-Discovered")).toBe("true");
    expect(response.headers.get("X-Assistant-Model")).toBe("qwen-rescate");
    // 3 intentos de la cadena + 1 del modelo descubierto.
    expect(mockStreamText).toHaveBeenCalledTimes(4);
  });

  it("AI_DISCOVERY=off apaga el nivel 4: nunca consulta /models", async () => {
    mockStreamText.mockImplementation(() => {
      throw new Error("Model not exist.");
    });
    const fetchMock = vi.fn();

    vi.stubGlobal("fetch", fetchMock);

    const response = await handleChat(
      post({
        profileId: "generic",
        messages: [{ role: "user", content: "hola" }],
      }),
      { ALIBABA_API_KEY: "test-key", AI_DISCOVERY: "off" },
      INSTANT
    );

    expect(response.status).toBe(502);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("tope al primer token: un modelo colgado pasa a la reserva", async () => {
    // Stream que nunca produce nada: simula el cuelgue real de
    // gemini-flash-latest (2026-12-27). Sin el tope, handleChat se
    // quedaría esperando para siempre en vez de bajar a la reserva.
    const hanging = () =>
      ({
        textStream: new ReadableStream<string>({
          start() {
            /* nunca encola ni cierra */
          },
        }),
      }) as unknown as ReturnType<typeof streamText>;

    mockStreamText
      .mockImplementationOnce(() => hanging())
      .mockReturnValueOnce({
        textStream: streamOf("ok"),
      } as unknown as ReturnType<typeof streamText>);

    const response = await handleChat(
      post({
        profileId: "generic",
        messages: [{ role: "user", content: "hola" }],
      }),
      { ALIBABA_API_KEY: "test-key", FIRST_TOKEN_TIMEOUT_MS: "25" },
      INSTANT
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("ok");
    expect(mockStreamText).toHaveBeenCalledTimes(2);
  });

  it("tope al primer token: si todas las reservas cuelgan, 502 accionable", async () => {
    mockStreamText.mockImplementation(
      () =>
        ({
          textStream: new ReadableStream<string>({
            start() {
              /* nunca encola ni cierra */
            },
          }),
        }) as unknown as ReturnType<typeof streamText>
    );

    const response = await handleChat(
      post({
        profileId: "generic",
        messages: [{ role: "user", content: "hola" }],
      }),
      { ALIBABA_API_KEY: "test-key", FIRST_TOKEN_TIMEOUT_MS: "25" },
      INSTANT
    );

    expect(response.status).toBe(502);
    const body = (await response.json()) as { error: string };
    expect(body.error).toMatch(/Sin primer token/);
    expect(body.error).toMatch(/Modelos intentados/);
  });
});

describe("R3: rate limiting por IP", () => {
  const message = {
    profileId: "generic",
    messages: [{ role: "user", content: "hola" }],
  };

  it("aplica el límite por defecto de 30/día y expone las cabeceras", async () => {
    const response = await handleChat(post(message), {}, INSTANT);

    expect(response.status).toBe(200);
    expect(response.headers.get("X-RateLimit-Limit")).toBe("30");
    expect(response.headers.get("X-RateLimit-Remaining")).toBe("29");
  });

  it("la consulta que rebasa el límite da 429 con retryAfter, sin tocar el proveedor", async () => {
    const ip = "203.0.113.10";
    const env = { ALIBABA_API_KEY: "test-key", RATE_LIMIT_PER_DAY: "2" };
    mockStreamText.mockImplementation(
      () =>
        ({ textStream: streamOf("ok") }) as unknown as ReturnType<
          typeof streamText
        >
    );

    const first = await handleChat(post(message, ip), env, INSTANT);
    const second = await handleChat(post(message, ip), env, INSTANT);
    const third = await handleChat(post(message, ip), env, INSTANT);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.headers.get("X-RateLimit-Remaining")).toBe("0");
    expect(third.status).toBe(429);

    const body = (await third.json()) as { error: string; retryAfter: number };
    expect(body.error).toMatch(/cupo diario de 2 consultas/i);
    expect(body.retryAfter).toBeGreaterThan(0);
    expect(third.headers.get("Retry-After")).toBe(String(body.retryAfter));
    expect(third.headers.get("X-RateLimit-Remaining")).toBe("0");

    // Se bloquea ANTES del proveedor: solo se llamó los 2 permitidos.
    expect(mockStreamText).toHaveBeenCalledTimes(2);
  });

  it("las IPs tienen cupos independientes", async () => {
    const env = { RATE_LIMIT_PER_DAY: "1" };

    expect(
      (await handleChat(post(message, "198.51.100.1"), env, INSTANT)).status
    ).toBe(200);
    expect(
      (await handleChat(post(message, "198.51.100.1"), env, INSTANT)).status
    ).toBe(429);
    // Otra IP conserva su propio cupo.
    expect(
      (await handleChat(post(message, "198.51.100.2"), env, INSTANT)).status
    ).toBe(200);
  });

  it("RATE_LIMIT_PER_DAY=0 desactiva el límite (desarrollo)", async () => {
    const env = { RATE_LIMIT_PER_DAY: "0" };

    for (let i = 0; i < 5; i++) {
      const response = await handleChat(
        post(message, "192.0.2.1"),
        env,
        INSTANT
      );
      expect(response.status).toBe(200);
      expect(response.headers.get("X-RateLimit-Limit")).toBeNull();
    }
  });

  it("con Upstash configurado el conteo vive en Upstash", async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify([1, 1]), { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);

    const response = await handleChat(
      post(message, "203.0.113.50"),
      {
        UPSTASH_REDIS_REST_URL: "https://example.upstash.io",
        UPSTASH_REDIS_REST_TOKEN: "token",
      },
      INSTANT
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("X-RateLimit-Remaining")).toBe("29");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url] = fetchMock.mock.calls[0] as unknown as [string];
    expect(url).toBe("https://example.upstash.io");
  });

  it("si Upstash falla, la consulta pasa igual (fail-open, ADR-0005)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("red caída");
      })
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const response = await handleChat(
      post(message, "203.0.113.51"),
      {
        UPSTASH_REDIS_REST_URL: "https://example.upstash.io",
        UPSTASH_REDIS_REST_TOKEN: "token",
      },
      INSTANT
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toMatch(/asistente base/i);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/fail-open/));
  });
});
