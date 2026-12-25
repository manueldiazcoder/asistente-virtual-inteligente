# ADR-0003: Gemini en servidor, fin del BYOK y endpoint único `POST /api/chat`

- **Estado:** Aceptado
- **Fecha:** 2026-12-24
- **Relacionado con:** Fase 2 del PRD (R2, R4, R7)

## Contexto

La v0 era BYOK (*Bring Your Own Key*): cada usuario pegaba su API key
en el navegador. El PRD pide eliminarlo (R4), usar **Gemini free tier
con la key solo en el servidor** (R2) y controlar costos (R7: ~300
tokens de salida, historial de últimos 10 mensajes). Además, Next.js
queda para el portafolio futuro: el backend de la v1 debe ser portable.

## Decisión

1. **Endpoint único `POST /api/chat`** en una Vercel Serverless
   Function (`api/chat.ts`). Contrato: `{ profileId, messages }` →
   streaming de texto; errores en JSON (`429 { error, retryAfter }`
   cuando aplica).
2. **La key nunca sale del servidor:** `GEMINI_API_KEY` como variable de
   entorno. El cliente solo envía `profileId` + mensajes.
3. **Modo demo server-side:** sin key, el endpoint hace streaming de las
   `demoReplies` del perfil activo — el repositorio clona y corre con
   cero secretos y $0 de costo.
4. **Límites de R7 donde no se pueden bypasear** (en el servidor):
   `maxOutputTokens: 300` y ventana de los últimos 10 mensajes antes de
   llamar al modelo.
5. **Mismo handler en todos los entornos:** el plugin de Vite de
   `pnpm dev` ejecuta `handleChat(...)` en memoria; `vercel dev` y el
   despliegue usan `api/chat.ts`, que delega en ese mismo handler. No
   hay lógica de IA duplicada.
6. **Runtime Node, no Edge:** con Fluid compute, el streaming con
   `ReadableStream` funciona en Node sin configuración extra. Duración
   máxima por defecto en plan Hobby: 300 s — suficiente con creces para
   una respuesta de 300 tokens (cierra la pregunta abierta #5 del PRD:
   no hace falta tocar `maxDuration`).

## Alternativas consideradas

- **Mantener BYOK:** rechazado — va en contra de R4 y volvería
  decorativos los topes de costo (se manipulan desde la consola del
  navegador).
- **Next.js desde la v1:** rechazado por el PRD: madurar la plantilla
  como SPA aísla el riesgo; el contrato `POST /api/chat` se porta casi
  1:1 a `app/api/chat/route.ts` cuando llegue el portafolio.
- **Exigir `vercel dev` para desarrollo local:** rechazado — exigiría
  Vercel CLI y una cuenta a quien clone el repositorio; el plugin de
  Vite mantiene el inner loop en `pnpm dev`.
- **Edge runtime:** sin ventajas para este caso y suma restricciones
  de runtime y de librerías.

## Consecuencias

- ✔ Ningún secreto en el bundle del cliente; la demo es "clone & run".
- ✔ Los topes de costo son reales: peor caso con la cuota gratis
  agotada = demo muda hasta el siguiente día, $0 gastado.
- ✔ El contrato es portable al Next.js del portafolio.
- ✘ El modo completo en local ideal sería `vercel dev` (se documenta en
  el README de la Fase 4); con `pnpm dev` ya funciona vía el plugin.
- ✘ El smoke test pasa a exigir `GEMINI_API_KEY`. OpenAI y Claude
  quedan en el registro de modelos (`ai-models.ts`) pero sin conectar en
  la v1: la extensión multi-proveedor server-side es trabajo futuro.

## Nota de implementación (2026-12-25): errores del AI SDK v5

El diseño "leer el primer trozo antes de devolver la Response" asumía
que los errores llegarían **lanzados** (comportamiento del SDK v4). En
la v5 verificada en vivo (key inválida contra la API real) el SDK hace
otra cosa: **entrega el error por el callback `onError` y cierra el
stream** (`read()` → `{ done: true }`), sin rechazar nunca.

Consecuencia: sin capturar `onError`, cualquier fallo de la API (cuota,
clave, red) se interpretaba como "respuesta vacía" y salía **`200` con
cuerpo vacío** en vez de `429`/`502` — el AC de R3 habría fallado en
producción pese a estar en verde el test unitario (el mock del test sí
rechazaba el stream, algo que el SDK real ya no hace).

Corrección aplicada en `handleChat`:

- `streamText` recibe `onError` y guarda el error de cada intento.
- Si el stream se cierra sin tokens: hay error capturado → se mapea con
  `errorResponse` (cuota → `429`, resto → `502`); si no lo hay, es un
  vacío legítimo → `200`.
- El error por `onError` también alimenta el **fallback de modelos**:
  antes, un modelo retirado cerraba el stream y se respondía `200` vacío
  sin llegar a probar las reservas.
- `errorResponse` mira además `statusCode === 429` además de los
  patrones de texto.

Dos tests nuevos bloquean el regreso (stream cerrado con error → `429`;
modelo inexistente → reserva), y la corrección se verificó end-to-end
con `pnpm dev` + `.env` (key inválida → `502` con mensaje accionable).
