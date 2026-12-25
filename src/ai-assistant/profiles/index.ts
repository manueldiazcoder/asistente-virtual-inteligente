/**
 * Fachada del cliente: el registro de perfiles más el perfil activo de
 * esta sesión.
 *
 * El perfil activo es un estado mutable —el selector de perfiles lo
 * cambia en runtime—: el valor inicial sale de VITE_ACTIVE_PROFILE
 * (por defecto "calima") y los suscriptores se enteran del cambio.
 *
 * Este archivo lee import.meta.env y usa React, por eso solo debe
 * importarlo el bundle del navegador: el servidor usa
 * profiles/registry.ts.
 */

import { useSyncExternalStore } from "react";
import type { AssistantProfile } from "../domain/models.ts";
import { getProfile, profiles } from "./registry.ts";

export { getProfile, profiles };

/** Suscriptores avisados cuando cambia el perfil activo. */
const listeners = new Set<() => void>();

/** Id del perfil activo en esta sesión. */
let activeId: string = import.meta.env.VITE_ACTIVE_PROFILE || "calima";

// Falla ruidoso al arrancar si la env var apunta a un perfil inexistente.
getProfile(activeId);

/** Perfil activo de esta sesión (lee el valor actual, no una foto). */
export const getActiveProfile = (): AssistantProfile => getProfile(activeId);

/** Id del perfil activo, p. ej. para enviarlo al endpoint. */
export const getActiveProfileId = (): string => activeId;

/**
 * Cambia el perfil activo y avisa a los suscriptores. Lanza si el id no
 * existe: un error de configuración debe verse, no quedarse silencioso.
 */
export const setActiveProfile = (id: string): void => {
  if (id === activeId) return;
  getProfile(id); // valida antes de mutar
  activeId = id;
  for (const notify of listeners) notify();
};

/** Suscripción al cambio de perfil (la usa el hook y los tests). */
export const subscribeActiveProfile = (onChange: () => void): (() => void) => {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
};

/**
 * Hook React con el perfil activo: re-renderiza en cada cambio. El
 * snapshot es estable porque los perfiles son objetos del registro
 * (mismo id = misma referencia), exigiendo useSyncExternalStore.
 */
export const useActiveProfile = (): AssistantProfile =>
  useSyncExternalStore(subscribeActiveProfile, getActiveProfile);
