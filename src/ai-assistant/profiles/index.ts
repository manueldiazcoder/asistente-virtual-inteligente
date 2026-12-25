/**
 * Fachada del cliente: el registro de perfiles más el perfil activo de
 * esta sesión (VITE_ACTIVE_PROFILE, por defecto "calima").
 *
 * Este archivo lee import.meta.env y por eso solo debe importarlo el
 * bundle del navegador: el servidor usa profiles/registry.ts.
 */

import type { AssistantProfile } from "../domain/models.ts";
import { getProfile, profiles } from "./registry.ts";

export { getProfile, profiles };

/** Perfil activo de esta sesión. */
export const activeProfile: AssistantProfile = getProfile(
  import.meta.env.VITE_ACTIVE_PROFILE || "calima"
);
