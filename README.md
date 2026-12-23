# Calima IA 🤖

[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-20232A?logo=react&logoColor=61DAFB)](https://reactjs.org/)
[![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white)](https://vite.dev/)
[![Vitest](https://img.shields.io/badge/Vitest-729B1B?logo=vitest&logoColor=white)](https://vitest.dev/)
[![License](https://img.shields.io/badge/License-Custom-red.svg)](LICENSE)

**Asistente turístico con IA para Calima Darién, Colombia.** Un chatbot que responde a los visitantes —con la voz de un guía local— preguntas sobre vientos y deportes náuticos, alojamiento, gastronomía y cultura, en streaming token a token y con soporte de OpenAI, Anthropic Claude y Google Gemini.

![Calima IA respondiendo una consulta de alojamiento con Gemini](docs/screenshots/chat-gemini-response.png)

*Calima IA respondiendo en streaming una consulta real de alojamiento: opciones por rango de precio, con ubicaciones exactas.*

> **Lo esencial en 30 segundos:** corre **sin API key ni configuración** en modo demo → [Puesta en marcha](#-puesta-en-marcha).

## 📑 Índice

- [¿Qué es y por qué existe?](#-qué-es-y-por-qué-existe)
- [Características](#-características)
- [Capturas](#-capturas)
- [Puesta en marcha](#-puesta-en-marcha)
- [Cómo funciona](#-cómo-funciona)
- [Arquitectura](#-arquitectura)
- [Modelos configurados](#-modelos-configurados)
- [Tests](#-tests)
- [Estado, limitaciones y roadmap](#-estado-limitaciones-y-roadmap)
- [Tecnologías](#-tecnologías)
- [Contribuciones](#-contribuciones)

## 📌 ¿Qué es y por qué existe?

**Calima Darién** es un municipio del Valle del Cauca (Colombia) alrededor del Lago Calima, conocido por sus vientos constantes: cada año recibe visitantes de todo el mundo que llegan a practicar kitesurf y windsurf, y a descansar a orillas del lago.

Esos visitantes llegan con el mismo tipo de dudas muy concretas: *¿cómo están los vientos hoy?, ¿dónde dormir según mi presupuesto?, ¿qué debo probar para comer?, ¿qué hago si llueve?*. Hoy esa información vive dispersa en blogs, grupos de Facebook y recomendaciones de hoteleros.

**Calima IA centraliza esas respuestas en un chat** afinado con un *system prompt* que contiene el conocimiento local (deportes náuticos, gastronomía, cultura, hospedaje con rangos de precio y datos prácticos), de modo que cualquier visitante pueda preguntar y recibir una respuesta específica, con ubicaciones y precios estimados.

En términos técnicos, este proyecto es una **SPA en React + TypeScript** que demuestra:

- integración **multi-proveedor de LLMs** (OpenAI, Claude, Gemini) detrás de una misma interfaz;
- **streaming** de respuestas con la Vercel AI SDK;
- **arquitectura en capas** con dependencias apuntando hacia adentro;
- una estrategia de **resiliencia ante la retirada de modelos** por parte de los proveedores.

**Qué no es:** no es un asistente general (su conocimiento está acotado a Calima), no hay backend —todo ocurre en el navegador— y no almacena conversaciones.

## ✨ Características

- 🧪 **Modo demo sin API key** — funciona *out of the box*: respuestas simuladas con streaming falso, para probar la experiencia completa sin costo ni configuración.
- 🤖 **Tres proveedores de IA reales** — OpenAI, Anthropic Claude y Google Gemini, seleccionables en caliente desde el modal de configuración.
- ⚡ **Streaming token a token** — la respuesta se pinta en tiempo real mientras el modelo la genera.
- 🔐 **Bring Your Own Key (BYOK)** — cada usuario usa su propia API key; no hay backend ni almacenamiento de secretos.
- 🛡️ **Cadena de reservas de modelos** — si un proveedor retira un modelo, se intenta automáticamente el siguiente; si se agotan, el error dice exactamente qué archivo cambiar.
- 🧱 **Arquitectura en capas** — `domain` / `application` / `infrastructure` / `presentation`, con reglas de dependencia claras.
- 📱 **Responsive** — sidebar contextual en escritorio, chat a pantalla completa en móvil.
- 🧪 **Suite de tests** — 10 pruebas de unidad sin red ni API key + *smoke tests* opt-in contra los proveedores reales.

## 📸 Capturas

| | |
|:---:|:---:|
| ![Landing de Calima IA](docs/screenshots/home.png) | ![Chat con mensaje de bienvenida](docs/screenshots/chat-welcome-modal.png) |
| **Landing** | **Chat con bienvenida** |
| ![Modal de configuración de proveedor y API key](docs/screenshots/settings-provider.png) | ![Respuesta de Gemini en el chat](docs/screenshots/chat-gemini-response.png) |
| **Configuración: proveedor + API key** | **Respuesta real de Gemini** |

## 🚀 Puesta en marcha

### Requisitos

- **Node.js 20+** y **pnpm** (`corepack enable pnpm` o `npm install -g pnpm`)
- *(Opcional)* una API key de OpenAI, Anthropic o Google para el modo real
- *(Opcional)* el repo incluye un [`.devcontainer`](.devcontainer/devcontainer.json) con Node 20, pnpm y extensiones, para abrirlo en Codespaces o VS Code Dev Containers

### 1. Modo demo (sin API key)

```bash
pnpm install
pnpm dev
```

Abre [http://localhost:5173](http://localhost:5173), entra a **Ir al Chat** y deja el proveedor en **🧪 Demo Mock** (viene seleccionado por defecto). El asistente responde con guiones preescritos que imitan el streaming real.

### 2. Modo real con tu API key (opcional)

1. Consigue una key:

   | Proveedor | Dónde conseguirla | Costo |
   |---|---|---|
   | Google Gemini | [aistudio.google.com/apikey](https://aistudio.google.com/apikey) | Tier gratuito disponible |
   | OpenAI | [platform.openai.com/api-keys](https://platform.openai.com/api-keys) | Pago por uso |
   | Anthropic | [console.anthropic.com](https://console.anthropic.com) | Pago por uso |

2. En la app: **Configuración** → elige el proveedor → pega la key → **Guardar Configuración**. El sidebar muestra el modo activo.

> 💡 Si solo quieres probar, crea una key temporal en Gemini (tier gratuito), úsala y bórrala.

### Comandos útiles

| Comando | Qué hace |
|---|---|
| `pnpm dev` | Servidor de desarrollo (Vite) |
| `pnpm build` | Build de producción (`tsc -b && vite build`) |
| `pnpm preview` | Sirve el build de producción en local |
| `pnpm lint` | ESLint sobre todo el repo |
| `pnpm test` | Suite de unidad (sin red ni API key) |
| `pnpm test:watch` | Tests en modo watch |
| `pnpm test:smoke` | Una pregunta real por proveedor (requiere API key) |

## ⚙️ Cómo funciona

### El viaje de un mensaje

```text
 ┌────────────┐
 │  Usuario   │  escribe en el chat
 └─────┬──────┘
       ▼
 useChatService (application)      crea el Message, marca "cargando" y
       │                            agrega la burbuja del asistente vacía
       ▼
 getAIService(provider)            fábrica en infrastructure:
       │                            mock     → MockAIService
       │                            openai | claude | gemini → VercelSDKService
       ▼
 streamText({...}) (Vercel AI SDK) envía el system prompt (conocimiento de
       │                            Calima) + el historial al proveedor
       │   ── token ── token ──▶
       ▼
 onToken(token)                    concatena cada fragmento en el estado
       ▼
 React re-renderiza                el mensaje aparece en pantalla en vivo
```

### Base de conocimiento: el system prompt

El "cerebro" del asistente vive en `src/ai-assistant/infrastructure/system-prompts.ts`: un *system prompt* con el conocimiento obligatorio (deportes náuticos, gastronomía, cultura, hospedaje con rangos de precio, datos prácticos) y reglas de comportamiento (tono local, ubicaciones específicas, precios estimados). No hay base de datos vectorial: a esta escala, el dominio se inyecta directo en el prompt.

### Modelos con cadena de reservas

Los IDs de modelo se declaran **una sola vez** (ver [Modelos configurados](#-modelos-configurados)). Al enviar un mensaje se intenta el modelo preferido; si la API responde que ese modelo ya no existe, se baja a la siguiente reserva antes de fallar. Otros fallos (clave inválida, sin saldo, red) no se confunden con errores de modelo y se propagan de inmediato.

### Seguridad: Bring Your Own Key (BYOK)

La app **no tiene backend**: las API keys las ingresa cada usuario en el modal de configuración y:

- viven solo en el estado de React (memoria del navegador) — no hay `localStorage`, cookies ni persistencia;
- se envían **directamente desde el navegador** al proveedor elegido;
- el proyecto no las guarda ni las reenvía a ningún servidor propio.

![Modal informativo sobre el manejo de API keys](docs/screenshots/home-info-modal.png)

*La app informa al usuario final cómo se manejan sus claves antes de que empiece a chatear.*

## 🏗️ Arquitectura

El código sigue **Clean Architecture** aplicada de forma práctica, con la estructura organizada por dominio: la primera mirada a `src/` muestra de qué trata el proyecto, no con qué tecnología está escrito.

```text
src/ai-assistant/
├── domain/           # Modelos y tipos puros — Message, AIConfig, IAIService.
│                     # Sin dependencias de React, del SDK ni de nada externo.
├── application/      # Casos de uso — useChatService: estado del chat,
│                     # validación de keys, orquestación del streaming.
├── infrastructure/   # Adaptadores — servicios de IA (mock/real), registro de
│                     # modelos, system prompt y datos del demo.
└── presentation/     # UI React — páginas (Home, AssistantChat) y
                      # componentes (ChatBubble, SettingsModal).
```

**Regla de dependencias:** las dependencias apuntan hacia adentro. `domain` no importa de nadie; `presentation` habla con `application` a través de hooks; `application` se apoya en el contrato `IAIService` (definido en `domain`) y en la fábrica de `infrastructure`. Un proveedor nuevo se agrega implementando `IAIService`, sin tocar el dominio ni la UI.

**Por qué importa:**

- Cambiar de proveedor de IA o de librería de UI no toca el núcleo.
- La lógica de negocio se testea sin renderizar componentes.
- El modo demo y el modo real son intercambiables detrás de la misma interfaz.

## 🧠 Modelos configurados

Los IDs de modelo viven en un solo archivo:
`src/ai-assistant/infrastructure/ai-models.ts`. Cada proveedor tiene un modelo
preferido y una cadena de reservas: si la API responde que el modelo no existe,
se intenta la siguiente reserva antes de fallar.

| Proveedor | Preferido (oct 2026) | Nota |
| --- | --- | --- |
| OpenAI | `gpt-5.1-chat-latest` | alias de Chat Completions que OpenAI actualiza solo |
| Claude | `claude-sonnet-5-5` | snapshot fijo, retiro comprometido no antes de sept 2027 |
| Gemini | `gemini-flash-latest` | alias oficial de Google, siempre el último Flash |

Si un proveedor retira un modelo, el error dice exactamente qué archivo abrir,
qué campo cambiar y a dónde mirar los IDs vigentes. No hace falta buscar en el
resto del código.

## 🧪 Tests

```bash
pnpm test          # 10 tests de unidad, sin red ni API key
pnpm test:watch    # modo watch
pnpm test:smoke    # una pregunta real por proveedor (requiere API key)
```

La suite cubre solo lo que puede romperse y conviene atrapar antes:

- **Registro de modelos** (`ai-models.test.ts`): cada proveedor tiene modelo
  preferido y reserva, los errores de modelo de las tres APIs se reconocen, un
  fallo de clave o cuota no se confunde con un error de modelo, y el mensaje de
  agotar reservas dice qué archivo abrir.
- **Adaptador** (`ai-service-adapter.test.ts`): la fábrica devuelve el servicio
  correcto, el modo demo transmite sin API key, y el servicio real avisa si
  falta la clave antes de llamar a la API.
- **Hook del chat** (`useChatService.test.tsx`): el saludo inicial, la respuesta
  del modo demo se acumula en streaming, y una clave faltante se avisa en el
  chat en vez de lanzar una excepción.
- **Smoke** (`providers.smoke.test.ts`): una pregunta real por proveedor. Los
  proveedores sin API key se omiten, no fallan.

## 📊 Estado, limitaciones y roadmap

**Estado:** MVP funcional, con la suite de unidad en verde (10 pruebas).

**Limitaciones conocidas:**

- El "Reporte Vientos" del sidebar es **contenido estático**: no consume una API de clima en vivo.
- No hay persistencia: la conversación y la configuración se pierden al recargar la página.
- El modo demo responde con guiones preescritos; no ejecuta IA real.
- Sin integración continua (CI) por ahora.

**Roadmap propuesto:**

- [ ] Despliegue público (Vercel) y link de demo en este README
- [ ] GitHub Actions: `lint` + `test` en cada PR
- [ ] Reporte de vientos real (API meteorológica)
- [ ] Persistencia de la conversación (`localStorage`)

## 🛠️ Tecnologías

| Categoría | Tecnología |
|---|---|
| Framework | React 19 + TypeScript 5.9 |
| Build | Vite 7 |
| Estilos | Tailwind CSS 4 |
| Routing | React Router 7 |
| IA | Vercel AI SDK 5 (`@ai-sdk/openai`, `@ai-sdk/anthropic`, `@ai-sdk/google`) |
| Tests | Vitest 5 + Testing Library |
| Lint | ESLint 9 + typescript-eslint |
| Iconos | lucide-react |

## 🤝 Contribuciones

Si quieres contribuir:

1. Fork el repo
2. Crea una branch: `git checkout -b feature/nueva-funcion`
3. Commit: `git commit -m 'Agrega nueva funcion'`
4. Push: `git push origin feature/nueva-funcion`
5. Abre un Pull Request

## 📞 Contacto

LinkedIn: [@manuelcoder](https://linkedin.com/in/manuelcoder)

## 📄 Licencia

Licencia personal — ver archivo [LICENSE](LICENSE) para detalles. No usar comercialmente sin autorización.
