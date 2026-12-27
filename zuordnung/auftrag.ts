// Zerlegt die Eingabe in Pakete, je Hauptausschuss eines, und schreibt den Auftrag dafür.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Industries, Jurisdiction, Recherche } from "./eingabe.ts";

const lies = (datei: string) => readFileSync(new URL(datei, import.meta.url), "utf8").trim();
export const REGEL = lies("regel.md");
export const AUSGABE = lies("ausgabe.md");

type Amtlich = Omit<Jurisdiction["ausschuesse"][number], "unterausschuesse">;
type Forschung = Recherche["ausschuesse"][number];
/** Ein Ausschuss mit allem, was über ihn vorliegt. */
export type Einheit = Amtlich & Partial<Omit<Forschung, "code">>;

export interface Paket {
  /** Code des Hauptausschusses. */
  code: string;
  name: string;
  einheiten: Einheit[];
  /** Der Hauptausschuss, wenn er Unterausschüsse hat und deshalb selbst nicht zugeordnet wird. */
  kontext: Einheit | null;
  industries: string[];
  auftrag: string;
  /** Prüfsumme von Regel und Auftrag. Ein Ergebnis gilt nur, solange sie gleich bleibt. */
  stand: string;
}

const block = (name: string, inhalt: unknown) => `<${name}>\n${JSON.stringify(inhalt, null, 1)}\n</${name}>`;

export function pakete(
  jurisdiction: Jurisdiction,
  recherche: Recherche,
  { industries }: Industries,
): Paket[] {
  const forschung = new Map(recherche.ausschuesse.map((a) => [a.code, a]));
  return jurisdiction.ausschuesse.map(({ unterausschuesse, ...haupt }) => {
    const einheit = (a: Amtlich): Einheit => ({ ...a, ...forschung.get(a.code) });
    const einheiten = (unterausschuesse.length ? unterausschuesse : [haupt]).map(einheit);
    const kontext = unterausschuesse.length ? einheit(haupt) : null;
    const auftrag = [
      `Ordne genau diese ${einheiten.length} Ausschüsse zu: ${einheiten.map((e) => e.code).join(", ")}.`,
      block("industries", industries),
      ...(kontext ? [block("hauptausschuss_nur_kontext", kontext)] : []),
      block("ausschuesse", einheiten),
    ].join("\n\n");
    const stand = createHash("sha256")
      .update([REGEL, AUSGABE, auftrag].join("\0"))
      .digest("hex")
      .slice(0, 16);
    return { code: haupt.code, name: haupt.name, einheiten, kontext, industries, auftrag, stand };
  });
}
