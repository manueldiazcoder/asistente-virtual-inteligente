import type { IAIService, Message, AIProviderId } from "../domain/models";
import { streamText } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { activeProfile } from "../profiles";
import {
  buildModelErrorMessage,
  getModelCandidates,
  isModelNotFoundError,
  type RealProviderId,
} from "./ai-models";

class MockAIService implements IAIService {
  async sendMessage(
    messages: Message[],
    _apiKey: string,
    onToken: (token: string) => void
  ): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 600)); // Latencia red

    const lastMsg = messages[messages.length - 1].content.toLowerCase();

    // El modo demo responde con las demoReplies del perfil activo: el motor
    // no conoce ningún dominio en particular.
    const match = activeProfile.demoReplies.find((reply) =>
      reply.keywords.some((keyword) => lastMsg.includes(keyword))
    );
    const response = match ? match.response : activeProfile.fallbackReply;

    // Stream simulado
    const chunks = response.split(" ");
    for (const chunk of chunks) {
      await new Promise((r) => setTimeout(r, 50));
      onToken(chunk + " ");
    }
  }
}

class VercelSDKService implements IAIService {
  private provider: RealProviderId;

  constructor(provider: RealProviderId) {
    this.provider = provider;
  }

  /** Crea el modelo del SDK para el proveedor, sin resolver el id todavía. */
  private createModel(modelId: string, apiKey: string) {
    switch (this.provider) {
      case "openai":
        // `.chat` usa la API de Chat Completions, que es la que este proyecto
        // maneja. El resto de la familia del SDK va por Responses API.
        return createOpenAI({ apiKey }).chat(modelId);
      case "claude":
        return createAnthropic({ apiKey }).chat(modelId);
      case "gemini":
        return createGoogleGenerativeAI({ apiKey }).chat(modelId);
    }
  }

  async sendMessage(
    messages: Message[],
    apiKey: string,
    onToken: (token: string) => void
  ): Promise<void> {
    if (!apiKey) {
      throw new Error(`API Key no configurada para ${this.provider}`);
    }

    const modelMessages = messages.map((m) => ({
      role: m.role as "user" | "assistant" | "system",
      content: m.content,
    }));

    const candidates = getModelCandidates(this.provider);
    const attempted: string[] = [];
    let lastError: unknown;

    // Se intenta el modelo preferido y, si la API dice que ya no existe, se
    // baja a la siguiente reserva. Otros fallos (clave, saldo, red) no tienen
    // nada que ver con el modelo, así que se propagan de inmediato.
    for (const modelId of candidates) {
      attempted.push(modelId);

      try {
        const { textStream } = await streamText({
          model: this.createModel(modelId, apiKey),
          system: activeProfile.systemPrompt,
          messages: modelMessages,
        });

        for await (const chunk of textStream) {
          onToken(chunk);
        }

        return;
      } catch (error) {
        if (!isModelNotFoundError(error)) throw error;
        lastError = error;
      }
    }

    throw new Error(
      buildModelErrorMessage(this.provider, attempted, lastError)
    );
  }
}

export const getAIService = (provider: AIProviderId): IAIService => {
  if (provider === "mock") return new MockAIService();
  return new VercelSDKService(provider);
};
