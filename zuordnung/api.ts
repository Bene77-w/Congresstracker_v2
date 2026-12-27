// Typen zwischen Server und Seite. Ohne Node-Module, die Seite lädt sie im Browser.
import type { Einheit } from "./eingabe.ts";

export const PROGRAMME = {
  claude: "Claude Code",
  codex: "Codex",
  opencode: "OpenCode",
  jev: "OpenRouter",
} as const;
export type Programm = keyof typeof PROGRAMME;

export interface Modell {
  programm: Programm;
  modell: string;
  effort: string | null;
}

/** Eindeutig und als Ordnername brauchbar. */
export const modellId = ({ programm, modell, effort }: Modell) =>
  [programm, modell, effort]
    .filter(Boolean)
    .join("_")
    .replaceAll(/[^\w.-]+/g, "-");
export const modellName = ({ modell, effort }: Modell) => (effort ? `${modell} (${effort})` : modell);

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

/** Lösung des Nutzers für einen Musterfall. Was weder in `muss` noch in `darf` steht, ist falsch. */
export interface Musterfall {
  code: string;
  muss: string[];
  darf: string[];
  fertig: boolean;
}

/** Nur Hauptausschüsse mit Musterfällen oder alle. */
export const UMFAENGE = ["muster", "alle"] as const;
export type Umfang = (typeof UMFAENGE)[number];

/** Ersetzt den Fall an seiner Stelle oder hängt ihn an. */
export const setzeFall = (faelle: Musterfall[], neu: Musterfall): Musterfall[] =>
  faelle.some((f) => f.code === neu.code)
    ? faelle.map((f) => (f.code === neu.code ? neu : f))
    : [...faelle, neu];

export interface AusschussKurz {
  code: string;
  name: string;
  hauptausschuss: string | null;
}

export interface Fortschritt {
  fertig: number;
  gesamt: number;
}
export interface ModellStand extends Modell {
  id: string;
  /** Woran das Modell gerade arbeitet. */
  laeuft: Umfang | null;
  /** Warum der letzte Lauf vorzeitig endete, etwa am Abo-Limit. */
  meldung: string | null;
  muster: Fortschritt;
  alle: Fortschritt;
}

export interface PaketStand {
  code: string;
  name: string;
  einheiten: number;
  stand: "offen" | "laeuft" | "fertig" | "fehler";
  fehler: string | null;
}

export interface Stand {
  kongress: number;
  jurisdiction: { stand: string; hauptausschuesse: number; zuzuordnen: number } | null;
  recherche: { stand: string; vorgaenge: number; ohneRecherche: string[]; unbekannt: string[] } | null;
  industries: { stand: string; quelle: string; namen: string[] } | null;
  ausschuesse: AusschussKurz[];
  muster: Musterfall[];
  modelle: ModellStand[];
  auswahl: string | null;
  /** Fortschritt des gewählten Modells je Hauptausschuss. */
  pakete: PaketStand[];
  openrouterSchluessel: boolean;
  freigabe: { datum: string; modell: string; geaendert: boolean } | null;
}

/** Quellen eines Ausschusses, dazu der Hauptausschuss als Kontext. */
export interface Quellen {
  einheit: Einheit;
  kontext: Einheit | null;
}

export interface Bewertung {
  richtig: string[];
  fehlend: string[];
  falsch: string[];
  /** Genannt und erlaubt, zählt weder dafür noch dagegen. */
  erlaubt: string[];
}
export interface Vergleich {
  modelle: {
    id: string;
    richtig: number;
    fehlend: number;
    falsch: number;
    komplett: number;
    faelle: number;
  }[];
  faelle: (Musterfall & { name: string; antworten: Record<string, Bewertung> })[];
}

/** Änderung des Nutzers an den Zuordnungen eines Ausschusses. */
export interface Aenderung {
  entfernt: string[];
  ergaenzt: { industry: string; begruendung: string }[];
}
export type Endergebnis = Ergebnis & AusschussKurz & { aenderung: Aenderung | null };

export interface EingabeAntwort {
  art: "jurisdiction" | "recherche" | "industries";
  kongress: number;
}
export interface ApiFehler {
  fehler: string;
  /** Einzelne Stellen einer ungültigen Eingabedatei. */
  stellen?: string[];
}
