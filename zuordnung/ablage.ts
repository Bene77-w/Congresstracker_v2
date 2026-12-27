// Dateien eines Durchlaufs, je Kongress ein Ordner im privaten Daten-Repo.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Ergebnis } from "./antwort.ts";
import type { Aenderung, AusschussKurz, Modell, Musterfall } from "./api.ts";
import type { Industries, Jurisdiction, Recherche } from "./eingabe.ts";

/** Ergebnis oder Fehler eines Modells für einen Hauptausschuss. */
export type Laufdatei = { stand: string; ende: string } & (
  | { dauerS: number; ergebnis: Ergebnis[] }
  | { fehler: string }
);

export interface Mapping {
  kongress: number;
  freigegeben: string;
  modell: Modell;
  /** Sektor-Quelle, von der die Namen der Industries stammen, und ihre Liste beim Zuordnen. */
  quelle: string;
  industries: string[];
  /** Codes mit Kongress, etwa `119:HSBA20`. */
  ausschuesse: (Omit<Ergebnis, "unsicher"> & Pick<AusschussKurz, "name">)[];
}

interface Dateien {
  "jurisdiction.json": Jurisdiction;
  "recherche.json": Recherche;
  "industries.json": Industries;
  "musterloesung.json": Musterfall[];
  "modelle.json": Modell[];
  "auswahl.json": { modell: string };
  "aenderungen.json": Record<string, Aenderung>;
  "mapping.json": Mapping;
  [lauf: `laeufe/${string}/${string}.json`]: Laufdatei;
}

export function ablage(wurzel: string) {
  return {
    kongresse: (): number[] =>
      existsSync(wurzel)
        ? readdirSync(wurzel)
            .filter((n) => /^\d{3}$/.test(n))
            .map(Number)
            .sort((a, b) => b - a)
        : [],
    lies<N extends keyof Dateien & string>(kongress: number, name: N): Dateien[N] | null {
      const pfad = join(wurzel, String(kongress), name);
      return existsSync(pfad) ? JSON.parse(readFileSync(pfad, "utf8")) : null;
    },
    /** Ersetzt die Datei in einem Schritt, ein Abbruch hinterlässt nie eine halbe. */
    schreibe<N extends keyof Dateien & string>(kongress: number, name: N, inhalt: Dateien[N]): void {
      const pfad = join(wurzel, String(kongress), name);
      mkdirSync(dirname(pfad), { recursive: true });
      writeFileSync(`${pfad}.neu`, `${JSON.stringify(inhalt, null, 2)}\n`);
      renameSync(`${pfad}.neu`, pfad);
    },
  };
}
export type Ablage = ReturnType<typeof ablage>;
