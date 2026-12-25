# ADR-0002: Sistema de perfiles para la plantilla genérica

- **Estado:** Aceptado
- **Fecha:** 2026-06-25
- **Relacionado con:** Fase 1 del PRD (R1, R5)

## Contexto

El asistente de Calima Darién tenía su identidad, system prompt,
respuestas demo y textos de UI hardcodeados en 35 puntos distintos de
`src/`. El objetivo del proyecto es una **plantilla genérica** donde
Calima sea solo el primer perfil (R1) y sea posible cambiar de asistente
sin tocar el motor (R5).

## Decisión

- Contrato `AssistantProfile` en el dominio: la *forma* de un asistente
  (identidad, textos de UI, system prompt, sidebar, respuestas demo).
- Datos concretos en `profiles/` (`calima.ts`, `generic.ts`) y un
  registro único `profiles/registry.ts` con `getProfile(id)` — este
  registro es seguro para importar desde el servidor.
- `profiles/index.ts` resuelve el perfil activo desde
  `VITE_ACTIVE_PROFILE` (por defecto `calima`); solo lo importa el
  cliente.
- El motor (adaptador, hook, páginas) lee `activeProfile`/`getProfile`
  y nunca menciona Calima.

**Criterio de aceptación ejecutable:**
`grep -ri calima src/ --exclude-dir=profiles` → 0 resultados.

## Alternativas consideradas

- **Una variable de entorno por campo** (prompt, saludo, etc.): prompts
  largos multi-línea en `.env` son ingobernables y sin tipado.
- **Configuración en JSON:** pierde el type-check de TypeScript, que es
  justamente lo que evita perfiles rotos en producción.
- **Subclases por asistente:** herencia en TS para datos de configuración
  es más ceremonia que composición.

## Consecuencias

- ✔ Un asistente nuevo = 1 archivo de perfil + 1 línea de registro.
- ✔ Cambiar de asistente = 1 variable de entorno; Calima queda como
  ejemplo de referencia (R5).
- ✘ Los textos de los perfiles viajan en el bundle del cliente (pocos
  KB): se acepta porque ninguno es secreto — las API keys viven solo en
  el servidor (ADR-0003).
