# Asistente Base 🤖

[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-20232A?logo=react&logoColor=61DAFB)](https://reactjs.org/)
[![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white)](https://vite.dev/)
[![Vitest](https://img.shields.io/badge/Vitest-729B1B?logo=vitest&logoColor=white)](https://vitest.dev/)
[![CI](https://github.com/manueldiazcoder/asistente-virtual-inteligente/actions/workflows/ci.yml/badge.svg)](https://github.com/manueldiazcoder/asistente-virtual-inteligente/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/License-Custom-red.svg)](LICENSE)

**Plantilla de asistente virtual con IA, lista para personalizar.** Incluye un perfil de ejemplo real —**Calima Darién**, un asistente turístico para visitantes del Lago Calima (Valle del Cauca, Colombia)— que demuestra lo que la plantilla puede hacer: streaming token a token, límite de consultas por IP, modo demo sin costo y despliegue con un solo comando.

**Demo ya desplegada: [iacalima.vercel.app](https://iacalima.vercel.app)**

![Asistente respondiendo una consulta en streaming](docs/screenshots/chat-response.png)

*El perfil de ejemplo respondiendo en streaming: el system prompt del perfil aporta todo el conocimiento del tema; el código no cambia.*

> **Lo esencial en 30 segundos:** `docker compose up --build` → [http://localhost:8080](http://localhost:8080). Sin instalar Node, sin cuentas, sin API key (modo demo). ¿Prefieres desarrollo local? `pnpm install && pnpm dev`.## 📑 Índice

- [Qué es](#-qué-es)
- [Características](#-características)
- [Puesta en marcha](#-puesta-en-marcha)
- [Crear un nuevo asistente](#-crear-un-nuevo-asistente)
- [Cómo funciona](#-cómo-funciona)
- [Arquitectura](#-arquitectura)
- [Configuración](#-configuración)
- [Límite de consultas](#-límite-de-consultas)
- [Tests](#-tests)
- [Despliegue](#-despliegue)
- [Estado, limitaciones y roadmap](#-estado-limitaciones-y-roadmap)
- [Tecnologías](#-tecnologías)

## 📌 Qué es

Este repositorio tiene **dos lecturas**:

1. **Una plantilla** (`Asistente Base`): arquitectura hexagonal, sistema de perfiles, endpoint único de chat con streaming, límite de consultas por IP y modo demo. Todo desacoplado del tema concreto: el código no menciona ningún asistente en particular.
2. **Un ejemplo** (`Calima Darién`): un perfil completo dentro de `src/ai-assistant/profiles/` con el conocimiento de un destino turístico real —vientos, deportes náuticos, alojamiento con rangos de precio, gastronomía y cultura— para mostrar la plantilla funcionando de punta a punta.

**Qué no es:** no es un SaaS con usuarios ni base de datos (no guarda conversaciones), no es multi-proveedor (habla con Alibaba Model Studio desde el servidor) y no necesita cuenta ni tarjeta para probarlo (modo demo).

## ✨ Características

- 🧪 **Modo demo sin API key** — funciona *out of the box*: respuestas simuladas con streaming falso, costo $0.
- 🐳 **`docker compose up`** — un comando levanta la app completa sin instalar nada (ADR-0004).
- 🧑‍🤝‍🧑 **Sistema de perfiles** — cada asistente es un archivo de configuración (texto + system prompt); cambiar de asistente no toca la lógica (ADR-0002).
- 🔀 **Selector en runtime** — cambia entre los perfiles registrados desde la propia UI (esquina superior derecha); la conversación se reinicia con el saludo del nuevo asistente y el siguiente mensaje viaja con su system prompt.
- ⚡ **Streaming token a token** — la respuesta se pinta en tiempo real vía el endpoint único `POST /api/chat`.
- 🤖 **IA server-side** — la API key del proveedor vive en el servidor, nunca en el navegador (ADR-0003).
- 🛡️ **Cadena de reservas de modelos configurable** — el modelo activo se cambia con una línea (`AI_MODELS` en `.env` o en Vercel) y las alternativas con su estado se documentan en un solo archivo de catálogo; si Alibaba retira un modelo, se intenta el siguiente (y si uno se cuelga, el tope al primer token lo salta); el error dice exactamente qué variable cambiar.
- 🚦 **Límite de 30 consultas/día por IP** — ventana diaria, configurable por env var, con Upstash Redis opcional en producción (ADR-0005).
- 💰 **Topes de costo por consulta** — longitud de respuesta e historial configurables (R7).
- 🧱 **Arquitectura hexagonal** — `domain` / `application` / `infrastructure` / `presentation` + `server/`, con dependencias apuntando hacia adentro.
- 📱 **Responsive** — sidebar contextual en escritorio, chat a pantalla completa en móvil.

## 📸 Capturas

| | |
|:---:|:---:|
| ![Landing con el perfil de Calima](docs/screenshots/home.png) | ![Chat con mensaje de bienvenida](docs/screenshots/chat-welcome-modal.png) |
| **Landing** | **Chat con bienvenida** |

*Las capturas muestran el perfil de ejemplo `calima`; la plantilla se ve idéntica con el perfil que tú configures.*

## 🚀 Puesta en marcha

### Opción A — Docker (recomendada: sin instalar nada)

Requisito único: [Docker](https://docs.docker.com/get-docker/) con el plugin Compose.

```bash
git clone <tu-repo> asistente-virtual-inteligente
cd asistente-virtual-inteligente
docker compose up --build
```

Abre [http://localhost:8080](http://localhost:8080). Sin `.env` corre en **modo demo**; para respuestas reales copia `.env.example` a `.env` y pon `ALIBABA_API_KEY` (ver [Configuración](#-configuración)).

### Opción B — Desarrollo local

Requisitos: **Node.js 22.18+** (el mini-servidor usa TypeScript nativo de Node) y **pnpm** (`corepack enable pnpm`).

```bash
pnpm install
pnpm dev          # http://localhost:5173
```

### Opción C — Codespaces / Dev Containers

El repo incluye un [`.devcontainer`](.devcontainer/devcontainer.json) (Node 22 + pnpm + extensiones) con `postCreateCommand` automático: ábrelo en Codespaces o VS Code Dev Containers y ejecuta `pnpm dev`.

### Comandos útiles

| Comando | Qué hace |
|---|---|
| `docker compose up --build` | App completa en `http://localhost:8080` |
| `pnpm dev` | Servidor de desarrollo (Vite, con `/api/chat` en proceso) |
| `pnpm build` | Build de producción (`tsc -b && vite build`) |
| `pnpm start` | Sirve el build con el mini-servidor (`node server.ts`, puerto 8080) |
| `pnpm lint` | ESLint sobre todo el repo |
| `pnpm test` | Suite de unidad (sin red ni API key) |
| `pnpm test:watch` | Tests en modo watch |
| `pnpm test:smoke` | Una pregunta real a Alibaba (requiere `ALIBABA_API_KEY`) |
| `pnpm models:discover` | Auditoría de modelos: estado de la cadena y sugerencia de reservas (ADR-0010). Correrla cada ~90 días |

## 🧑‍🎨 Crear un nuevo asistente

Todo el conocimiento de un asistente vive en **un solo archivo de perfil**. Pasos:

**1. Copia la plantilla del perfil genérico:**

```bash
cp src/ai-assistant/profiles/generic.ts src/ai-assistant/profiles/mi-asistente.ts
```

**2. Edita `mi-asistente.ts`:** cambia `id`, los textos visibles (`name`, `tagline`, `welcomeMessage`, …) y, sobre todo, **`systemPrompt`** — ahí va el conocimiento del tema: datos, reglas de tono, límites de lo que debe responder. Las `demoReplies` son las respuestas del modo demo (sin API key).

**3. Regístralo** en `src/ai-assistant/profiles/registry.ts` (el registro del servidor) — importa el perfil y añádelo al objeto `registry`:

```ts
import { miAsistente } from "./mi-asistente.ts";

export const registry = {
  calima,
  generic,
  miAsistente,   // ← disponible para el servidor y el cliente
} as const;
```

**4. Selecciona el perfil visible** con `VITE_ACTIVE_PROFILE` en tu `.env` (es el perfil con el que arranca la app):

```bash
VITE_ACTIVE_PROFILE=mi-asistente
```

> Una vez dentro, el **selector de la esquina superior derecha** cambia de perfil en runtime — ideal para comparar en vivo. La variable solo fija el punto de partida.

**5. Verifica:**

```bash
pnpm test && pnpm lint && pnpm dev
```

El registro es el **único** punto de declaración (ADR-0002): el servidor (`/api/chat`) y el cliente leen de ahí, así que no hay más cables que tendir. Un grep por el nombre de tu asistente fuera de `profiles/` debe dar 0 resultados — esa es la prueba de que la plantilla sigue desacoplada.

> 💡 **Consejo:** escribe el `systemPrompt` como un *briefing* a una persona: quién es, qué sabe, cómo debe responder (extensión, tono, idioma) y qué **no** debe inventar. En el perfil de ejemplo verás un sistema de secciones completo.

## ⚙️ Cómo funciona

### El viaje de un mensaje

```text
 ┌────────────┐
 │  Usuario   │  escribe en el chat
 └─────┬──────┘
       ▼
 useChatService (application)      crea el Message y la burbuja vacía
       │
       ▼
 POST /api/chat  {profileId, messages}          ← único endpoint (ADR-0003)
       │
       ▼
 rate-limit.ts                     1) consume el cupo diario de la IP;
       │                           sin cupo → 429 con retryAfter
       ▼
 getProfile(profileId)             2) carga el system prompt del perfil
       │
       ▼
 streamText (AI SDK v5 → Alibaba)   3) prompt + últimos N mensajes del
       │   ── token ── token ──▶     historial (ventana configurable)
       ▼
 flujo HTTP en streaming           el cliente pinta en vivo
```

### Tres entradas, un solo handler

`handleChat(request, env)` es el corazón, y corre en tres sitios sin cambiar:

| Entrada | Comando | Puerto |
|---|---|---|
| Vite (desarrollo) | `pnpm dev` | 5173 |
| Vercel (producción) | `api/chat.ts` | — |
| Mini-servidor del contenedor | `pnpm start` / `docker compose up` | 8080 |

Cada entrada declara qué variables de entorno reenvía (inyección de dependencias): la lógica nunca lee `process.env` directamente.

### Base de conocimiento: el system prompt

No hay base de datos vectorial: a esta escala, el dominio se inyecta directo en el prompt del perfil (`systemPrompt`). Es la pieza que convierte la plantilla en un asistente de cualquier tema.

### Modelos con cadena de reservas

Los IDs de modelo se declaran **una sola vez** en `src/ai-assistant/infrastructure/ai-models.ts`, y la cadena activa se resuelve en tres niveles (ADR-0008): primero la variable de entorno `AI_MODELS` (una línea en `.env` o en el dashboard de Vercel), después el catálogo de alternativas `src/ai-assistant/infrastructure/ai-models.config.ts` (con las marcadas `retired` fuera de la cadena, y `expires` solo cuando la fecha se leyó en la consola) y, si faltan ambos, el registro en código. Al enviar un mensaje se intenta el modelo preferido (`qwen4-35b-a3b`); si la API responde que ya no existe (o si el modelo se cuelga sin mandar el primer token en el plazo de `FIRST_TOKEN_TIMEOUT_MS`), se baja a la siguiente reserva (`qwen3.8-flash`). Si **toda** la cadena se agota, el **auto-descubrimiento** (ADR-0009) consulta `GET /models` con la misma key, filtra candidatos de texto y sondea hasta 3 hasta encontrar uno con cuota viva — que se usa en esa misma petición (cabecera `X-Assistant-Discovered: true`); se apaga con `AI_DISCOVERY=off`. Otros fallos (clave inválida, red) no se confunden con errores de modelo: se propagan con un mensaje accionable (`502` con la variable de entorno a editar) o con `429` cuando toda la cadena se quedó sin cuota (la cuota es por modelo, así que un modelo sin cuota primero baja a la reserva). Así la demo sobrevive a las rotaciones de catálogo de Alibaba sin tocar código ni intervención humana.

**Mantenimiento preventivo** — en vez de esperar a que el rescate dispare, `pnpm models:discover` (ADR-0010) audita a mano la cadena y los mejores candidatos con el mismo mecanismo del nivel 4: muestra qué modelos están vivos, sin cuota o fuera de catálogo, alerta si la cadena `AI_MODELS` tiene algo roto (exit code 1, usable como alarma en cron) y sugiere la cadena nueva para `.env`. Modos: `--all` (todos los de texto) y `--dry` (solo listar el catálogo, sin sondas).

**¿Cuándo expira un modelo?** No se calcula, y por eso no lo inventamos: la API no da fecha de expiración (`/models` solo expone `id`, `created`, `object`, `owned_by`) y la duración de la cuota free **varía por modelo** — hay modelos de ~90 días y otros de solo unos días —, así que cualquier fórmula daría fechas falsas con confianza. La fecha exacta solo está en la consola de Model Studio → Free quota. Por eso el esquema es **dos capas**: el **rescate en runtime** (nivel 4) cubre el día a día sin intervención, y el **mantenimiento manual** (`pnpm models:discover`) se corre **cada ~90 días** — o cuando quieras ver el estado real — para rearmar la cadena antes de que se agote. El veredicto del probe (viva / sin cuota) manda sobre cualquier fecha: responde200 = hay cuota, sin importar cuándo vence.

## 🏗️ Arquitectura

```text
src/ai-assistant/
├── domain/           # Modelos y tipos puros — Message, AssistantProfile,
│                     # IAIService. Sin dependencias de nada externo.
├── application/      # Casos de uso — useChatService: estado del chat y
│                     # orquestación del streaming.
├── infrastructure/   # Adaptadores — ProxyAIService (LLM vía /api/chat),
│                     # registro de modelos, datos del demo.
├── presentation/     # UI React — páginas (Home, AssistantChat) y componentes.
├── profiles/         # Perfiles: generic.ts (plantilla), calima.ts (ejemplo),
│                     # registry.ts (registro del servidor) e index.ts
│                     # (fachada del cliente, única que lee import.meta.env).
└── server/           # Núcleo server-side — chat-handler.ts (handleChat),
                      # rate-limit.ts (cupos por IP) y sus tests.

api/chat.ts           # Entrada Vercel Serverless Functions.
server.ts             # Entrada mini-servidor del contenedor (Node puro).
```

**Regla de dependencias:** las dependencias apuntan hacia adentro. `domain` no importa de nadie; el servidor no conoce React; el cliente solo importa `profiles/index.ts`, nunca `registry.ts` ni nada de `server/`. Un asistente nuevo es un archivo de perfil; un proveedor nuevo se implementa tras el contrato `IAIService`.

**Por qué importa:** cambiar de tema no toca la lógica; cambiar de infraestructura (Vercel → contenedor) no toca el dominio; el modo demo y el real son intercambiables detrás de la misma interfaz.

## ⚙️ Configuración

Todas las variables son **opcionales**: sin nada configurado, la app corre en modo demo con cupo de 30/día. Copia `.env.example` a `.env` para empezar.

| Variable | Default | Qué hace |
|---|---|---|
| `ALIBABA_API_KEY` | *(vacío)* | Key de [Alibaba Cloud Model Studio](https://bailian.console.alibabacloud.com/) (región Singapur, con cuota gratis). Sin ella: modo demo. |
| `ALIBABA_BASE_URL` | `https://dashscope-intl.aliyuncs.com/compatible-mode/v1` | Endpoint compatible con OpenAI. El default es Singapur (única región con free tier); cámbialo si tu key es de otra región (Beijing, Virginia…). |
| `FIRST_TOKEN_TIMEOUT_MS` | `20000` | ms de gracia para el primer token antes de pasar al modelo de reserva. Protege contra modelos que se cuelgan sin responder. |
| `VITE_ACTIVE_PROFILE` | `calima` | Perfil visible en la UI (solo afecta al cliente). |
| `RATE_LIMIT_PER_DAY` | `30` | Consultas permitidas por IP al día. `0` desactiva el límite. |
| `UPSTASH_REDIS_REST_URL` / `_TOKEN` | *(vacío)* | Upstash Redis REST para que el cupo sobreviva entre instancias serverless. Sin ellas: contador en memoria. |
| `MAX_OUTPUT_TOKENS` | `300` | Tope de tokens de salida por consulta (control de costo, R7). |
| `HISTORY_WINDOW` | `10` | Últimos mensajes del historial que se envían al modelo (R7). |
| `AI_MODELS` | *(vacío)* | Cadena de modelos de Alibaba en orden de intento (p. ej. `qwen4-35b-a3b,qwen3.8-flash,qwen4-max`). Sin ella manda el catálogo `ai-models.config.ts`. Un solo sitio para cambiar el modelo activo (ADR-0008). |
| `AI_DISCOVERY` | `on` | Auto-descubrimiento (ADR-0009): si toda la cadena se agota, consulta `GET /models` con la misma key y sondea candidatos hasta encontrar uno con cuota viva. `off` lo apaga. |
| `PORT` | `8080` | Puerto del mini-servidor (`server.ts`). |

### ¿Por qué solo Alibaba (y no OpenAI, Claude o Gemini)?

Es una **decisión deliberada, no una omisión** ([ADR-0007](docs/adr/0007-alibaba-reemplaza-a-gemini.md), que reemplaza al ADR-0006):

- **Costo $0 real** — Model Studio ofrece cuota gratis (≈1M de tokens por modelo; la duración varía según el modelo y se lee en la consola) y su interruptor **Free Quota Only** corta el acceso al agotarse en vez de facturar. OpenAI y Claude siempre cobran por token: conectarlos rompería la promesa *"gratis, out of the box"* de esta plantilla.
- **Verificado en vivo, no en teoría** — el 2026-12-27 la key de Alibaba respondió `200` + streaming con los dos modelos de la cadena, mientras Google devolvía `503` intermitente y un modelo que se colgaba. La decisión se tomó midiendo.
- **Catálogo que rota, sin romperse** — si Alibaba retira un modelo, la cadena de reservas baja al siguiente automáticamente (y un modelo colgado salta por el tope al primer token): la demo no depende de que un ID siga vigente. Los modelos documentan su estado en el catálogo (`retired`, y `expires` solo cuando la fecha se leyó en la consola), así que las rotaciones se anticipan en vez de apagan incendios (ADR-0008, ADR-0010).
- **Cero fricción** — quien clona no necesita tarjeta ni billing: una key gratis de Model Studio basta, o ni siquiera eso (el modo demo corre sin key).
- **Mantenimiento acotado** — cada proveedor duplica claves, cuotas, cadenas de modelos que caducan y tests; el objetivo del proyecto es demostrar arquitectura, no ser un gateway multi-proveedor.

Por lo tanto **no existen `GEMINI_API_KEY`, `OPENAI_API_KEY` ni `ANTHROPIC_API_KEY`**: añadir una variable de ese nombre no conecta nada. Si de verdad necesitas otro proveedor, haz *fork* y sigue el **punto de extensión** del ADR-0007 — el cambio queda acotado a `chat-handler.ts` + un paquete, porque el frontend y el streaming no dependen del proveedor (AI SDK v5).

## 🚦 Límite de consultas

Implementa ADR-0005 (ver `docs/adr/0005-rate-limit-por-ip.md`):

- **Ventana diaria fija en UTC**: la clave incluye la fecha y expira a medianoche.
- El cupo se consume **antes** de tocar el cuerpo de la petición ni al proveedor: sin cupo, ni siquiera se llama al modelo.
- `429` con `{error, retryAfter}` y cabeceras `Retry-After` / `X-RateLimit-*`; el chat traduce la espera a un mensaje amable (*"Inténtalo en ~5 h"*).
- **Fail-open**: si Upstash no responde, la consulta pasa igual y se avisa por log — la disponibilidad manda sobre el conteo.

## 🧪 Tests

```bash
pnpm test          # 54 tests de unidad, sin red ni API key
pnpm test:smoke    # una pregunta real a Alibaba (requiere ALIBABA_API_KEY)
```

La suite cubre lo que puede romperse y conviene atrapar antes:

- **Rate limit** (`rate-limit.test.ts`): ventana UTC, TTL, IPs independientes, almacén de memoria, pipeline de Upstash y política fail-open.
- **Handler** (`chat-handler.test.ts`): validación, ventana de historial, tope de salida, tope al primer token (modelos colgados), cupo por IP **antes** del proveedor, mapeo de errores del SDK v5 a `429`/`502` y modo demo.
- **Registro de modelos** (`ai-models.test.ts`): cadena de reservas, resolución en tres niveles (entorno → catálogo → registro) y mensajes accionables.
- **Adaptador y hook** (`ai-service-adapter.test.ts`, `useChatService.test.tsx`): fábrica, streaming del demo, errores legibles en el chat y reinicio de la conversación al cambiar de perfil.
- **Perfiles** (`profiles/__tests__/index.test.ts`, `ProfileSwitcher.test.tsx`): store del perfil activo (cambio, suscripción, validación) y el selector en la UI.
- **Smoke** (`chat.smoke.test.ts`): una pregunta real a Alibaba. Sin key se omite, no falla.

## 🚀 Despliegue

### Vercel (producción)

1. Importa el repo en Vercel — detecta `api/chat.ts` como Serverless Function y el build de Vite para el cliente.
2. Añade `ALIBABA_API_KEY` (y opcionalmente el resto de variables) en *Project → Settings → Environment Variables*.
3. *(Opcional)* Añade la integración [Upstash for Vercel](https://upstash.com): crea las dos variables `UPSTASH_REDIS_REST_*` con nombres estándar y el cupo pasa a ser persistente.

### Cualquier host con Docker

```bash
docker compose up --build   # sirve cliente + API en el puerto 8080
```

## 📊 Estado, limitaciones y roadmap

**Estado:** plantilla funcional con la suite en verde (54 pruebas), CI en GitHub Actions (`lint` + `test` + `build`), desplegable en Vercel y ejecutable con un solo comando Docker.

**Limitaciones conocidas:**

- El modo demo responde con guiones preescritos; no ejecuta IA real.
- Solo soporta **Alibaba** (free tier de Model Studio); otros proveedores LLM están fuera del alcance por decisión — ver [Configuración](#-configuración) y ADR-0007.
- No hay persistencia: la conversación se pierde al recargar.
- El contador en memoria (sin Upstash) no comparte cupo entre instancias serverless.
- El "Reporte Vientos" del sidebar de Calima es contenido estático, no consume una API de clima.

**Roadmap propuesto:**

- [x] Selector de perfiles en la UI (P1)
- [x] GitHub Actions: `lint` + `test` en cada PR
- [ ] Despliegue público y link de demo en este README
- [ ] Reporte de vientos real (API meteorológica)

## 🛠️ Tecnologías

| Categoría | Tecnología |
|---|---|
| Framework | React 19 + TypeScript 5.9 |
| Build | Vite 7 |
| Estilos | Tailwind CSS 4 |
| Routing | React Router 7 |
| IA | Vercel AI SDK 5 + `@ai-sdk/openai-compatible` (Alibaba DashScope) |
| Backend | Vercel Serverless Functions (`api/chat.ts`) y mini-servidor Node (`server.ts`) |
| Rate limit | Upstash Redis REST (sin SDK) o memoria en proceso |
| Entorno | Docker / Compose + Dev Containers |
| Tests | Vitest 5 + Testing Library |
| Lint | ESLint 9 + typescript-eslint |
| Iconos | lucide-react |

## 📚 Documentación

- [`docs/PRD.md`](docs/PRD.md) — requisitos, 5 fases y criterios de aceptación.
- [`docs/adr/`](docs/adr/) — registros de decisión: arquitectura hexagonal (0001), perfiles (0002), Gemini server-side (0003), contenedores (0004), rate limit (0005), solo-Gemini (0006, reemplazado) y Alibaba como único proveedor (0007).

## 🤝 Contribuciones

1. Fork el repo
2. Crea una branch: `git checkout -b feature/nueva-funcion`
3. Commit: `git commit -m 'feat: Agrega nueva funcion'`
4. Push: `git push origin feature/nueva-funcion`
5. Abre un Pull Request

## 📞 Contacto

LinkedIn: [@manuelcoder](https://linkedin.com/in/manuelcoder)

## 📄 Licencia

Licencia personal — ver archivo [LICENSE](LICENSE) para detalles. No usar comercialmente sin autorización.
