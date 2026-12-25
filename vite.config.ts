import { defineConfig, type Plugin } from 'vite'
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
      server.middlewares.use(async (req, res, next) => {
        if (req.method !== 'POST' || req.url !== '/api/chat') return next()

        try {
          const chunks: Buffer[] = []
          for await (const chunk of req) chunks.push(chunk as Buffer)

          const { handleChat } = (await server.ssrLoadModule(
            '/src/ai-assistant/server/chat-handler.ts'
          )) as typeof import('./src/ai-assistant/server/chat-handler')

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
            GEMINI_API_KEY: process.env.GEMINI_API_KEY,
            MAX_OUTPUT_TOKENS: process.env.MAX_OUTPUT_TOKENS,
            HISTORY_WINDOW: process.env.HISTORY_WINDOW,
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
})
