/**
 * ==============================================================================
 * MANTENIMIENTO: auditoría manual de modelos — `pnpm models:discover`
 * ==============================================================================
 *
 * El complemento PREVENTIVO del nivel 4 (ADR-0009): en vez de esperar a
 * que toda la cadena se agote y dispare el rescate en runtime, este
 * comando corre a mano (o en un cron) y muestra el estado real de todos
 * los modelos de chat de texto disponibles para la key:
 *
 *   - veredicto por modelo: viva / sin cuota / fuera de catálogo
 *   - cuáles de la cadena AI_MODELS actual están rotas
 *   - sugerencia de cadena con las vivas ordenadas por familia
 *
 * Sale con código1 si la cadena actual tiene modelos caídos: sirve para
 * programarlo como alarma (`pnpm models:discover || notify`).
 *
 * Uso:
 *   pnpm models:discover         → cadena actual +15 mejores candidatos
 *   pnpm models:discover --all   → los67 modelos de texto completos
 *   pnpm models:discover --dry   → solo lista /models, sin sondas
 *
 * No toca la red salvo para /models y las sondas de10 tokens; no
 * modifica archivos: la cadena se cambia a mano en .env (ADR-0008).
 */

import { readFileSync } from "node:fs";
import {
  auditModelCatalog,
  listModelIds,
  probeModel,
  rankDiscoveryCandidates,
  DEFAULT_BASE_URL,
  PROBE_TIMEOUT_MS,
  type AuditEntry,
} from "../src/ai-assistant/infrastructure/model-discovery.ts";
import {
  getModelCandidates,
  getRetiredModelIds,
} from "../src/ai-assistant/infrastructure/ai-models.ts";

/**
 * Carga el .env del proyecto CON precedencia sobre el entorno.
 *
 * Por qué no basta `node --env-file`: Node no sobreescribe variables ya
 * exportadas en el shell (verificado en vivo el2027-01-01: la sesión
 * del devcontainer exportaba una key vieja que daba401 mientras la del
 * .env funcionaba). Este proyecto se configura en .env (docker compose
 * y vite lo leen así), así que aquí el .env manda. Sin archivo: sigue
 * el entorno.
 */
