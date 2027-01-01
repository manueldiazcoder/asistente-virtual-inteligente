# ADR-0007: Alibaba (Model Studio) como único proveedor LLM — reemplaza al ADR-0006

- **Estado:** Aceptado
- **Fecha:** 2026-12-27
- **Reemplaza a:** [ADR-0006](0006-solo-gemini-free-tier.md) (*Solo Gemini free tier*)
- **Relacionado con:** ADR-0003 (LLM en servidor y endpoint único), R7 del PRD (control de costos)

## Contexto

ADR-0006 fijó *"solo Gemini free tier"* con una premisa: Gemini era el
único de los proveedores populares con capa gratuita real. El
2026-12-27, probando el modo real en vivo, la premisa dejó de sostenerse
por dos razones:

1. **Gemini estaba degradado.** `gemini-flash-latest` se colgaba sin
   responder (5/5 intentos sin primer byte) y el endpoint devolvía
   `503` *"high demand"* de forma intermitente. La cadena de reservas
   fallaba limpio y accionable (gracias a las lecciones del mismo día),
   pero no había un modelo confiable para el modo real.
2. **Existía una alternativa gratis verificable.** El proyecto tiene
   una key de Alibaba Cloud Model Studio (región **Singapur**, la única
   con cuota gratis) cuyo endpoint es **compatible con OpenAI**. Probada
   en vivo: `deepseek-v4-flash-0731` y `qwen3.5-flash` respondieron
   `200` con streaming, y `enable_thinking: false` confirmó que el tope
   de 300 tokens de R7 llega entero a la respuesta.

Se planteó además un requisito nuevo del propietario del proyecto:
**poder alternar entre una lista de modelos preferidos** (alias
*latest* + snapshots fechados) para no romperse cuando Alibaba rotice
su catálogo — exactamente el patrón que el registro de modelos ya
implementa, pero ahora cableado a un catálogo que cambia a menudo.

## Decisión

1. **La plantilla soporta únicamente Alibaba (Model Studio)**, con la
   key `ALIBABA_API_KEY` server-side (misma regla de ADR-0003: nunca en
   el navegador). El ADR-0006 queda *Reemplazado por* este.
2. **Un solo proveedor, igual que antes**: no se añaden flujos para
   Gemini ni para ningún otro; la superficie sigue siendo una key, un
   camino y un smoke test.
3. **La cadena de modelos se declara en un solo archivo**
   (`infrastructure/ai-models.ts`): preferido `deepseek-v4-flash-0731`
   y reserva `qwen3.5-flash`, ambos verificados en vivo el 2026-12-27.
4. **El catálogo se rota sin tocar código.** Si Alibaba retira el
   preferido, la API responde *"Model not exist."* → patrón detectado →
   reserva. El otro caso, modelos que **se cuelgan sin responder** (la
   lección de `gemini-flash-latest`), nunca genera ese error: por eso
   se añade un **tope al primer token** (`FIRST_TOKEN_TIMEOUT_MS`, 20 s
   por defecto) que aborta y pasa a la siguiente reserva.
5. **Endpoint compatible con OpenAI** con `createOpenAICompatible`
   (`@ai-sdk/openai-compatible`) y `enable_thinking: false`: con el
   tope de 300 tokens de R7, el razonamiento del modelo se comería la
   respuesta (verificado en vivo: sin él, `reasoning_tokens` desaparece
   y la respuesta entra completa).
6. **$0 se mantiene.** Cuota gratis de Model Studio (≈1M de tokens por
   modelo, válidos 90 días desde la activación) y recomendación de
   activar el interruptor **Free Quota Only** en la consola: al agotarse
   la cuota se recibe `403` en lugar de un cargo real.
7. **El modo demo sigue siendo la puerta de entrada:** sin key, $0 y
   respuestas simuladas — quien clona no necesita billing de ningún
   tipo.

## Razones

1. **Verificación en vivo por encima de la teoría.** La decisión no se
   tomó leyendo documentación: se tomaron dos APIs, se midió cuál
   respondía (Alibaba `200` + streaming; Google `503` intermitente y
   cuelgues) y se eligió la que funcionaba el día de la prueba.
2. **Costo $0 intacto (R7).** La free tier de Alibaba cubre el
   consumo de la plantilla sin tarjeta, y el interruptor *Free Quota
   Only* convierte el *"gratis"* en *"gratis con corte automático"*:
   imposible facturar sin querer.
