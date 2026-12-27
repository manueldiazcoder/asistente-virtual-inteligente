/**
 * Tests del adaptador cliente: el proxy contra POST /api/chat.
 *
 * No tocan red real: se stubbea fetch con respuestas en streaming, así
 * se cubre el código que el usuario ve (acumulación de tokens, manejo
 * de errores) sin necesitar servidor ni API key.
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { getAIService } from "../ai-service-adapter.ts";
import { getActiveProfile } from "../../profiles/index.ts";
import type { Message } from "../../domain/models.ts";

const buildMessage = (
  content: string,
  role: Message["role"] = "user"
): Message => ({
  id: crypto.randomUUID(),
  role,
  content,
  timestamp: Date.now(),
});

const encoder = new TextEncoder();

/** fetch stub que responde con un stream de texto dado. */
const stubStream = (chunks: string[]) => {
  const fetchMock = vi.fn(
    async () =>
      new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
            controller.close();
          },
        }),
        {
          status: 200,
          headers: { "Content-Type": "text/plain", "X-Assistant-Mode": "demo" },
        }
      )
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("adaptador de servicios de IA", () => {
  it("la fábrica devuelve el proxy que habla con /api/chat", () => {
    expect(getAIService().constructor.name).toBe("ProxyAIService");
  });

  it("publica el perfil activo con el historial y acumula el stream en trozos", async () => {
    const fetchMock = stubStream(["Hola ", "mundo"]);
    const tokens: string[] = [];

    await getAIService().sendMessage(
      [
        buildMessage("hola"),
        buildMessage("asistente", "assistant"),
        buildMessage("error", "system"), // no viaja al servidor
      ],
      (token) => tokens.push(token)
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("/api/chat");

    const body = JSON.parse(String(init.body)) as {
      profileId: string;
      messages: Array<{ role: string; content: string }>;
    };
    expect(body.profileId).toBe(getActiveProfile().id);
    // Solo user/assistant: el mensaje de sistema se queda en el cliente.
    expect(body.messages).toEqual([
      { role: "user", content: "hola" },
      { role: "assistant", content: "asistente" },
    ]);

    // Streaming, no un bloque único.
    expect(tokens.length).toBeGreaterThan(1);
    expect(tokens.join("")).toBe("Hola mundo");
  });

  it("un error del endpoint se convierte en un mensaje claro", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ error: "Se agotó la cuota de la API de Alibaba." }),
            { status: 429, headers: { "Content-Type": "application/json" } }
          )
      )
    );

    await expect(
      getAIService().sendMessage([buildMessage("hola")], () => {})
    ).rejects.toThrow(/Límite alcanzado.*cuota/);
  });

  it("un 429 con retryAfter indica cuándo volver, en minutos o en horas", async () => {
    const rejectWith = (retryAfter: number) =>
      vi.stubGlobal(
        "fetch",
        vi.fn(
          async () =>
            new Response(
              JSON.stringify({
                error: "Se agotó el cupo diario de 30 consultas.",
                retryAfter,
              }),
              { status: 429, headers: { "Content-Type": "application/json" } }
            )
        )
      );

    // Cupo diario: la espera puede ser de horas → "h", no "min".
    rejectWith(36000);
    await expect(
      getAIService().sendMessage([buildMessage("hola")], () => {})
    ).rejects.toThrow(/~10 h/);

    rejectWith(180);
    await expect(
      getAIService().sendMessage([buildMessage("hola")], () => {})
    ).rejects.toThrow(/~3 min/);
  });
});