const loadDotEnv = (): void => {
  try {
    const raw = readFileSync(new URL("../.env", import.meta.url), "utf8");
    for (const line of raw.split("\n")) {
      const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
      if (!match) continue;
      const [, key, value] = match;
      if (value.length > 0) {
        process.env[key] = value.replace(/^(["'])(.*)\1$/, "$2");
      }
    }
  } catch {
    // Sin .env: el entorno del shell es la única fuente.
  }
};
loadDotEnv();

/** Candidatos sondeados por defecto: el ranking ya empieza por los ideales. */
const DEFAULT_AUDIT_LIMIT = 15;

const useColor = process.stdout.isTTY === true;
const paint = (code: string, text: string): string =>
  useColor ? `\u001b[${code}m${text}\u001b[0m` : text;
const green = (t: string) => paint("32", t);
const red = (t: string) => paint("31", t);
const yellow = (t: string) => paint("33", t);
const bold = (t: string) => paint("1", t);
const dim = (t: string) => paint("2", t);

const VERDICT_LABEL: Record<AuditEntry["verdict"], string> = {
  alive: green("✅ viva"),
  "no-quota": red("❌ sin cuota"),
  gone: yellow("⚠️  fuera de catálogo"),
  failed: red("❓ no se pudo probar"),
};

/** Key enmascarada: solo los últimos4 caracteres (nunca la completa). */
const maskKey = (key: string): string =>
  key.length <= 4 ? "****" : `…${key.slice(-4)}`;

/** Conteo sin códigos ANSI para que la columna quede alineada con color. */
const stripAnsi = (text: string): string =>
  // eslint-disable-next-line no-control-regex -- los códigos SGR son literalmente \x1b[nm
  text.replace(/\u001b\[\d+m/g, "");

const pad = (text: string, width: number): string =>
  stripAnsi(text).length >= width
    ? text
    : text + " ".repeat(width - stripAnsi(text).length);

const main = async (): Promise<number> => {
  const apiKey = process.env.ALIBABA_API_KEY;
  if (!apiKey) {
    console.error(
      red("Falta ALIBABA_API_KEY.") +
        "\nCopia .env.example → .env y pon tu key de Model Studio, o expórtala antes de correr el comando."
    );
    return 1;
  }

  const baseURL = process.env.ALIBABA_BASE_URL || DEFAULT_BASE_URL;
  const chain = getModelCandidates("alibaba", { AI_MODELS: process.env.AI_MODELS });
  const retired = new Set(getRetiredModelIds("alibaba"));
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry");
  const auditAll = args.includes("--all");

  console.log("");
  console.log(bold("Auditoría de modelos — Alibaba Model Studio"));
  console.log(
    dim(
      `${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC · ${baseURL.replace("https://", "")} · key ${maskKey(apiKey)}`
    )
  );
  console.log("");

  // --dry: solo la lista del proveedor, sin gastar ni una sonda.
  if (dryRun) {
    const ids = await listModelIds(apiKey, baseURL);
    if (ids.length === 0) {
      console.error(red("No se pudo listar /models (¿key inválida o sin red?)."));
      return 1;
    }
    const text = rankDiscoveryCandidates(ids);
    console.log(`Catálogo vivo: ${ids.length} IDs · ${text.length} de chat de texto`);
    for (const id of text) console.log(`  ${id}`);
    return 0;
  }

  console.log(
    dim(
      auditAll
        ? "Sondeando TODOS los modelos de texto (puede tardar varios minutos)…"
        : `Sondeando la cadena y los ${DEFAULT_AUDIT_LIMIT} mejores candidatos (~1 minuto)…`
    )
  );
  console.log("");

  const entries = await auditModelCatalog({
    apiKey,
    baseURL,
    maxProbes: auditAll ? Number.POSITIVE_INFINITY : DEFAULT_AUDIT_LIMIT,
  });

  // La cadena actual se audita SIEMPRE, aunque algún ID raro (AI_MODELS
  // a medida) quede fuera del top por defecto: reportar "no está en la
  // tabla" sería mentir con un modelo que ni se sondeó.
  for (const id of chain) {
    if (entries.some((entry) => entry.id === id)) continue;
    const probe = await probeModel(id, {
      apiKey,
      baseURL,
      probeTimeoutMs: PROBE_TIMEOUT_MS,
      fetchImpl: fetch,
    });
    entries.push({ id, verdict: probe.verdict, status: probe.status });
  }

  // Tabla: ID | veredicto | HTTP | cuota free (release + 90d) | notas.
  const idWidth = Math.max(...entries.map((entry) => entry.id.length), 2);
  console.log(
    `  ${pad("MODELO", idWidth)}   VEREDICTO            HTTP   NOTAS`
  );
  for (const entry of entries) {
    const notes = [
      chain.includes(entry.id) ? bold("← cadena AI_MODELS") : "",
      retired.has(entry.id) ? dim("retired en catálogo") : "",
    ]
      .filter(Boolean)
      .join(" · ");
    console.log(
      `  ${pad(entry.id, idWidth)}   ${pad(VERDICT_LABEL[entry.verdict], 20)} ${pad(String(entry.status ?? "—"), 5)} ${notes}`
    );
  }

  // Resumen.
  const count = (verdict: AuditEntry["verdict"]) =>
    entries.filter((entry) => entry.verdict === verdict).length;
  console.log("");
  console.log(
    `  ${green(`vivas: ${count("alive")}`)} · ${red(`sin cuota: ${count("no-quota")}`)} · ${yellow(`fuera: ${count("gone")}`)} · ${red(`sin probar: ${count("failed")}`)}`
  );

  // Estado de la cadena actual: es lo que duele cuando expira un modelo.
  const chainAlive = chain.filter(
    (id) => entries.find((entry) => entry.id === id)?.verdict === "alive"
  );
  const chainBroken = chain.filter(
    (id) => !chainAlive.includes(id) && entries.some((entry) => entry.id === id)
  );
  const chainMissing = chain.filter(
    (id) => !entries.some((entry) => entry.id === id)
  );

  console.log("");
  if (chainBroken.length === 0 && chainMissing.length === 0) {
    console.log(green(`✔ La cadena actual (${chain.join(", ")}) está toda viva.`));
  } else {
    console.log(
      red(
        `✘ La cadena actual tiene problemas: ${[...chainBroken, ...chainMissing].join(", ")}`
      )
    );
    console.log(
      dim("  (esos modelos ya no responderán: el nivel 4 los rescata en runtime, pero conviene rearmar la cadena)")
    );
  }

  // Sugerencia: las primeras vivas en orden de familia preferida.
  const suggestion = rankDiscoveryCandidates(
    entries.filter((entry) => entry.verdict === "alive").map((entry) => entry.id)
  ).slice(0, 3);
  if (suggestion.length > 0) {
    console.log("");
    console.log(bold("  Sugerencia para .env / Vercel (Settings → Environment Variables):"));
    console.log(`  ${green(`AI_MODELS=${suggestion.join(",")}`)}`);
  }

  console.log("");
  console.log(
    dim(
      "Recuerda: la cuota free es1M de tokens por modelo y su duración VARÍA (hay modelos de90 días y otros de solo unos días)."
    )
  );
  console.log(
    dim("  La fecha EXACTA de expiración solo está en la consola de Model Studio → Free quota.")
  );
  console.log("");

  return chainBroken.length === 0 && chainMissing.length === 0 ? 0 : 1;
};

main().then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    console.error(red(`Fallo inesperado: ${String(error)}`));
    process.exitCode = 1;
  }
);
