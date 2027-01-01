/**
 * ==============================================================================
 * MINI-SERVIDOR DEL CONTENEDOR (ADR-0004)
 * ==============================================================================
 *
 * Sirve el build del cliente (dist/) y delega POST /api/chat en
 * handleChat — el MISMO handler de Vercel (api/chat.ts) y del plugin de
 * Vite (pnpm dev). Sin frameworks ni build del servidor: Node >= 22.18
 * ejecuta este TypeScript nativamente (type stripping), por eso todos
 * los imports relativos llevan extensión explícita.
 *
 * Uso:  pnpm build && node server.ts    (o: docker compose up --build)
 */

import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { handleChat } from "./src/ai-assistant/server/chat-handler.ts";

const PORT = Number(process.env.PORT ?? 8080);
// Sin barra final: el guardián antitraversal compara con DIST + sep.
const DIST = fileURLToPath(new URL("./dist", import.meta.url));

/** Tipos MIME de los assets que emite Vite. */
const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

/** POST /api/chat → el mismo handler que en producción (ADR-0003). */
const handleApiChat = async (
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);

  const request = new Request("http://localhost/api/chat", {
    method: "POST",
    headers: Object.entries(req.headers).map(
      ([name, value]) =>
        [
          name,
          Array.isArray(value) ? value.join(", ") : (value ?? ""),
        ] as [string, string]
    ),
    body: Buffer.concat(chunks),
  });

  // Cada entrada declara qué variables reenvía (inyección de entorno).
  const response = await handleChat(request, {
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

  res.statusCode = response.status;
  response.headers.forEach((value, key) => res.setHeader(key, value));

  if (!response.body) {
    res.end();
    return;
  }
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    res.write(Buffer.from(value));
  }
  res.end();
};

/**
 * Sirve dist/ con fallback SPA: rutas como /chat caen en index.html.
 * El rechazo de ".." ocurre en la ruta cruda (arriba, en el dispatcher);
 * aquí el startsWith es la red de seguridad final.
 */
const serveStatic = async (
  pathname: string,
  method: string,
  res: ServerResponse
): Promise<void> => {
  const target = join(
    DIST,
    normalize(decodeURIComponent(pathname)).replace(/^[/\\]+/, "")
  );
  if (target !== DIST && !target.startsWith(DIST + sep)) {
    res.statusCode = 403;
    res.end("Prohibido");
    return;
  }

  let file: string | null = target;
  try {
    if ((await stat(target)).isDirectory()) file = join(target, "index.html");
  } catch {
    // SPA: las rutas de página (sin extensión) sirven index.html;
    // un asset inexistente responde 404, no HTML.
    const ext = extname(target);
    file = ext === "" || ext === ".html" ? join(DIST, "index.html") : null;
  }

  if (file === null) {
    res.statusCode = 404;
    res.end("No encontrado (ejecuta `pnpm build` para generar dist/)");
    return;
  }

  try {
    const data = await readFile(file);
    const type = extname(file);
    res.statusCode = 200;
    res.setHeader("Content-Type", MIME[type] ?? "application/octet-stream");
    res.setHeader(
      "Cache-Control",
      type === ".html" ? "no-store" : "public, max-age=3600"
    );
    res.end(method === "HEAD" ? undefined : data);
  } catch {
    res.statusCode = 404;
    res.end("No encontrado (ejecuta `pnpm build` para generar dist/)");
  }
};

/**
 * Detecta ".." en la ruta cruda, también percent-encoded (%2e%2e).
 * Se rechaza ANTES de que la capa URL lo normalice: el intento debe
 * responder 403 en vez de confundirse con una ruta SPA.
 */
const isTraversal = (rawPath: string): boolean => {
  let decoded = rawPath;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return true; // secuencia % inválida: se trata como sospechosa
  }
  return decoded.split(/[/\\]/).includes("..");
};

const server = createServer((req, res) => {
  void (async () => {
    try {
      const rawPath = (req.url ?? "/").split("?")[0] ?? "/";
      if (isTraversal(rawPath)) {
        res.statusCode = 403;
        res.end("Prohibido");
        return;
      }

      const url = new URL(req.url ?? "/", "http://localhost");

      if (req.method === "POST" && url.pathname === "/api/chat") {
        await handleApiChat(req, res);
        return;
      }
      if (req.method === "GET" || req.method === "HEAD") {
        await serveStatic(url.pathname, req.method, res);
        return;
      }
      res.statusCode = 405;
      res.setHeader("Allow", "GET, HEAD, POST");
      res.end();
    } catch (error) {
      console.error("[server]", error);
      if (!res.headersSent) res.statusCode = 500;
      res.end("Error interno");
    }
  })();
});

server.listen(PORT, () => {
  console.log(`Asistente Base escuchando en http://localhost:${PORT}`);
});

// Cierre limpio para `docker stop` (SIGTERM): termina las peticiones en curso.
process.on("SIGTERM", () => server.close(() => process.exit(0)));
