/**
 * Tests del store del perfil activo (P1, pregunta #3 del PRD): el
 * estado mutable que alimenta al selector de perfiles — valor inicial,
 * suscripción, validación de ids y garantía de no mutar ante errores.
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import {
  getActiveProfile,
  getActiveProfileId,
  setActiveProfile,
  subscribeActiveProfile,
  profiles,
} from "../index.ts";

afterEach(() => {
  // El store vive entre tests del archivo: se restaura el default.
  setActiveProfile("calima");
});

describe("perfil activo (store del cliente)", () => {
  it("arranca en el perfil por defecto (VITE_ACTIVE_PROFILE o calima)", () => {
    expect(getActiveProfileId()).toBe("calima");
    expect(getActiveProfile().id).toBe("calima");
  });

  it("setActiveProfile cambia el valor y avisa a los suscriptores", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeActiveProfile(listener);

    setActiveProfile("generic");

    expect(getActiveProfileId()).toBe("generic");
    expect(getActiveProfile().name).toBe("Asistente Base");
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it("elegir el perfil ya activo no emite (evita re-renders inútiles)", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeActiveProfile(listener);

    setActiveProfile("calima"); // ya es el activo

    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });

  it("un id desconocido lanza y deja el perfil anterior intacto", () => {
    expect(() => setActiveProfile("no-existe")).toThrow(/no-existe/);
    // La validación ocurre antes de mutar: nada quedó a medias.
    expect(getActiveProfileId()).toBe("calima");
  });

  it("el suscriptor deja de enterarse al cancelar la suscripción", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeActiveProfile(listener);
    unsubscribe();

    setActiveProfile("generic");

    expect(listener).not.toHaveBeenCalled();
  });

  it("todos los perfiles del registro son seleccionables", () => {
    for (const id of Object.keys(profiles)) {
      expect(() => setActiveProfile(id)).not.toThrow();
      expect(getActiveProfileId()).toBe(id);
    }
  });
});
