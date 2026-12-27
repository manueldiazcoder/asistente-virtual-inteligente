/**
 * Smoke test del camino real: el handler de POST /api/chat contra
 * Alibaba (Model Studio) con la key del servidor.
 *
 * NO corre en CI ni en `pnpm test`: necesita ALIBABA_API_KEY y consume
 * cuota del free tier. Se corre a mano antes de una demo:
 *
 *   ALIBABA_API_KEY=sk-... pnpm test:smoke
 *
 * Sin key se omite, igual que antes: un smoke parcial sigue siendo útil.
 * Si Alibaba retiró el modelo, el fallo aparece con el mensaje accionable
 * de buildModelErrorMessage (archivo a tocar y dónde mirar los IDs
 * vigentes). Ese es el objetivo: que el error diga qué hacer, no que
 * reviente en medio de una entrevista.
 */

import { describe, it, expect } from "vitest";
import { handleChat } from "../chat-handler.ts";

const askOnce = async (apiKey: string): Promise<string> => {
  const response = await handleChat(
    new Request("http://localhost/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        profileId: "generic",
        messages: [
          { role: "user", content: "Responde solo con la palabra: listo" },
        ],
      }),
    }),
    { ALIBABA_API_KEY: apiKey }
  );

  expect(response.ok).toBe(true);
  expect(response.headers.get("X-Assistant-Mode")).toBe("alibaba");
  return response.text();
};

describe("smoke: POST /api/chat contra Alibaba", () => {
  const apiKey = process.env.ALIBABA_API_KEY ?? "";

  it.skipIf(!apiKey)(
    "responde con el modelo configurado",
    { timeout: 30_000 },
    async () => {
      const answer = await askOnce(apiKey);

      // Que llegó texto real: no un string vacío ni un fallo silencioso.
      expect(answer.trim().length).toBeGreaterThan(0);
    }
  );
});
