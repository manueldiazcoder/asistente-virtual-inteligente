# ADR-0004: Entorno de desarrollo y ejecución contenedorizados

- **Estado:** Aceptado — implementación prevista en la Fase 4
- **Fecha:** 2026-12-25
- **Relacionado con:** R6 (Fase 4)

## Contexto

Requisito explícito del proyecto: *"que sea tan fácil como ejecutar
comandos de docker"* — ni el evaluador ni un servidor de despliegue
deben instalar herramientas a mano. Hoy ejecutar el repo exige Node +
pnpm locales, y un evaluador sin ese entorno no puede probarlo.

## Decisión

Dos piezas, estándar de la industria:

1. **Devcontainer** (`.devcontainer/`): imagen de desarrollo con Node y
   pnpm preinstalados. Se abre en VS Code con *"Reopen in Container"* o
   en **GitHub Codespaces** (el evaluador lo corre en el navegador, sin
   instalar nada). `postCreateCommand` ejecuta `pnpm install`.
2. **Dockerfile + docker-compose** (runtime): build multi-etapa
   (`pnpm install` + `pnpm build` de Vite → imagen mínima con Node) y un
   mini-servidor propio que sirve `dist/` y delega `POST /api/chat` en
   `handleChat` — el mismo handler de Vercel y del plugin de Vite
   (ADR-0003). Un solo comando: `docker compose up --build`.
3. Las variables (`GEMINI_API_KEY`, `RATE_LIMIT_PER_DAY`, `UPSTASH_*`)
   se inyectan con `env_file` / `-e`. Sin key, la imagen corre en modo
   demo: cero configuración, cero costo.

## Alternativas consideradas

- **Solo Devcontainer, sin Dockerfile:** resuelve el desarrollo, pero
  no "ejecutarlo en cualquier máquina o servidor sin instalar nada".
- **Desplegar la imagen en lugar de Vercel:** rechazado para la v1 —
  Vercel gratis + serverless ya está probado (ADR-0003); la imagen
  queda como opción de self-host (Railway, Fly, un VPS) sin cambiar
  código.
- **Redis local en compose:** innecesario — Upstash es serverless y en
  local basta el limiter en memoria (ADR-0005).

## Consecuencias

- ✔ `git clone && docker compose up` sin instalar Node ni crear cuentas.
- ✔ Codespaces: el repo se demuestra desde el navegador.
- ✔ El contrato `handleChat(request, env)` ya es portable: la misma
  lógica corre en Vercel, en Vite y en el contenedor.
- ✘ El build multi-etapa añade 1–2 minutos al build de CI.
- ✘ El mini-servidor local es código propio a mantener (limitado a
  servir estáticos y delegar al handler).
