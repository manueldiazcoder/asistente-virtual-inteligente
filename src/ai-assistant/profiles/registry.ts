/**
 * Registro de perfiles: el único punto donde se declaran los asistentes
 * disponibles.
 *
 * Este módulo es seguro importarlo desde el servidor (no lee
 * import.meta.env): el cliente pasa por profiles/index.ts, que añade el
 * perfil activo de la sesión.
 *
 * Para agregar un asistente nuevo: crea el archivo de perfil y añádelo
 * aquí (ver guía "Crear un nuevo asistente" en el README).
 */

import type { AssistantProfile } from "../domain/models.ts";
import { calima } from "./calima.ts";
import { generic } from "./generic.ts";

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