3. **Endpoint compatible con OpenAI = contrato estándar.** Alibaba
   habla el mismo protocolo que la mayoría de los proveedores
   (OpenAI-compatible), así que el SDK elegido es genérico: cambiar de
   proveedor compatible después es cambiar `baseURL` y la key.
4. **Misma filosofía de superficie mínima.** Se mantiene lo que hizo
   fuerte al ADR-0006: una sola key, un solo camino, un solo smoke
   test. Lo que cambia es el proveedor, no el tamaño del alcance.
5. **La cadena + el tope al primer token responden al riesgo real.**
   El requisito de *"lista de preferidos o latest para no romperse"*
   ya vivía en `getModelCandidates`; con un catálogo que rota (DeepSeek,
   Qwen, Kimi, GLM…), el registro pasa de ser documentación a ser la
   pieza que mantiene la demo viva entre rotaciones.

## Alternativas consideradas

- **Convivencia Alibaba + Gemini (`LLM_PROVIDER=alibaba|gemini` con
  auto-detección de keys):** descartado — es el multi-provider que el
  ADR-0006 ya descartó: doble mantenimiento, doble matriz de errores y
  una promesa de costo que se diluye en opciones.
- **Alibaba principal, Gemini de respaldo:** descartado — exige las dos
  keys en el servidor y lógica de respaldo entre proveedores (el
  registro de modelos encadena modelos *dentro* de un proveedor, no
  proveedores entre sí). Además el proveedor de respaldo era justo el
  que estaba degradado el día de la prueba.
- **Seguir solo con Gemini:** descartado — el estado real el
  2026-12-27 era `503` intermitente y cuelgues sin primer token; no es
  una base sobre la que prometer un modo real en una entrevista.
- **Pagar un tier de pago (Gemini o Alibaba):** descartado — rompe la
  premisa *"$0, out of the box"* del proyecto.

## Consecuencias

- **Positivas:** una sola key gratis cubre todo el modo real; el
  interruptor *Free Quota Only* elimina el riesgo de cargo; la cadena
  de reservas + tope al primer token sobreviven a rotaciones de
  catálogo y a cuelgues; la suite sigue cubriendo un solo camino; el
  README promete $0 sin reservas.
- **Negativas:**
  - La cuota gratis caduca a los **90 días** desde la activación: hay
    que reactivarla en la consola (hasta entonces el modo real puede
    devolver `403`/`429` con mensaje accionable).
  - Las keys son **por región**: una key de otra región contra el
    endpoint de Singapur da `401` — sale de inmediato, sin gastar la
    cadena de reservas.
  - Quien prefiera Gemini u otro proveedor debe hacer *fork* y seguir
    el punto de extensión (abajo).

### Punto de extensión (para forks)

El cambio sigue acotado al servidor — frontend, streaming, rate limit
y perfiles no se tocan (ADR-0003 y ADR-0006):

1. `pnpm add @ai-sdk/google` (o el paquete del proveedor elegido).
2. `src/ai-assistant/server/chat-handler.ts`: importar el SDK y
   sustituir `createOpenAICompatible(...)` en `liveResponse` por el
   equivalente, leyendo la key correspondiente del entorno.
3. `getModelCandidates("gemini")` en el mismo archivo: el registro
   `infrastructure/ai-models.ts` ya trae las cadenas de modelo de los
   cuatro proveedores.
4. Documentar la nueva key en `.env.example` y en el README.

## Evidencia de verificación (2026-12-27, en vivo)

| Prueba | Resultado |
|---|---|
| `GET /models` con la key del proyecto (Singapur) | `200` — catálogo listado |
| `POST /chat/completions` `deepseek-v4-flash-0731` | `200` + streaming SSE |
| `POST /chat/completions` `qwen3.5-flash` | `200` + streaming SSE |
| `enable_thinking: false` (deepseek y qwen) | sin `reasoning_tokens`, respuesta completa |
| Cadena con primario inexistente | `200` respondido por la reserva |
| Key de región equivocada | `401` inmediato (sin gastar reservas) |
| `pnpm test:smoke` | en verde |

---

> **Enmendado por [ADR-0008](0008-cadena-configurable-con-catalogo.md)**
> (2027-01-01): la cadena fija `primary` + `fallbacks` descrita aquí pasó a
> resolverse en tres niveles (variable de entorno `AI_MODELS` → catálogo
> `ai-models.config.ts` con expiración → registro en código). El proveedor,
> endpoint y configuración de este ADR siguen vigentes.
