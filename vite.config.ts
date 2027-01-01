import { defineConfig, type Plugin, loadEnv } from 'vite'
import react from '@vitejs/plugin-react-swc'
import tailwindcss from '@tailwindcss/vite'

/**
 * Ejecuta el handler real de POST /api/chat dentro de `pnpm dev`.
 *
 * Mismo módulo que usa api/chat.ts en producción (ADR-0003): el flujo
 * completo —streaming, modo demo, validaciones— funciona sin Vercel CLI
 * ni cuentas. ssrLoadModule además aplica HMR a los cambios del handler.
 */
function devApi(): Plugin {
  return {
    name: 'dev-api',
    configureServer(server) {
      // Vite no vuelca los archivos .env en process.env: loadEnv los lee
      // con la misma prioridad que en el cliente (las variables del shell
      // siguen ganando), así un .env funciona en `pnpm dev`.
      const env = loadEnv(server.config.mode, server.config.envDir, '')

      server.middlewares.use(async (req, res, next) => {
        if (req.method !== 'POST' || req.url !== '/api/chat') return next()

        try {
          const chunks: Buffer[] = []
          for await (const chunk of req) chunks.push(chunk as Buffer)

          const { handleChat } = (await server.ssrLoadModule(
            '/src/ai-assistant/server/chat-handler.ts'
          )) as typeof import('./src/ai-assistant/server/chat-handler.ts')

          const request = new Request('http://localhost/api/chat', {
            method: 'POST',
            headers: Object.entries(req.headers).map(
              ([name, value]) =>
                [name, Array.isArray(value) ? value.join(', ') : value ?? ''] as [
                  string,
                  string,
                ]
            ),
            body: Buffer.concat(chunks),
          })

          const response = await handleChat(request, {
            ALIBABA_API_KEY: env.ALIBABA_API_KEY,
            ALIBABA_BASE_URL: env.ALIBABA_BASE_URL,
            FIRST_TOKEN_TIMEOUT_MS: env.FIRST_TOKEN_TIMEOUT_MS,
            MAX_OUTPUT_TOKENS: env.MAX_OUTPUT_TOKENS,
            HISTORY_WINDOW: env.HISTORY_WINDOW,
            RATE_LIMIT_PER_DAY: env.RATE_LIMIT_PER_DAY,
            UPSTASH_REDIS_REST_URL: env.UPSTASH_REDIS_REST_URL,
            UPSTASH_REDIS_REST_TOKEN: env.UPSTASH_REDIS_REST_TOKEN,
            AI_MODELS: env.AI_MODELS,
            AI_DISCOVERY: env.AI_DISCOVERY,
          })
          res.statusCode = response.status
          response.headers.forEach((value, key) => res.setHeader(key, value))

          if (!response.body) {
            res.end()
            return
          }

          const reader = response.body.getReader()
          for (;;) {
            const { done, value } = await reader.read()
            if (done) break
            res.write(Buffer.from(value))
          }
          res.end()
        } catch (error) {
          next(error)
        }
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    devApi(),
  ],
  server: {
    // Vite por defecto bindea `localhost` y Node resuelve eso a ::1
    // primero: el servidor queda escuchando SOLO en IPv6. El reenvío de
    // puertos de VS Code (devcontainers) conecta por IPv4 (127.0.0.1):
    // connection refused → el reenvío acepta la conexión del navegador
    // pero nunca llega a ningún sitio → cuelgue infinito. Fijar IPv4
    // hace que funcione en devcontainers y, de regalo, evita exponer el
    // dev server a la red local.
    host: '127.0.0.1',
  },
})
