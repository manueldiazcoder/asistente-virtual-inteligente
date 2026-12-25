/**
 * Tests del handler de POST /api/chat: validación, modo demo y los
 * topes de costo de R7 (ventana de 10 mensajes, 300 tokens de salida).
 *
 * No tocan red: el modo live se cubre con un doble del SDK de AI; la
 * conectividad real queda en chat.smoke.test.ts (con GEMINI_API_KEY).
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { streamText } from "ai";
import {
  handleChat,
  HISTORY_WINDOW,
  MAX_OUTPUT_TOKENS,
  type DemoTiming,
} from "../chat-handler";
import { getProfile } from "../../profiles/registry";

vi.mock("ai", () => ({ streamText: vi.fn() }));

/** Sin esperas: el modo demo es instantáneo en los tests. */
const INSTANT: DemoTiming = { latencyMs: 0, tokenMs: 0 };

const post = (body: unknown): Request =>
  new Request("http://localhost/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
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
      (await handleChat(post({ profileId: "calima" }), {}, INSTANT)).status
    ).toBe(400);
    expect(
      (
        await handleChat(
          post({ profileId: "calima", messages: [{ foo: 1 }] }),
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
    expect(body.error).toMatch(/Perfiles disponibles: calima, generic/);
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
      post({ profileId: "calima", messages }),
      { GEMINI_API_KEY: "test-key" },
      INSTANT
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("X-Assistant-Mode")).toBe("gemini");

    expect(mockStreamText).toHaveBeenCalledTimes(1);
    const args = streamArgs();
    expect(args.messages).toHaveLength(HISTORY_WINDOW);
    expect(args.messages[0].content).toBe("mensaje-6");
    expect(args.messages[HISTORY_WINDOW - 1].content).toBe("mensaje-15");
    expect(args.maxOutputTokens).toBe(MAX_OUTPUT_TOKENS);
    expect(args.system).toBe(getProfile("calima").systemPrompt);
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
      { GEMINI_API_KEY: "test-key", MAX_OUTPUT_TOKENS: "120", HISTORY_WINDOW: "4" },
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
      { GEMINI_API_KEY: "test-key", MAX_OUTPUT_TOKENS: "abc", HISTORY_WINDOW: "0" },
      INSTANT
    );

    const args = streamArgs();
    expect(args.maxOutputTokens).toBe(MAX_OUTPUT_TOKENS);
    expect(args.messages).toHaveLength(HISTORY_WINDOW);
  });

  it("devuelve 429 en JSON cuando la API reporta cuota agotada", async () => {
    mockStreamText.mockReturnValue({
      textStream: new ReadableStream<string>({
        pull(controller) {
          controller.error(
            new Error("429 RESOURCE_EXHAUSTED: Quota exceeded for quota metric")
          );
        },
      }),
    } as unknown as ReturnType<typeof streamText>);

    const response = await handleChat(
      post({
        profileId: "generic",
        messages: [{ role: "user", content: "hola" }],
      }),
      { GEMINI_API_KEY: "test-key" },
      INSTANT
    );

    expect(response.status).toBe(429);
    const body = (await response.json()) as { error: string };
    expect(body.error).toMatch(/cuota/i);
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
      { GEMINI_API_KEY: "test-key" },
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
          error: new Error("models/gemini-x does not exist"),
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
      { GEMINI_API_KEY: "test-key" },
      INSTANT
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("ok");
    // Primera reserva falló → se intentó el segundo modelo.
    expect(mockStreamText).toHaveBeenCalledTimes(2);
  });

  it("devuelve 502 con instrucciones si ningún modelo está disponible", async () => {
    mockStreamText.mockImplementation(() => {
      throw new Error("models/gemini-x does not exist");
    });

    const response = await handleChat(
      post({
        profileId: "generic",
        messages: [{ role: "user", content: "hola" }],
      }),
      { GEMINI_API_KEY: "test-key" },
      INSTANT
    );

    expect(response.status).toBe(502);
    const body = (await response.json()) as { error: string };
    expect(body.error).toMatch(/Modelos intentados/);
    expect(body.error).toMatch(/gemini-flash-latest/);
  });
});
