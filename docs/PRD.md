# PRD — Asistente Base: plantilla genérica con perfiles y proxy con rate limit (v1)

| | |
|---|---|
| **Estado** | Aprobado para implementación |
| **Fecha** | 2026-12-24 |
| **Alcance** | Todo el v1, dividido en fases (ver *Plan por fases*) |

---

## Problema

Hoy el proyecto es un asistente turístico acoplado a Calima Darién: el conocimiento, la UI y la lógica de demo mezclan el dominio con el motor, y el usuario final debe aportar su propia API key (BYOK), lo que hace inviable desplegarlo público sin exponer costos ni exigir configuración al visitante.

El objetivo del proyecto cambia: quiere ser **una plantilla/demo de tus habilidades de abstracción** — un motor de asistente IA reutilizable, desacoplado y configurable por perfiles, del cual Calima sea solo el primer ejemplo personalizado. Sin resolver esto, el repo sigue siendo "un chatbot de Calima", no la prueba de que sabes escribir soluciones a medida reutilizables; y sin proxy con rate limit, cualquier despliegue público te genera costos impredecibles o exige keys a los usuarios.

## Contexto técnico actual

- SPA React 19 + TypeScript, arquitectura en capas (`domain` / `application` / `infrastructure` / `presentation`) con el contrato `IAIService` en el dominio.
- El navegador llama **directo** a los proveedores con la key del usuario (`streamText` de Vercel AI SDK en el cliente).
- El conocimiento de Calima vive hardcodeado: `system-prompts.ts`, respuestas mock del `MockAIService`, sidebar con datos estáticos y textos de bienvenida.
- Cadena de reservas de modelos (`ai-models.ts`) y 10 tests de unidad en verde — activos a conservar.
- Sin backend: cualquier cambio de economía (keys del dueño, límites) exige introducir una capa de servidor.

## Objetivos

1. **Motor desacoplado**: cero referencias a Calima fuera de la configuración de perfiles — verificar con `grep -ri calima` fuera de `profiles/` = 0 resultados.
2. **Alta de un asistente nuevo sin tocar el motor**: agregar un archivo de perfil + registrarlo; objetivo ≤ 30 min siguiendo la guía del README.
3. **Economía predecible y gratis**: keys solo en variables de entorno del servidor, proveedor en tier gratuito (Alibaba Model Studio desde 2026-12-27 — ADR-0007; era Gemini), rate limit activo por IP — ninguna API key en el bundle del cliente (auditable: `grep` de patrones `AIza|sk-` en `dist/` = 0).
4. **Calima conserva su calidad actual**: mismas respuestas, mismo streaming, misma identidad visual, suite de tests en verde (adaptada).
5. **El README comunica la nueva visión**: plantilla + ejemplo, con guía paso a paso de "crear un nuevo asistente".

## No objetivos

- **Asistente del portafolio (Next.js)** — será un proyecto aparte que *consumirá* este motor; aquí solo se diseña el contrato para facilitarlo (P2).
- **Autenticación o cuentas de usuario** — el rate limit anónimo por IP cubre el objetivo de costo; las cuentas añaden complejidad sin valor para la demo.
- **Persistencia de conversaciones** — recargar limpia la página; simplifica el estado y evita decisiones de storage prematuras.
- **Entrenamiento o fine-tuning de modelos** — la personalización es vía system prompt y configuración, no ML.
- **Multi-proveedor en la UI del usuario** — v1 es un solo proveedor gratis server-side (Gemini hasta 2026-12-27, hoy Alibaba — ADR-0007); otros proveedores quedan como capacidad interna del proxy (P2).

## Historias de usuario

**Como visitante de un sitio con el asistente integrado:**
- Quiero hacer preguntas sin registrarme ni configurar nada, para recibir ayuda inmediata.
- Quiero que las respuestas lleguen en streaming, para percibir que el asistente está "pensando" en tiempo real.
- Quiero que al llegar a mi límite de consultas me avise con claridad cuándo podré volver, en vez de ver un error técnico.

