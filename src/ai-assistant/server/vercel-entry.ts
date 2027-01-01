/**
 * Entrada de Vercel Serverless Functions: POST /api/chat.
 *
 * Vercel (runtime Node) invoca las functions con la firma de `http`:
 * handler(req: IncomingMessage, res: ServerResponse). `handleChat` está
 * escrito contra la firma Web (Request → Response) porque es el mismo
 * módulo que ejecuta el plugin de Vite durante `pnpm dev` — este wrapper
 * hace de puente entre ambos mundos (ADR-0003).
 *
 * OJO: este archivo es solo la FUENTE. Vercel NO empaqueta src/ en sus
 * functions, así que `pnpm build:api` genera api/chat.mjs como bundle
 * autocontenido con esbuild, y es ese .mjs el que se despliega. Ver el
 * banner de api/chat.mjs.
 */

import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { handleChat } from "./chat-handler";

/** Variables que la function reenvía: el handler no ve process.env completo (DI). */
const chatEnv = () => ({
  ALIBABA_API_KEY: process.env.ALIBABA_API_KEY,
  ALIBABA_BASE_URL: process.env.ALIBABA_BASE_URL,
  FIRST_TOKEN_TIMEOUT_MS: process.env.FIRST_TOKEN_TIMEOUT_MS,
  MAX_OUTPUT_TOKENS: process.env.MAX_OUTPUT_TOKENS,
  HISTORY_WINDOW: process.env.HISTORY_WINDOW,
  RATE_LIMIT_PER_DAY: process.env.RATE_LIMIT_PER_DAY,
  UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
  UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
  AI_MODELS: process.env.AI_MODELS,
  AI_DISCOVERY: process.env.AI_DISCOVERY,
});

/** Lee el body de un IncomingMessage como Buffer. */
const readBody = async (req: IncomingMessage): Promise<Buffer> => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
};

/** Adaptador: IncomingMessage (Node) → Request (Web) para handleChat. */
const toWebRequest = async (req: IncomingMessage): Promise<Request> => {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) value.forEach((v) => headers.append(key, v));
    else headers.set(key, value);
  }
  const method = req.method ?? "GET";
  const body =
    method === "GET" || method === "HEAD" ? undefined : await readBody(req);
  return new Request(`http://${req.headers.host ?? "localhost"}${req.url ?? "/"}`, {
    method,
    headers,
    // Uint8Array para satisfacer el tipo BodyInit (Buffer no casa en TS5.x)
    body: body ? new Uint8Array(body) : undefined,
  });
};

/** Adaptador: Response (Web) → ServerResponse (Node), preservando el streaming. */
const writeWebResponse = (response: Response, res: ServerResponse): void => {
  res.statusCode = response.status;
  response.headers.forEach((value, key) => {
    // Content-Length no aplica: la respuesta sale en chunked (streaming).
    if (key !== "content-length") res.setHeader(key, value);
  });
  if (!response.body) {
    res.end();
    return;
  }
  Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]).pipe(res);
};

/**
 * Doble firma por seguridad: Vercel invoca con (req, res) de Node, pero si
 * algún runtime pasara un Request de Web se usa directo (se detecta porque
 * Headers de Web sí tiene .get, y un IncomingMessage no).
 */
export default async function handler(
  request: IncomingMessage | Request,
  response?: ServerResponse,
): Promise<void | Response> {
  if (response !== undefined && typeof request.headers?.get !== "function") {
    writeWebResponse(
      await handleChat(await toWebRequest(request as IncomingMessage), chatEnv()),
      response,
    );
    return;
  }
  return handleChat(request as Request, chatEnv());
}
