/**
 * ==============================================================================
 * CAPA 3: APPLICATION (src/features/ai-assistant/application/)
 * Gestión del estado y lógica de la aplicación (Hooks).
 * ==============================================================================
 */

import { useEffect, useState } from "react";
import type { AssistantProfile, Message } from "../domain/models.ts";
import { getAIService } from "../infrastructure/ai-service-adapter.ts";
import { useActiveProfile } from "../profiles/index.ts";

/** Primer mensaje de una conversación: el saludo del perfil. */
const welcomeOf = (profile: AssistantProfile): Message => ({
  id: "welcome",
  role: "assistant",
  content: profile.welcomeMessage,
  timestamp: Date.now(),
});

export const useChatService = () => {
  const profile = useActiveProfile();
  const [messages, setMessages] = useState<Message[]>(() => [
    welcomeOf(profile),
  ]);
  const [isLoading, setIsLoading] = useState(false);

  // Cambiar de perfil reinicia la conversación: la identidad nueva no
  // puede heredar respuestas de la anterior.
  useEffect(() => {
    setMessages([welcomeOf(profile)]);
    setIsLoading(false);
  }, [profile]);

  const sendMessage = async (content: string) => {
    if (!content.trim()) return;

    const userMsg: Message = {
      id: crypto.randomUUID(),
      role: "user",
      content,
      timestamp: Date.now(),
    };

    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setIsLoading(true);

    const assistantMsgId = crypto.randomUUID();
    setMessages((prev) => [
      ...prev,
      {
        id: assistantMsgId,
        role: "assistant",
        content: "",
        timestamp: Date.now(),
      },
    ]);

    try {
      const service = getAIService();

      await service.sendMessage(newMessages, (token) => {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantMsgId
              ? { ...msg, content: msg.content + token }
              : msg
          )
        );
      });
    } catch (error) {
      // El error queda como mensaje visible en el chat, no como excepción
      // silenciosa: el usuario siempre sabe qué pasó (429, red, etc.).
      const errorMsg =
        error instanceof Error ? error.message : "Error desconocido";
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "system",
          content: `Error: ${errorMsg}`,
          timestamp: Date.now(),
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  return {
    messages,
    isLoading,
    sendMessage,
  };
};
