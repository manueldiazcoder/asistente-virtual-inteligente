import {
  profiles,
  setActiveProfile,
  useActiveProfile,
} from "../../profiles/index.ts";

/**
 * Selector de perfiles en runtime (P1, pregunta #3 del PRD).
 *
 * Cambia el perfil activo y con él la identidad de toda la app: la UI
 * re-renderiza desde el store y el siguiente mensaje viaja con el nuevo
 * profileId (el servidor aplica su system prompt). No toca domain,
 * application ni presentation: todo pasa por profiles/index.ts
 * (ADR-0002).
 *
 * Es un <select> nativo: accesible de serie (teclado, lector de
 * pantalla) y sin dependencias de UI.
 */
export default function ProfileSwitcher({ className = "" }: { className?: string }) {
  const profile = useActiveProfile();

  return (
    <select
      aria-label="Perfil activo"
      title="Cambiar de asistente"
      value={profile.id}
      onChange={(event) => setActiveProfile(event.target.value)}
      className={`cursor-pointer rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-sm font-semibold text-gray-800 shadow-sm outline-none transition-colors hover:border-blue-300 focus:border-blue-500 ${className}`}
    >
      {Object.values(profiles).map((option) => (
        <option key={option.id} value={option.id}>
          {option.name}
        </option>
      ))}
    </select>
  );
}