**Como mantenedor del proyecto (yo):**
- Quiero configurar la API key una sola vez en variables de entorno de Vercel, para que nunca viaje al navegador ni se exponga en el repo.
- Quiero definir un nuevo asistente agregando solo un archivo de configuración, para reutilizar el motor sin duplicar lógica ni tocar la UI.
- Quiero límites de uso configurables por perfil, para que nadie me gaste presupuesto y la demo siga funcionando dentro del tier gratuito.
- Quiero que el modo demo funcione en local sin API key, para desarrollar y mostrar el proyecto sin costo.

**Como evaluador del repo (reclutador o dev):**
- Quiero entender leyendo el README que esto es una plantilla con un ejemplo, y cómo crear otro asistente, para evaluar la calidad de la abstracción.
- Quiero ejecutar el proyecto en un solo comando y verlo funcionar, para juzgarlo sin leer código.

## Requisitos

### Must-Have (P0)

**R1 — Sistema de perfiles**
- El conocimiento y la identidad de cada asistente viven en un archivo de perfil: `id`, `name`, `tagline`, `welcomeMessage`, `systemPrompt`, `sidebar` (contenido del panel lateral), `demoReplies` (respuestas del modo mock) y `suggestedQuestions`.
- Existe un registro de perfiles con al menos **`calima`** (extraído del código actual) y **`generic`** (bienvenida neutra que invita a configurar).
- El perfil activo se selecciona por variable de entorno (v1); la UI renderiza nombre, saludo, sidebar y respuestas demo desde el perfil activo.
- [x] `grep -ri calima` fuera de `profiles/` no devuelve resultados
- [x] Cambiar de perfil cambia identidad y contenido sin tocar `domain`, `application` ni `presentation`
- [x] El mock (`MockAIService`) responde con las `demoReplies` del perfil activo, no con guiones fijos en el código

**R2 — Proxy server-side**
- Endpoint (`POST /api/chat`) en Vercel Functions que recibe `{ profileId, messages }`, resuelve el perfil, aplica el system prompt y hace streaming de la respuesta al cliente.
- La key (`ALIBABA_API_KEY` — antes `GEMINI_API_KEY`, ver ADR-0007) vive **solo** en variables de entorno del servidor.
- El cliente pasa a consumir el endpoint (nuevo adaptador en `infrastructure` que implementa el contrato `IAIService` existente — el dominio no cambia).
- La cadena de reservas de modelos (`ai-models.ts`) y el mensaje de error accionable se reutilizan **server-side**.
- Sin `ALIBABA_API_KEY` en local, el endpoint responde en modo demo (mock del perfil) — el proyecto sigue siendo ejecutable sin costo ni configuración.
- [x] El bundle del cliente no contiene la key ni patrones `AIza|sk-`
- [x] Streaming end-to-end: los tokens llegan al chat incrementalmente a través del proxy
- [x] Un error del proveedor se muestra en el chat como mensaje legible, no como excepción cruda

**R3 — Rate limiting**
- Límite por IP (header `x-forwarded-for`) en **ventana diaria**: **30 consultas/día por IP** por defecto, configurable por variable de entorno, aplicado **antes** de llamar al proveedor.
- La ventana es diaria (no horaria) para no cortar una sesión de prueba en curso a mitad de camino.
- Contador persistente entre invocaciones serverless con **Upstash Redis** (tier gratuito).
- Al exceder el límite: HTTP `429` con `retryAfter`, y el chat muestra un mensaje amable con el tiempo de espera.
- [x] Con la config por defecto, la consulta 31 del día produce 429 sin haber llamado al proveedor (verificable con un script de N+1 requests)
- [x] El mensaje de límite llega entendible al usuario final
- [x] Los límites se cambian por env var, sin redeploy de código

**R4 — Retirada del BYOK**
- Se elimina la entrada de API keys y el selector de proveedor de la UI (`SettingsModal`); el modal se elimina o queda reservado para el selector de perfiles (P1).
- Se actualizan todos los textos que instruyen al usuario a pegar su key (modales de bienvenida, "Sobre Calima IA").
- El tipo `AIConfig` del dominio pierde los campos de keys — el estado del cliente ya no maneja secretos.
- [x] Ninguna pantalla pide una API key al usuario
- [x] `AIConfig` y sus consumidores no contienen campos de key
- [x] La suite de tests pasa adaptada a la nueva semántica (los tests de "clave faltante" se reescriben para el escenario proxy/demo)

