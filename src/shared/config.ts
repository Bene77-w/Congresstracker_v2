import { z } from "zod";

/** Einstellungen, die Dashboard und Jobs aus der Umgebung lesen. */
export interface Config {
  /** Wurzel aller Daten: Daten-Repo-Klon, congress-legislators-Klon, Lesekopie, Nutzerdaten. */
  dataRoot: string;
  /** Feste Nutzerkennung von Release 1; eine spätere Anmeldung setzt sie je Anfrage. */
  userId: string;
  port: number;
  /** Verzeichnis der gebauten SPA. */
  webRoot: string;
  /** Laufendes Image, im Image beim Bauen gesetzt. */
  image: { tag: string; sha: string };
  /** Git-Remote von congress-legislators für das Profil-Update. */
  legislators: string;
}

const envSchema = z.object({
  CT_DATA_ROOT: z.string().min(1),
  CT_USER_ID: z.string().min(1),
  CT_PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  CT_WEB_ROOT: z.string().min(1).default("dist/web"),
  CT_IMAGE_TAG: z.string().min(1).default("lokal"),
  CT_GIT_SHA: z.string().min(1).default("unbekannt"),
  CT_LEGISLATORS_REMOTE: z
    .string()
    .min(1)
    .default("https://github.com/unitedstates/congress-legislators.git"),
});

/** Liest die Konfiguration; wirft bei fehlenden oder ungültigen Werten mit allen Problemen auf einmal. */
export function readConfig(env: Record<string, string | undefined>): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
    throw new Error(`Ungültige Konfiguration:\n${problems.join("\n")}`);
  }
  const { CT_DATA_ROOT, CT_USER_ID, CT_PORT, CT_WEB_ROOT, CT_IMAGE_TAG, CT_GIT_SHA, CT_LEGISLATORS_REMOTE } =
    result.data;
  return {
    dataRoot: CT_DATA_ROOT,
    userId: CT_USER_ID,
    port: CT_PORT,
    webRoot: CT_WEB_ROOT,
    image: { tag: CT_IMAGE_TAG, sha: CT_GIT_SHA },
    legislators: CT_LEGISLATORS_REMOTE,
  };
}
