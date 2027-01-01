# ADR-0008: Cadena de modelos configurable por entorno, con catálogo de expiración

- **Estado**: Aceptado
- **Fecha**: 2027-01-01
- **Contexto**: rotación de catálogo de Alibaba Model Studio (el modelo `deepseek-v4-flash-0731` salió de catálogo en enero de 2027)
- **Decisión**: la cadena de modelos se resuelve en tres niveles — variable de entorno `AI_MODELS`, catálogo `ai-models.config.ts` con fechas de expiración, registro en código como último recurso.
- **Consecuencias**: cambiar el modelo activo pasa a ser editar una línea de `.env` (o la variable en el dashboard de Vercel); los devs documentan alternativas con su expiración en un solo archivo; la demo no depende de que un ID siga vigente.

## Contexto

El [ADR-0007](0007-alibaba-reemplaza-a-gemini.md) eligió Alibaba como proveedor y
declaró una cadena fija de dos modelos (`primary` + `fallbacks`) en
`ai-models.ts`. Esa cadena funcionó, pero en enero de 2027 Alibaba retiró
`deepseek-v4-flash-0731` del catálogo: el modelo preferido dejó de existir y
tocó abrir el archivo, cambiar el ID y redeployar.

Es exactamente el riesgo que el ADR-0007 anticipó ("catálogo que rota"), pero
la mitigación estaba a medias: el *mecanismo* de reserva existía, mientras que
el *dato* (qué modelo usar y cuándo caduca) seguía siendo código. Además, la
consola de Model Studio declara fechas de expiración por modelo — información
que no estaba en ninguna parte del repositorio.

## Decisión

La cadena de modelos se resuelve en **tres niveles**, de mayor a menor
precedencia (implementado en `getModelCandidates()`):

1. **Variable de entorno `AI_MODELS`** (`"modelo1,modelo2"`): el interruptor
   principal. Se edita en `.env` en local o en *Settings → Environment Variables*
   del dashboard de Vercel en producción. No requiere tocar código ni
   redeployar desde el repositorio.
2. **Catálogo `src/ai-assistant/infrastructure/ai-models.config.ts`**: archivo
   dedicado donde los devs documentan alternativas con su `expires`
   (fecha de expiración en el catálogo del proveedor) y `notes`. Las entradas
   marcadas `retired: true` quedan como referencia histórica y **no** entran en
   la cadena (no se gasta un intento en algo que se sabe caído).
3. **Registro `ai-models.ts`**: último recurso si faltan los dos anteriores.

No cambian: los patrones de error de modelo (`"model not exist"`, etc.) ni el
tope al primer token — siguen siendo los que hacen saltar a la reserva.

## Consecuencias

- **Un solo sitio para cambiar el modelo**: la línea `AI_MODELS` en `.env`
  (o en el dashboard de Vercel). El mensaje de error de "agotar reservas"
  apunta exactamente ahí.
- **Un solo sitio para documentar alternativas**: `ai-models.config.ts`, con
  expiración y contexto por modelo. Añadir una reserva nueva = añadir una
  entrada (sin tocar lógica).
- **La fecha de expiración es información viva**: cada rotación de catálogo se
  refleja actualizando el catálogo; `lastVerified` registra cuándo se contrastó
  por última vez con la consola.
- Los tres niveles convergen en la misma cadena en los tests, así que un
  cambio de precedencia rompe la suite.

## Evidencia de verificación (2027-01-01, en vivo)

| Prueba | Resultado |
|---|---|
| `POST /chat/completions` `qwen4-35b-a3b` | `200` (nuevo preferido) |
| `AI_MODELS` en el entorno | manda sobre catálogo y registro |
| Sin `AI_MODELS` | catálogo activo (sin `retired`) |
| `docker compose config` | YAML válido con la nueva variable |
| `pnpm test` | suite completa en verde |
