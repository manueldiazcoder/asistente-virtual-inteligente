// @vitest-environment jsdom
/**
 * Tests del selector de perfiles (P1): lista los perfiles del registro
 * y al cambiarlo actualiza el store — de ahí sale la re-renderización
 * de la UI y el profileId del siguiente mensaje al servidor.
 */

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import ProfileSwitcher from "../ProfileSwitcher.tsx";
import {
  getActiveProfileId,
  profiles,
  setActiveProfile,
} from "../../../profiles/index.ts";

/** Id del perfil por defecto, capturado antes de que ningún test cambie el store. */
const DEFAULT_PROFILE_ID = getActiveProfileId();

afterEach(() => {
  // Sin globals de Vitest, RTL no auto-limpia: sin esto el segundo
  // test encontraría dos selects en el DOM.
  cleanup();
  setActiveProfile(DEFAULT_PROFILE_ID);
});

describe("ProfileSwitcher", () => {
  it("lista todos los perfiles registrados y muestra el activo", () => {
    render(<ProfileSwitcher />);

    const select = screen.getByLabelText(
      "Perfil activo"
    ) as HTMLSelectElement;

    expect(select.value).toBe(DEFAULT_PROFILE_ID);
    expect(Array.from(select.options).map((option) => option.value)).toEqual(
      Object.keys(profiles)
    );
  });

  it("cambiar la selección cambia el perfil activo y la UI lo refleja", () => {
    render(<ProfileSwitcher />);

    const select = screen.getByLabelText(
      "Perfil activo"
    ) as HTMLSelectElement;
    fireEvent.change(select, { target: { value: "generic" } });

    // El store avanzó…
    expect(getActiveProfileId()).toBe("generic");
    // …y el select re-renderizó con el valor nuevo (useSyncExternalStore).
    expect(select.value).toBe("generic");
  });
});
