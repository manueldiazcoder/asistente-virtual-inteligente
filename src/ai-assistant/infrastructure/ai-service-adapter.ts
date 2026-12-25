/**
 * Adaptador cliente: consume POST /api/chat (ADR-0003).
 *
 * El cliente no sabe qué modelo ni qué key usa el servidor: solo envía
 * el perfil activo + el historial y recibe texto en streaming. Si el
 * endpoint responde con error (p. ej. 429), se traduce a un mensaje
 * claro para mostrarlo en el chat.
 */

import type { IAIService, Message } from "../domain/models.ts";
import { getActiveProfileId } from "../profiles/index.ts";

class ProxyAIService implements IAIService {
  async sendMessage(
    messages: Message[],
    onToken: (token: string) => void
  ): Promise<void> {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        // Se lee al enviar: cada mensaje va con el perfil activo en ese
        // momento (el selector puede cambiarlo entre mensajes).
        profileId: getActiveProfileId(),
        // El servidor solo acepta user/assistant: los mensajes de sistema
        // (errores visibles en el chat) se quedan en el cliente.
        messages: messages
          .filter((m) => m.role === "user" || m.role === "assistant")
          .map(({ role, content }) => ({ role, content })),
      }),
    });

    if (!response.ok) throw await toError(response);

    const reader = response.body?.getReader();
    if (!reader) {
      throw new Error("El servidor no devolvió una respuesta legible.");
    }

    const decoder = new TextDecoder();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      onToken(decoder.decode(value, { stream: true }));
    }
  }
}

/** Convierte una respuesta de error del endpoint en un mensaje claro. */
const toError = async (response: Response): Promise<Error> => {
  let message = `El servidor respondió ${response.status}.`;
  try {
    const body = (await response.json()) as {
      error?: string;
      retryAfter?: number;
    };
    if (body.error) {
      message =
        response.status === 429
          ? `Límite alcanzado: ${body.error}`
          : body.error;
      if (response.status === 429 && body.retryAfter) {
        // Una espera diaria llega a ~24 h: en minutos sería ilegible.
        const minutes = Math.ceil(body.retryAfter / 60);
        message +=
          minutes >= 120
            ? ` Inténtalo en ~${Math.ceil(minutes / 60)} h.`
            : ` Inténtalo en ~${minutes} min.`;
      }
    }
  } catch {
    // Sin cuerpo JSON: nos quedamos con el mensaje genérico.
  }
  return new Error(message);
};

export const getAIService = (): IAIService => new ProxyAIService();
