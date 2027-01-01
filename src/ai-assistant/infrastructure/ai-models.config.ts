/**
 * ==============================================================================
 * CATÁLOGO DE MODELOS — ARCHIVO PARA LOS DEVS (aquí se añaden alternativas).
 * ==============================================================================
 *
 * Alibaba (Model Studio) rota su catálogo: retira modelos, redirige IDs
 * viejos y mueve la cuota free entre modelos. Este archivo es la **lista
 * viva de alternativas** de cada proveedor: cuando aparezca un modelo nuevo
 * con vida útil amplia, se añade una entrada aquí y ya queda disponible como
 * reserva.
 *
 * Cadena de mando (de menor a mayor precedencia):
 *
 *   1. .env → AI_MODELS="modelo1,modelo2"   ← CAMBIAR EL MODELO ACTIVO (1 línea)
 *   2. Este catálogo (orden declarado, excluyendo `retired: true`)
 *   3. Registro en ai-models.ts (último recurso si falta todo)
 *
 * Los modelos con `retired: true` quedan como referencia histórica y NO
 * entran en la cadena: sirven para no reintentar algo que ya se sabe caído.
 *
 * Campos:
 *   - id:      identificador tal cual lo exige la API del proveedor.
 *   - expires: fecha en que la cuota free DE ESTA CUENTA agota para el
 *              modelo (se lee en la consola de Model Studio → Free quota).
 *              La regla general del proveedor: 90 días desde la activación
 *              de Model Studio, el release del modelo o la aprobación de la
 *              app (lo que sea posterior), solo en Singapur.
 *   - retired: true = fuera de servicio para esta cuenta; no se usará.
 *   - notes:   contexto (por qué está aquí, cuándo se verificó en vivo).
 *
 * Cómo verificar en vivo (copia la línea con tu key):
 *   curl -sS "$ALIBABA_BASE_URL/chat/completions" \
 *     -H "Authorization: Bearer $ALIBABA_API_KEY" \
 *     -H "Content-Type: application/json" \
 *     -d '{"model":"ID-A-PROBAR","messages":[{"role":"user","content":"OK"}],
 *          "max_tokens":10,"enable_thinking":false}'
 *   → 200 = viva | 403 insufficient_quota = sin cuota | 404 = fuera de catálogo
 */

export interface CatalogModel {
  readonly id: string;
  /** Cuota free de esta cuenta para el modelo (AAAA-MM-DD), si se conoce. */
  readonly expires?: string;
  /** true = fuera de servicio para esta cuenta; queda como referencia y no entra en la cadena. */
  readonly retired?: boolean;
  readonly notes?: string;
}

export interface CatalogProvider {
  /** Dónde mirar los identificadores vigentes. */
  readonly docsUrl: string;
  /** Última fecha en que este catálogo se contrastó con la consola/documentación. */
  readonly lastVerified: string;
  readonly models: readonly CatalogModel[];
}

/**
 * Catálogo por proveedor. Solo `alibaba` está vivo en este proyecto
 * (ADR-0007); los demás proveedores documentados en ai-models.ts se
 * mantienen como registro de referencia.
 */
export const MODEL_CATALOG: Record<string, CatalogProvider> = {
  alibaba: {
    docsUrl: "https://www.alibabacloud.com/help/en/model-studio/model-pricing",
    lastVerified: "2027-01-01",
    models: [
      {
        id: "qwen4-35b-a3b",
        expires: "2027-03-04",
        notes:
          "Preferido actual. Verificado en vivo el 2027-01-01 con la key del " +
          "proyecto: HTTP 200. ~62 días de cuota free restantes según la " +
          "consola de Model Studio (Free quota).",
      },
      {
        id: "qwen3.8-flash",
        expires: "2027-03-04",
        notes:
          "Reserva 1. Verificado en vivo el 2027-01-01: HTTP 200. Cuota " +
          "free declarada en la doc (release 2026-12-04, 90 días) — la fecha " +
          "es estimada por release; confirmar en la consola.",
      },
      {
        id: "qwen4-max",
        notes:
          "Reserva 2. Verificado en vivo el 2027-01-01: HTTP 200. Free quota " +
          "1M tokens en Singapur; sin fecha de expiración confirmada — leer " +
          "en la consola al añadirlo a la cadena activa.",
      },
      {
        id: "qwen3.5-flash",
        retired: true,
        notes:
          "RESERVADO: cuota free agotada (HTTP 403 insufficient_quota) el " +
          "2027-01-01. Era la reserva hasta esa fecha; no gastar intentos.",
      },
      {
        id: "deepseek-v4-flash-0731",
        retired: true,
        notes:
          "Fuera de servicio para esta cuenta: HTTP 403 insufficient_quota " +
          "el 2027-01-01 (además de la retirada de catálogo reportada en " +
          "enero 2027). Era el modelo principal hasta esa fecha; se deja " +
          "como referencia para no reintentarlo.",
      },
      {
        id: "deepseek-v4.1-flash",
        retired: true,
        notes:
          "Cuota free agotada (HTTP 403) el 2027-01-01 — candidato a " +
          "reserva solo si se le asigna cuota nueva en la consola.",
      },
    ],
  },
};
