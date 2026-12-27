// @vitest-environment jsdom
/**
 * Tests de la capa de aplicación: el hook que maneja el estado del chat.
 *
 * Cubren el flujo que ve el usuario: el saludo del perfil, que la
 * respuesta del proxy se acumula en streaming y que un error del
 * servidor queda como mensaje visible en el chat (no como excepción
 * silenciosa).
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { useChatService } from "../useChatService.ts";
import {
  getActiveProfile,
  getActiveProfileId,
  getProfile,
  setActiveProfile,
} from "../../profiles/index.ts";

/** Id del perfil por defecto, capturado antes de que ningún test cambie el store. */
const DEFAULT_PROFILE_ID = getActiveProfileId();

const encoder = new TextEncoder();

const stubStream = (chunks: string[]) => {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              for (const chunk of chunks) {
                controller.enqueue(encoder.encode(chunk));
              }
              controller.close();
            },
          }),
          { headers: { "Content-Type": "text/plain" } }
        )
    )
  );
};

const stubError = (status: number, error: string) => {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(JSON.stringify({ error }), {
          status,
          headers: { "Content-Type": "application/json" },
        })
    )
  );
};

afterEach(() => {
  vi.unstubAllGlobals();
  // El store del perfil activo vive entre tests: se restaura el default.
  setActiveProfile(DEFAULT_PROFILE_ID);
});

describe("useChatService", () => {
  it("arranca con el mensaje de bienvenida del perfil activo", () => {
    const { result } = renderHook(() => useChatService());

    expect(result.current.messages).toHaveLength(1);
    expect(result.current.messages[0].role).toBe("assistant");
    // El saludo viene de la configuración del perfil, no del motor.
    expect(result.current.messages[0].content).toBe(
      getActiveProfile().welcomeMessage
    );
  });

  it("el mensaje del usuario entra y la respuesta del proxy se acumula en streaming", async () => {
    stubStream(["Hotel ", "disponible ", "hoy."]);
    const { result } = renderHook(() => useChatService());

    await act(async () => {
      await result.current.sendMessage("necesito un hotel");
    });

    expect(result.current.messages.some((m) => m.role === "user")).toBe(true);

    // La respuesta del asistente quedó completa, no vacía ni a medias.
    await waitFor(() => {
      const assistantMessages = result.current.messages.filter(
        (m) => m.role === "assistant"
      );
      const last = assistantMessages[assistantMessages.length - 1];
      expect(last.content).toBe("Hotel disponible hoy.");
    });
  });

  it("si el servidor responde con error, queda como mensaje visible en el chat", async () => {
    stubError(429, "Se agotó la cuota de la API de Alibaba.");
    const { result } = renderHook(() => useChatService());

    await act(async () => {
      await result.current.sendMessage("hola");
    });

    // El error quedó como mensaje visible en el chat, no propagado.
    const systemMessage = result.current.messages.find(
      (m) => m.role === "system"
    );
    expect(systemMessage?.content).toMatch(/cuota/i);

    // Y el input se reactiva: el usuario puede seguir intentándolo.
    expect(result.current.isLoading).toBe(false);
  });

  it("cambiar de perfil reinicia la conversación con el nuevo saludo", async () => {
    stubStream(["ok"]);
    const { result } = renderHook(() => useChatService());

    await act(async () => {
      await result.current.sendMessage("hola");
    });
    expect(result.current.messages.length).toBeGreaterThan(1);

    // El selector cambia el perfil en runtime…
    act(() => {
      setActiveProfile("generic");
    });

    // …y la conversación no hereda la identidad anterior: queda solo
    // el saludo del perfil entrante (el system prompt del servidor
    // también cambiará en el siguiente mensaje).
    expect(result.current.messages).toHaveLength(1);
    expect(result.current.messages[0].content).toBe(
      getProfile("generic").welcomeMessage
    );
  });
});