**R5 — Calima como primer perfil**
- El system prompt, el saludo, las respuestas mock y el sidebar actual se mueven íntegros al perfil `calima`.
- La app con el perfil `calima` activo es funcionalmente idéntica a la de hoy.
- [x] Mismas respuestas demo y misma identidad visual que antes del refactor
- [x] Suite de tests verde (10 adaptadas o su equivalente)

**R6 — Documentación**
- README reescrito: plantilla + ejemplo, arquitectura con el diagrama del proxy, economía (tier gratuito + límites), y guía **"Crear un nuevo asistente"** paso a paso.
- Se elimina/actualiza la sección BYOK y la afirmación "sin backend" (ya no aplica).
- [x] Un lector nuevo entiende en < 1 minuto que es plantilla + ejemplo y dónde está Calima
- [x] La guía de creación de perfiles es seguible de principio a fin sin leer el código del motor
- [x] Commits Conventional Commits

**R7 — Control de costos por consulta**
- **Tope de tokens de salida**: el proxy trunca cada respuesta en un máximo configurable (~300 tokens por defecto, env var) — corta de raíz el escenario "respuesta larga gasta el presupuesto".
- **Ventana de historial**: solo se reenvían al proveedor las últimas 10 mensajes de la conversación (configurable) + el system prompt, para que el costo por consulta no crezca con la longitud del chat.
- **Concisión**: los perfiles incluyen por defecto la instrucción de responder de forma breve (la capa dura es el tope de tokens; el prompt afina el estilo).
- [x] Una respuesta que excede el tope queda truncada en el límite configurado
- [x] En una conversación de 30 mensajes, el payload al proveedor contiene como máximo el system prompt + los últimos 10 mensajes
- [x] Con la config por defecto, 30 consultas/día cuestan orden de ~60k tokens — muy por debajo del tier gratuito

### Nice-to-Have (P1)

- ✅ **Selector de perfiles en la UI** — cambiar entre perfiles en runtime, la demo viviente de la abstracción. **Entregado (Fase 5)**
- ✅ **GitHub Actions** — `lint` + `test` + `build` en cada push/PR, con badge en el README. **Entregado (Fase 5)**
- **Límites diferenciados por perfil** — campo `rateLimit` en el perfil que pisa el global. *Futuro (decisión 2026-12-25: no incluir)*
- **Ejemplos de preguntas sugeridas** — chips en el chat desde `suggestedQuestions`. *Futuro (decisión 2026-12-25: no incluir)*
- **Telemetría de uso** — contador de consultas visible para ti (log o dashboard mínimo) para verificar que el rate limit funciona en producción. *Futuro (decisión 2026-12-25: no incluir)*

### Future Considerations (P2 — diseñar hacia, no construir)

- **Integración en el portafolio Next.js** — contrato de API a estabilizar desde ahora:
  `POST /api/chat` → `{ profileId, messages }` → stream de texto; `429 { error, retryAfter }`. Un widget embebible (`<asistente-virtual profile="manuel">`) será el entregable del proyecto de portafolio.
- **Multi-proveedor server-side** — el registro `ai-models.ts` ya lo soporta; habilitar OpenAI/Claude agregando env vars, sin refactor.
- **Persistencia de conversación** y **auth de usuarios** (si algún día hay cuentas, el rate limit pasa a ser por usuario).
- **Perfiles en runtime sin redeploy** (cargar desde storage en vez de bundle).

## Métricas de éxito

**Leading (se ven en días):**

| Métrica | Objetivo | Cómo se mide |
|---|---|---|
| Acoplamiento a Calima | 0 menciones fuera de `profiles/` | `grep -ri calima src/ --exclude-dir=profiles` |
| Keys en el cliente | 0 en el build | `grep -rE "AIza\|sk-" dist/assets` |
| Suite de tests | 100% verde | `pnpm test` |
| Rate limit efectivo | request 31 del día → 429 sin coste | script de prueba contra el deploy |
| Costo por consulta acotado | respuestas ≤ tope, historial ≤ 10 msgs | inspección del payload al proveedor |
| Alta de perfil nuevo | ≤ 30 min | prueba real siguiendo la guía del README |
| Streaming end-to-end | tokens incrementales visibles | inspección visual + test del adaptador |

