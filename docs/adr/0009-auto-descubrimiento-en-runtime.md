# ADR-0009: Auto-descubrimiento de modelos en runtime (nivel 4)

- **Estado**: Aceptado
- **Fecha**: 2027-01-01
- **Contexto**: rotación de catálogo y cuotas free por modelo en Alibaba Model Studio; el ADR-0008 automatizó el cambio de cadena pero seguía pidiendo a un humano que encontrara el modelo vivo siguiente
- **Decisión**: cuando la cadena completa se agota (modelos retirados, colgados o sin cuota), el handler consulta `GET /models` con la misma API key, filtra candidatos de texto y sondea hasta 3 hasta encontrar uno con cuota viva, que usa en la misma petición. Apagable con `AI_DISCOVERY=off`.
- **Consecuencias**: la demo sobrevive a rotaciones de catálogo sin intervención humana; el coste del rescate son ~30 tokens de sonda y latencia adicional solo en el caso de fallo total.

## Contexto

El [ADR-0008](0008-cadena-configurable-con-catalogo.md) dio a la cadena
tres niveles de configuración, pero la *búsqueda* del modelo vivo seguía
siendo manual: el 2027-01-01 hubo que listar `/models`, descartar los de
no-texto e invocar candidato por candidato para descubrir que
`deepseek-v4-flash-0731` y `qwen3.5-flash` habían agotado su cuota (403)
mientras `qwen4-35b-a3b`, `qwen3.8-flash` y `qwen4-max` respondían 200.

Además, la cuota free de Model Studio es **por modelo** (1M de tokens
cada uno), no por cuenta: un modelo sin cuota no implica que la reserva
esté sin cuota. Por eso el handler ahora también baja de reserva ante un
403 de cuota — comportamiento que antes salía como 429 inmediato.

## Decisión

**Nivel 4 de la cadena de rescate** (`model-discovery.ts`), que se activa
solo cuando los niveles 1-3 se agotan:

1. `GET /models` con la misma key → catálogo vivo de la cuenta.
2. Filtro de candidatos: solo chat de texto (sin embeddings, audio,
   imagen, visión, realtime, omni…), sin los ya intentados en la cadena
   actual y sin los `retired` del catálogo local.
3. Orden: familias preferidas primero (`qwen4-*` → `qwen3.8*` →
   `deepseek-v4.1*` → `glm-5*` → `kimi*`), verificadas en vivo ese día.
4. Sonda barata por candidato: `POST /chat/completions` de 10 tokens con
   timeout de 15 s. Máximo `MAX_PROBES` (3) sondas por descubrimiento.
   **La sonda es imprescindible**: aparecer en `/models` no garantiza
   cuota (el ID retirado siguió apareciendo en la lista con 403).
5. El primer modelo que responda 200 se usa para la petición real, con
   cabeceras `X-Assistant-Discovered: true` y `X-Assistant-Model: <id>`.
6. Caché en memoria por 10 minutos: el modelo vivo encontrado se reutiliza
   sin volver a listar ni a sondear (una sola sonda de validación).

Apagado explícito: `AI_DISCOVERY=off` (vacío o no reconocido = activado;
apagar debe ser una decisión, no un olvido).

## Consecuencias

- **Cero intervención humana ante rotaciones**: si Alibaba retira o
  agota todos los modelos de la cadena, la siguiente petición encuentra
  un vivo sola.
- **Coste acotado y solo en fallo**: en el caso normal no se ejecuta
  nada; en el rescate, ~30 tokens de sonda + una lista de IDs.
- **El rescate no es un bucle**: si el modelo descubierto también falla,
  se responde el error correspondiente (429/502) sin re-consultar.
- **Telemetría**: `X-Assistant-Model` informa en producción qué modelo
  contestó (el de la cadena o el descubierto) sin mirar logs del proveedor.
- El comportamiento de cuota cambió documentadamente: un 403 de cuota ya
  no rinde la petición de inmediato, baja a la reserva (la cuota es por
  modelo); solo si toda la cadena queda sin cuota responde 429.

## Evidencia de verificación (2027-01-01)

| Prueba | Resultado |
|---|---|
| `GET /models` con la key del proyecto | lista de ~40 IDs parseada |
| Sonda real `qwen3.8-flash` / `qwen4-max` | `200` (con cuota) |
| Sonda real `deepseek-v4-flash-0731` / `qwen3.5-flash` | `403 insufficient_quota` |
| Cadena rota + discovery (bundle real) | `200` + `X-Assistant-Discovered: true` |
| `AI_DISCOVERY=off` | `502` sin consultar `/models` |
| `pnpm test` | 71 tests en verde |
