/**
 * Registro de perfiles: el único punto donde se declaran los asistentes
 * disponibles. Para agregar uno nuevo: crea el archivo de perfil y añádelo
 * aquí (ver guía "Crear un nuevo asistente" en el README).
 */

import type { AssistantProfile } from "../domain/models";
import { calima } from "./calima";
import { generic } from "./generic";

export const profiles: Record<string, AssistantProfile> = {
  calima,
  generic,
};

/** Devuelve un perfil por id, con un error claro si no existe. */
export function getProfile(id: string): AssistantProfile {
  const profile = profiles[id];
  if (!profile) {
    throw new Error(
      `Perfil desconocido: "${id}". Perfiles disponibles: ${Object.keys(
        profiles
      ).join(", ")}.`
    );
  }
  return profile;
}

/** Perfil activo de esta sesión: VITE_ACTIVE_PROFILE, por defecto "calima". */
export const activeProfile: AssistantProfile = getProfile(
  import.meta.env.VITE_ACTIVE_PROFILE || "calima"
);