**Lagging (se ven en semanas/meses):**

| Métrica | Objetivo | Cuándo evaluar |
|---|---|---|
| Costo operativo | 0 USD (dentro de free tier) | factura mensual del proveedor + Vercel |
| Reutilización real | el portafolio integra el motor sin refactor, < 1 día de trabajo | al arrancar el proyecto del portafolio |
| Comprensión del repo | un evaluador entiende "plantilla + ejemplo" sin ayuda | al mostrar el repo (feedback cualitativo) |

## Preguntas abiertas

| # | Pregunta | ¿Quién resuelve? | Bloqueante |
|---|---|---|---|
| 1 | ~~Límite exacto de rate limit~~ **Resuelta (2026-12-24): 30 consultas/día por IP**, ventana diaria para no cortar sesiones de prueba; los caps de R7 mantienen el costo en ~60k tokens/día | Stakeholder (yo) | ~~Sí~~ **Resuelta** |
| 2 | ~~Fail-open vs fail-closed si Upstash no responde~~ **Resuelta (2026-12-25): fail-open con `console.warn`** — el techo de costo real es el free tier de Gemini + los topes de R7 (ADR-0005) | ~~Engineering~~ ADR-0005 | ~~No~~ **Resuelta** |
| 3 | ~~¿Selector de perfiles visible en v1 o a P1?~~ **Resuelta (2026-12-25): P1** — implementado en la Fase 5 (selector en la UI, conversación reiniciada al cambiar) | Stakeholder | ~~No~~ **Resuelta** |
| 4 | ~~¿Nombre visible de la plantilla en el README (p. ej. "Asistente Base")?~~ **Resuelta (2026-12-25): «Asistente Base»** — coherente con los textos demo y los ADRs, en español | Stakeholder | ~~No~~ **Resuelta** |
| 5 | ~~Límite de duración (`maxDuration`) de la function~~ **Resuelta (2026-12-24): sin `maxDuration` propio** — runtime Node y el valor por defecto del plan Hobby (300 s) bastan para respuestas de ≤300 tokens | ~~Engineering~~ ADR-0003 | ~~No, para Fase 2~~ **Resuelta** |

## Plan por fases

| Fase | Contenido | Depende de | Entregable |
|---|---|---|---|
| **1. Extracción de perfiles** | R1 + R5: motor vs configuración, `calima` y `generic`, mock y sidebar desde perfil | — | App idéntica, Calima es 100% config |
| **2. Proxy + fin del BYOK** | R2 + R4 + R7: endpoint streaming en Vercel, adaptador cliente, retirada de keys, caps de costo | Fase 1 | Keys server-side, app sin BYOK, costos acotados |
| **3. Rate limiting** | R3: Upstash (REST, sin SDK) o memoria, fail-open, 429 amigable, límites por env var, tests — ADR-0005 | Fase 2 | Disponibilidad protegida en producción |
| **4. Documentación y ejecución** | R6 + ADR-0004: README plantilla+ejemplo, guía de perfiles, screenshots, Devcontainer y Dockerfile (`docker compose up`) | Fase 2 (solapa con 3) | Repo listo para mostrar y ejecutar sin instalar nada |
| **5. Pulido P1** | Selector de perfiles, CI, telemetría | Fase 3 | Demo viviente + CI verde |

Sin fechas duras: proyecto personal; el driver externo es la integración futura en el portafolio (P2).

**Estado (2026-12-25): PROYECTO COMPLETO — las 5 fases del PRD entregadas.** 20/20 criterios de aceptación P0 marcados, suite de 52 tests + lint + build en verde, CI en GitHub Actions y verificación E2E por fase (proxy streaming, `429` por cupo, `docker compose up` vía `node server.ts`, selector de perfiles). Los P1 restantes (telemetría, límites por perfil, preguntas sugeridas) quedan como futuro por decisión del stakeholder. Nota: la imagen Docker no se compiló en el entorno de desarrollo (sin daemon); el primer `docker compose up --build` la construye.
