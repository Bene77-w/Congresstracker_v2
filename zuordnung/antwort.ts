// Antwort eines Sprachmodells: ihr Format und die automatische Prüfung.
import { z } from "zod";
import type { Einheit, Paket } from "./auftrag.ts";

export const MAX_INDUSTRIES = 5;
/** Ab dieser Zahl muss das Modell begründen, warum es so viele sind. */
export const VIELE_INDUSTRIES = 3;
const MIN_ZITAT = 10;

export interface Zuordnung {
  industry: string;
  /** `null` nur bei Jev, das keine Texte liefert. */
  begruendung: string | null;
  zitat: string | null;
  /** Quelle des Zitats; `null`, wenn die Eingabe keine nennt. */
  url: string | null;
  /** Nur bei Jev. */
  wahrscheinlichkeit?: number;
}
export interface Ergebnis {
  code: string;
  zuordnungen: Zuordnung[];
  grund: string | null;
  unsicher: string | null;
}

const antwort = z.object({
  ausschuesse: z.array(
    z.object({
      code: z.string(),
      zuordnungen: z.array(z.object({ industry: z.string(), begruendung: z.string(), zitat: z.string() })),
      grund: z.string().nullable(),
      unsicher: z.string().nullable(),
    }),
  ),
});

/** JSON-Schema für Programme, die ihre Ausgabe daran binden können. */
export const { $schema: _, ...ANTWORT_SCHEMA } = z.toJSONSchema(antwort, { target: "draft-7" });

const glatt = (text: string) =>
  text
    .replaceAll(/[„“”«»]/g, '"')
    .replaceAll(/[‘’]/g, "'")
    .replaceAll(/\s+/g, " ")
    .trim()
    .replace(/^"|"$/g, "");

/** Alle zitierbaren Stellen eines Ausschusses mit ihrer Quelle. */
const stellen = (e: Einheit) => [
  { text: e.text, url: e.url },
  ...(e.vorgaenge ?? []).flatMap((v) => [
    ...v.belege.flatMap((b) => [b.zitat, b.inhalt].map((text) => ({ text, url: b.url }))),
    ...[v.titel, v.stand, v.wirkung].map((text) => ({ text, url: v.belege[0]?.url ?? null })),
  ]),
];

const leer = (text: string | null) => !text?.trim();

export type Pruefung = { ergebnis: Ergebnis[] } | { fehler: string[] };

/** Prüft eine Antwort gegen ihr Paket. Die Quelle eines Zitats bestimmt die Fundstelle, nicht das Modell. */
export function pruefe(roh: unknown, paket: Paket): Pruefung {
  const gelesen = antwort.safeParse(roh);
  if (!gelesen.success) return { fehler: [`Falsches Format: ${z.prettifyError(gelesen.error)}`] };
  const { ausschuesse } = gelesen.data;
  const fehler: string[] = [];

  const erwartet = new Map(paket.einheiten.map((e) => [e.code, e]));
  const codes = ausschuesse.map((a) => a.code);
  for (const code of erwartet.keys()) if (!codes.includes(code)) fehler.push(`${code} fehlt`);
  for (const [i, code] of codes.entries()) {
    if (!erwartet.has(code)) fehler.push(`${code} gehört nicht zum Auftrag`);
    else if (codes.indexOf(code) !== i) fehler.push(`${code} kommt doppelt vor`);
  }

  const ergebnis = ausschuesse.map(({ code, zuordnungen, grund, unsicher }): Ergebnis => {
    const einheit = erwartet.get(code);
    const namen = zuordnungen.map((z) => z.industry);
    if (namen.length > MAX_INDUSTRIES)
      fehler.push(`${code}: ${namen.length} Industries, erlaubt sind ${MAX_INDUSTRIES}`);
    if (new Set(namen).size !== namen.length) fehler.push(`${code}: eine Industry steht doppelt`);
    if (leer(grund) && namen.length === 0) fehler.push(`${code}: grund fehlt, obwohl keine Industry passt`);
    if (leer(grund) && namen.length >= VIELE_INDUSTRIES)
      fehler.push(`${code}: grund fehlt bei ${namen.length} Industries`);
    const quellen = [einheit, paket.kontext].flatMap((e) => (e ? stellen(e) : []));
    return {
      code,
      zuordnungen: zuordnungen.map(({ industry, begruendung, zitat }) => {
        if (!paket.industries.includes(industry))
          fehler.push(`${code}: „${industry}“ steht nicht in der Liste der Industries`);
        if (leer(begruendung)) fehler.push(`${code}: Begründung für ${industry} fehlt`);
        const gesucht = glatt(zitat);
        const fund =
          gesucht.length >= MIN_ZITAT ? quellen.find((q) => q.text && glatt(q.text).includes(gesucht)) : null;
        if (!fund)
          fehler.push(`${code}: Zitat für ${industry} steht nicht wörtlich in den Texten: „${zitat}“`);
        return { industry, begruendung, zitat, url: fund?.url ?? null };
      }),
      grund: leer(grund) ? null : grund,
      unsicher: leer(unsicher) ? null : unsicher,
    };
  });
  return fehler.length ? { fehler } : { ergebnis };
}
