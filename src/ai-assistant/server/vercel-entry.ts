/**
 * Entrada de Vercel Serverless Functions: POST /api/chat.
 *
 * Firma Web (Request → Response): el runtime Node de Vercel soporta
 * streaming con ReadableStream sin configuración extra (ADR-0003).
 * Toda la lógica vive en ./chat-handler.ts — el mismo módulo que
 * ejecuta el plugin de Vite durante `pnpm dev`.
 *
 * OJO: este archivo es solo la FUENTE. Vercel NO empaqueta src/ en
 * las functions (solo api/), así que `pnpm build:api` genera
 * api/chat.mjs como bundle autocontenido con esbuild, y es ese .mjs
 * (no este .ts) el que se despliega. Ver api/.gitignore.
 */

import { handleChat } from "./chat-handler";

export default async function handler(request: Request): Promise<Response> {
  // Cada entrada declara explícitamente qué variables de entorno reenvía:
  // el handler no ve el process.env completo, solo lo que necesita (DI).
  return handleChat(request, {
    ALIBABA_API_KEY: process.env.ALIBABA_API_KEY,
    ALIBABA_BASE_URL: process.env.ALIBABA_BASE_URL,
    FIRST_TOKEN_TIMEOUT_MS: process.env.FIRST_TOKEN_TIMEOUT_MS,
    MAX_OUTPUT_TOKENS: process.env.MAX_OUTPUT_TOKENS,
    HISTORY_WINDOW: process.env.HISTORY_WINDOW,
    RATE_LIMIT_PER_DAY: process.env.RATE_LIMIT_PER_DAY,
    UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
    UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
  });
}
