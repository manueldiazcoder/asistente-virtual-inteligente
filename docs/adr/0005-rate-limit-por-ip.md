# ADR-0005: Rate limiting por IP con ventana diaria (R3)

- **Estado:** Aceptado
- **Fecha:** 2026-12-25
- **Relacionado con:** R3 (Fase 3), ADR-0003 (endpoint único), ADR-0004 (contenedores)

## Contexto

R3 exige **30 consultas/día por IP**, aplicadas *antes* de llamar al
proveedor, con `429` y `retryAfter`. El problema: el backend corre en
**Vercel Serverless Functions** — instancias efímeras, sin estado y
potencialmente múltiples réplicas. Un contador en un `Map` local no
sobrevive entre invocaciones, así que en producción no aplicaría el
límite en absoluto.

Y hay una segunda restricción de proyecto: el repo debe ejecutarse
**sin instalar nada ni crear cuentas** (ADR-0004). Exigir un Redis local
o una cuenta de Upstash para correr la demo contradiría eso.

## Decisión

1. **Ventana diaria fija en UTC.** La clave lleva la fecha
   (`ratelimit:{ip}:{AAAA-MM-DD}`) y el TTL son los segundos hasta la
   medianoche siguiente. Ventana fija en lugar de deslizante: para
   30 consultas/día basta y cuesta una sola lectura por petición.
2. **Almacenamiento según entorno, mismo contrato `RateLimitStore`:**
   - **Upstash Redis (REST)** cuando existen `UPSTASH_REDIS_REST_URL` y
     `UPSTASH_REDIS_REST_TOKEN` — los nombres estándar, así que si se
     añade la integración Upstash de Vercel las variables aparecen solas.
     **Sin SDK**: `INCR` + `EXPIRE` en un único pipeline vía `fetch`
     (~30 líneas), cero dependencias nuevas.
   - **En memoria** cuando no hay credenciales (desarrollo local, la
     demo en Docker, tests). Mismo contrato; no sirve en producción
     serverless, pero permite demostrar el límite sin cuentas.
3. **Fail-open** (resuelve la pregunta abierta #2 del PRD): si Upstash
   falla (red, 5xx, respuesta inesperada) la consulta **se permite** y
   se emite un `console.warn`. Justificación: el límite protege el
   costo, pero el techo real de costo es el free tier de Gemini más los
   topes de R7; tumbar el asistente para todos por un fallo del
   contador no compensa.
4. **`RATE_LIMIT_PER_DAY`** (por defecto `30`; `0` lo desactiva, útil en
   desarrollo). Se aplica a **todas** las consultas, **también al modo
   demo**: el `429` es demostrable localmente, el endpoint queda
   protegido aunque no haya key, y el comportamiento es idéntico en
   todos los entornos.
5. **El chequeo es lo primero** de `handleChat`, antes de parsear el
   cuerpo: es el guardián del borde — una petición malformada también
   consume cupo, y ningún trabajo se hace si no hay cupo.
6. **IP desde `x-forwarded-for`** (primer valor, el del cliente), con
   `x-real-ip` de apoyo y `"local"` como último recurso.
7. **Respuesta `429`**: `{ error, retryAfter }` (segundos) más cabeceras
   `Retry-After`, `X-RateLimit-Limit` y `X-RateLimit-Remaining`; estas
   dos últimas también se añaden a las respuestas exitosas. El cliente
   ya traduce `retryAfter` a un mensaje legible ("Inténtalo en ~X h").

## Alternativas consideradas

- **`@upstash/redis` (SDK oficial)**: rechazado — un cliente de ~30
  líneas no justifica una dependencia; el REST es un `POST`.
- **Vercel KV**: es Upstash por debajo, pero añade un producto y un plan
  al despliegue; el REST directo es portable al contenedor (ADR-0004).
- **Solo almacén en memoria**: rechazado — no funciona entre
  invocaciones serverless (contador por instancia = límite inútil).
- **Redis local en `docker compose`**: rechazado — exigiría un servicio
  más y una cuenta; el fallback en memoria cubre la demo.
- **Ventana deslizante (con Lua en Redis)**: rechazado — precisión que
  no aporta a 30/día y añade scripts difíciles de revisar.
- **Fail-closed**: rechazado — un fallo de Upstash dejaría el asistente
  inutilizado para todos los usuarios.
- **Hashear la IP (SHA-256)**: diferido — los contadores viven menos de
  24 h (TTL), por lo que se aplica minimización de datos; se revisa si
  algún día se persiste más tiempo.

## Consecuencias

- ✔ Producción protegida sin estado local; la demo y Docker corren sin
  cuentas (y `RATE_LIMIT_PER_DAY=0` lo desactiva para desarrollo).
- ✔ Cero dependencias nuevas: el almacén es `fetch` + `Map`.
- ✔ El contrato `RateLimitStore` permite cambiar de backend (Vercel KV,
  DynamoDB) sin tocar el handler.
- ✘ Ventana fija: al cruzar la medianoche UTC el cupo se renueva de
  golpe (aceptable para este caso).
- ✘ `x-forwarded-for` es spoofable si el cliente lo forja y el proxy lo
  concatena; en Vercel la plataforma fija la cabecera. Se acepta: el
  techo de costo real sigue siendo el free tier + R7.
- ✘ El almacén en memoria no sobrevive reinicios (en local el cupo se
  restablece al reiniciar `pnpm dev`) — comportamiento aceptado.
