/**
 * Tests del registro central de modelos.
 *
 * Protegen el fallo que motivó este archivo: un proveedor retira el modelo
 * hardcodeado y el asistente deja de funcionar sin aviso. Cubren también la
 * resolución en tres niveles (variable de entorno → catálogo → registro).
 */

import { describe, it, expect } from "vitest";
import {
  AI_MODELS,
  getModelCandidates,
  getRetiredModelIds,
  isModelNotFoundError,
  buildModelErrorMessage,
  type RealProviderId,
} from "../ai-models.ts";
import { MODEL_CATALOG } from "../ai-models.config.ts";

const PROVIDERS: RealProviderId[] = ["openai", "claude", "gemini", "alibaba"];

describe("registro de modelos", () => {
  it("cada proveedor declara modelo preferido y reservas, ninguno vacío", () => {
    // Un solo test que recorre los tres: repetir la misma afirmación por
    // proveedor solo infla el conteo sin añadir cobertura.
    for (const provider of PROVIDERS) {
      const { primary, fallbacks } = AI_MODELS[provider];

      expect(primary.trim().length).toBeGreaterThan(0);
      // Guardia contra el bug original: un ID vencido no es un placeholder.
      expect(primary).not.toMatch(/TODO|FIXME|placeholder/i);
      expect(fallbacks.length).toBeGreaterThan(0);

      // La cadena de intentos empieza por el preferido y no se repite.
      // Entorno vacío explícito: el resultado no debe depender de si quien
      // corre los tests hizo `source .env` en su shell.
      const candidates = getModelCandidates(provider, {});
      expect(candidates[0]).toBe(primary);
      expect(new Set(candidates).size).toBe(candidates.length);
    }
  });

  it("reconoce los errores de modelo de las tres APIs", () => {
    // Mensajes reales que devuelven OpenAI, Anthropic y Gemini cuando el
    // modelo ya no existe o la cuenta no tiene acceso a él.
    const MODEL_ERRORS = [
      "The model `gpt-4-turbo` does not exist or you do not have access to it.",
      "model_not_found",
      "model: claude-3-5-sonnet-20241022 does not exist",
      "NOT_FOUND: models/gemini-2.0-flash is not found for API version v1beta",
      // Texto literal de Google en vivo (2026-12-27) al invocar un modelo
      // retirado para cuentas nuevas.
      "This model models/gemini-2.5-flash is no longer available to new users. Please update your code to use models/gemini-3.5-flash-lite for the latest features and improvements.",
      "The model `x` is unsupported",
      // Texto literal de Alibaba DashScope en vivo (2026-12-27) con un ID
      // inexistente: "Model not exist." — sin este patrón la reserva no
      // saltaba y el 502 salía sin intentar el siguiente modelo.
      "Model not exist.",
    ];

    for (const message of MODEL_ERRORS) {
      expect(isModelNotFoundError(new Error(message))).toBe(true);
    }
  });

  it("no confunde un error de clave o de cuota con un error de modelo", () => {
    // Frontera de decisión: si un fallo de clave se tratara como de modelo,
    // el sistema cambiaría de modelo sin motivo y escondería el problema real.
    const NOT_MODEL_ERRORS = [
      "Incorrect API key provided",
      // Texto literal de DashScope en vivo (2026-12-27) con una key de
      // otra región: es error de credencial, no de modelo — debe salir
      // de inmediato sin gastar la cadena de reservas.
      "Invalid API-key provided. For details, see: https://www.alibabacloud.com/help/en/model-studio/error-code#apikey-error",
      "Insufficient quota",
      "Rate limit reached",
      "fetch failed",
    ];

    for (const message of NOT_MODEL_ERRORS) {
      expect(isModelNotFoundError(new Error(message))).toBe(false);
    }
  });

  it("el error de agotar reservas indica dónde cambiar el modelo", () => {
    const message = buildModelErrorMessage(
      "claude",
      ["claude-sonnet-5-5", "claude-sonnet-4-5"],
      new Error("model does not exist")
    );

    // Qué falló y qué se intentó.
    expect(message).toContain("Anthropic Claude");
    expect(message).toContain("claude-sonnet-5-5, claude-sonnet-4-5");

    // Un solo sitio para cambiar la cadena: la variable de entorno.
    expect(message).toContain('AI_MODELS="modelo-nuevo,modelos-reserva"');

    // Dónde documentar la alternativa con su expiración.
    expect(message).toContain("ai-models.config.ts");

    // Dónde mirar los IDs vigentes.
    expect(message).toContain(AI_MODELS.claude.docsUrl);
  });
});

describe("cadena de modelos: resolución en tres niveles", () => {
  it("AI_MODELS en el entorno manda: cambia la cadena sin tocar código", () => {
    const chain = getModelCandidates("alibaba", {
      AI_MODELS: "  modelo-nuevo , modelo-reserva  ,  ",
    });

    // Orden respetado, espacios recortados y vacíos descartados.
    expect(chain).toEqual(["modelo-nuevo", "modelo-reserva"]);
  });

  it("sin la variable, usa el catálogo y excluye los retirados", () => {
    const chain = getModelCandidates("alibaba", {});
    const retired = MODEL_CATALOG.alibaba.models
      .filter((model) => model.retired)
      .map((model) => model.id);

    // Lo activo entra; lo retirado (p. ej. un modelo ya fuera de catálogo)
    // no debe gastar un intento.
    expect(chain.length).toBeGreaterThan(0);
    expect(chain).toContain("qwen4-35b-a3b");
    for (const id of retired) {
      expect(chain).not.toContain(id);
    }
  });

  it("el catálogo documenta expiración y coincide con el registro de código", () => {
    const active = MODEL_CATALOG.alibaba.models.filter(
      (model) => !model.retired
    );

    expect(active.length).toBeGreaterThan(0);
    // Si divergieran, la cadena y el mensaje de error dirían cosas distintas.
    expect(active[0].id).toBe(AI_MODELS.alibaba.primary);
    // La rotación de catálogo es el riesgo que motivó este archivo: el
    // preferido debe venir con su fecha de expiración documentada.
    expect(active[0].expires).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("si falta todo, cae en el registro en código (último recurso)", () => {
    // Proveedor sin entrada en el catálogo → registro documentado.
    const chain = getModelCandidates("openai", {});
    expect(chain[0]).toBe(AI_MODELS.openai.primary);
  });

  it("los retired quedan fuera de la cadena y del rescate (nivel 4)", () => {
    const retired = getRetiredModelIds("alibaba");
    expect(retired.length).toBeGreaterThan(0);

    const chain = getModelCandidates("alibaba", {});
    for (const id of retired) {
      // Ni en la cadena normal ni en la lista que el nivel 4 excluye
      // de sus sondas: un modelo retirado no gasta intentos.
      expect(chain).not.toContain(id);
    }
    // El propio catálogo confirma la marca `retired` de cada uno.
    const catalogRetired = MODEL_CATALOG.alibaba.models
      .filter((model) => model.retired)
      .map((model) => model.id);
    expect(retired).toEqual(catalogRetired);
  });
});
