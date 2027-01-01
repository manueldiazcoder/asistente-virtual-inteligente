# ADR-0010: Auditoría manual de modelos — `pnpm models:discover`

- **Estado**: Aceptado
- **Fecha**: 2027-01-01
- **Contexto**: el ADR-0009 automatizó el rescate en runtime, pero la *prevención* seguía siendo manual e informal (copiar curls, leer la consola, recordar qué modelos probar)
- **Decisión**: comando `pnpm models:discover` en `scripts/models-discover.ts` que audita la cadena actual y los mejores candidatos con el mismo mecanismo del nivel 4, y sugiere la cadena a poner en `.env`.
- **Consecuencias**: los devs programan la auditoría antes de que la cadena se agote (preventivo vs. reactivo); exit code1 si la cadena está rota, sirve de alarma en cron/CI.

## Contexto

El [ADR-0009](0009-auto-descubrimiento-en-runtime.md) dejó el rescate
cubierto en runtime, pero solo cuando **toda** la cadena ya falló — es
apagar incendios. El flujo de mantenimiento preventivo (el que se hizo a
mano el 2027-01-01: listar `/models`, descartar no-texto, sondear
candidato por candidato) no estaba empaquetado en ninguna parte.

## Decisión

**`pnpm models:discover`** (script en `scripts/models-discover.ts`):

- Reutiliza `model-discovery.ts` (mismo `GET /models`, mismo filtro de
  chat de texto, mismo ranking de familias, mismas sondas de 10 tokens)
  — el runtime y la auditoría no pueden divergir porque comparten código.
- Por defecto audita la cadena actual + los **15 mejores candidatos**
  del ranking (~1 minuto); `--all` sondea los ~67 de texto completos;
  `--dry` solo lista el catálogo sin gastar una sonda.
- Muestra tabla de veredictos (`viva / sin cuota / fuera de catálogo`),
  alerta si algún modelo de `AI_MODELS` está roto y sugiere la cadena
  nueva con las primeras vivas.
- **Exit code 1** si la cadena tiene modelos caídos: usable como alarma
  (`pnpm models:discover || …` en un cron).

**Ubicación: `scripts/` en la raíz**, no en `src/`. Regla: el código que
corre en producción vive en `src/` (capas domain/application/infrastructure);
las herramientas de mantenimiento viven en `scripts/` — no se empaquetan
en el bundle de Vercel ni contaminan la arquitectura.

**El `.env` manda sobre el entorno** en este comando (loader propio):
Node `--env-file` **no** sobreescribe variables ya exportadas en el
shell — verificado en vivo: la sesión del devcontainer exportaba una key
vieja que daba `401` mientras la del `.env` respondía `200`. Como el
proyecto se configura en `.env` (docker compose y vite lo leen así),
el script le da precedencia.

## Consecuencias

- **Preventivo, no reactivo**: se corre en una revisión semanal o como
  cron y avisa *antes* de que el usuario vea un error.
- **Cero duplicación de lógica**: el script importa las mismas funciones
  que el nivel 4; si cambia el filtro, cambian los dos.
- **No escribe archivos**: la cadena se cambia a mano en `.env`
  (config visible, ADR-0008) — el comando solo sugiere.
- Sonda de ~15 modelos ≈ 150 tokens por auditoría (costo trivial).

## Evidencia de verificación (2027-01-01, en vivo)

| Prueba | Resultado |
|---|---|
| `pnpm models:discover --dry` | 107 IDs · 67 de chat de texto |
| `pnpm models:discover` (default) | tabla con10 vivas /1 sin cuota /4 fuera · exit0 |
| Cadena `AI_MODELS` rota | alerta + sugerencia + exit1 |
| Key ambiental vieja (401) | el loader del `.env` la pisa y la auditoría usa la válida |
| `pnpm test` | suite completa en verde |
