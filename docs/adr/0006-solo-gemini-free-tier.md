# ADR-0006: Solo Gemini free tier — sin otros proveedores LLM

- **Estado:** Reemplazado por [ADR-0007](0007-alibaba-reemplaza-a-gemini.md) (2026-12-27)
- **Fecha:** 2026-12-26
- **Relacionado con:** ADR-0003 (Gemini en servidor y endpoint único), R7 del PRD (control de costos)

## Contexto

La plantilla corre en modo demo ($0) y en modo real con `GEMINI_API_KEY`.
Con el proyecto cerrado surgió la pregunta de si cablear otros
proveedores —al menos OpenAI y Claude, junto a Gemini, los tres más
populares— para que quien la clona pueda usar la key que ya tenga.

Técnicamente es viable sin tocar el frontend: AI SDK v5 abstrae el
proveedor (`streamText` es idéntico para los tres) y el registro de
modelos (`infrastructure/ai-models.ts`) ya declara cadenas de modelo
para `openai`, `claude` y `gemini`. Pero cablearlos de punta a punta
tiene un costo que contradice las premisas sobre las que se construyó
el proyecto.

## Decisión

1. **La plantilla soporta únicamente Gemini** (free tier), con la key
   `GEMINI_API_KEY` server-side tal como fija ADR-0003. No se añaden
   SDKs, variables de entorno ni flujos para otros proveedores.
2. **El modo demo sigue siendo la puerta de entrada:** sin key, $0 y
   respuestas simuladas — quien clona no necesita billing de ningún
   tipo.
3. **La decisión queda documentada donde la verá quien la rompa:**
   README (sección *Configuración*), `.env.example` y este ADR. La
   instrucción explícita es *no* intentar conectar otro LLM añadiendo
   una variable: no existe `OPENAI_API_KEY` ni `ANTHROPIC_API_KEY`.
4. El registro de modelos (`ai-models.ts`) **sigue declarando los tres
   proveedores**: alimenta los mensajes de error y deja el terreno
   preparado, pero declararlo no implica soporte (ver Consecuencias).

## Razones

1. **Costo $0 garantizado (R7).** Gemini es el único de los tres con
   capa gratuita real. OpenAI y Claude cobran por token siempre:
   cablearlos convertiría el *"gratis, out of the box"* de la plantilla
   en *"gratis si configuras tu tarjeta"*.
2. **Cero fricción para quien clona.** El flujo objetivo es clonar →
   `docker compose up` → verlo funcionar. Exigir una cuenta de billing
   en OpenAI o Anthropic rompe ese flujo y aleja la plantilla de su
   propósito (demo de portafolio ejecutable por cualquiera).
3. **Coherencia con ADR-0003.** Toda la cadena —endpoint único, topes
   de R7, ventana de historial, mapeo de errores, fallback de
   modelos— está calibrada y verificada en vivo contra la API de
   Gemini. Replicar esa calibración por proveedor es trabajo real, no
   un `if`.
4. **Superficie de mantenimiento ×3.** Cada proveedor añade un paquete,
   manejo de cuotas y errores propios, cadenas de modelos que caducan
   (hoy `lastVerified` es un campo del registro) y tests. El alcance
   del portafolio no lo justifica: se demuestra arquitectura, no se
   construye un gateway multi-proveedor.
5. **El coste de oportunidad es nulo.** AI SDK v5 hace que añadir un
   proveedor después sea un cambio acotado y server-side (ver abajo):
   postergarlo no bloquea nada.

## Alternativas consideradas

- **Multi-provider por variable de entorno** (`LLM_PROVIDER=gemini|openai|claude`
  con auto-detección de keys): descartado — añade configuración que la
  audiencia objetivo no necesita y diluye la promesa de costo $0 en una
  matriz de opciones.
- **Selector de proveedor en la UI:** descartado — exige las tres keys
  en el servidor, lógica de sesión nueva y comunica exactamente lo
  contrario de *"no gastes dinero"*.
- **Proveedor declarado por perfil:** descartado — un perfil describe
  *qué* sabe el asistente, no *cómo* se cobra su infraestructura;
  mezclar ambas dimensiones complica la guía *Crear un nuevo asistente*
  sin aportar a la demo.

## Consecuencias

- **Positivas:** una sola key gratis cubre todo el modo real; ninguna
  variable de billing en ningún entorno; la suite y el smoke test
  cubren un solo camino; el README promete $0 sin reservas.
- **Negativas:** quien necesite OpenAI o Claude debe hacer fork y
  cablear el proveedor (pasos abajo). Eso está aceptado: es un caso de
  uso fuera del alcance de la plantilla, no un defecto.

### Punto de extensión (para forks)

Si algún día se necesita otro proveedor, el cambio está acotado al
servidor — frontend, streaming, rate limit y perfiles no se tocan:

1. `pnpm add @ai-sdk/openai` (o `@ai-sdk/anthropic`).
2. `src/ai-assistant/server/chat-handler.ts`: importar el SDK y
   sustituir `createGoogleGenerativeAI({ apiKey }).chat(modelId)` en
   `liveResponse` por el equivalente, leyendo la key correspondiente
   del entorno.
3. `getModelCandidates("openai" | "claude")` en el mismo archivo: el
   registro `infrastructure/ai-models.ts` ya trae las cadenas de
   modelo de los tres proveedores.
4. Documentar la nueva key en `.env.example` y en el README.
