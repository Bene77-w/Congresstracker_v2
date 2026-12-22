// Quellen-Verzeichnis: Adapter tragen sich mit Name, Anzeigename,
// bedienten Teilen und Zugängen ein; der Job wählt je Teil eine Quelle und öffnet nur die gewählten.
// Der Kern kennt keine Quelle beim Namen, er nutzt nur die Schnittstellen der Teile.
import type { Problem, SourceTrade } from "../shared/api.ts";
import type { Classification } from "../shared/classification.ts";
import type { CommitteeValue, Seat } from "../shared/committees.ts";
import type { ProfileValue } from "../shared/legislators.ts";
import type { PricePoint } from "../shared/prices.ts";
import {
  type ActiveSources,
  PART_LABELS,
  PARTS,
  type Part,
  type SourceSelection,
} from "../shared/sources.ts";
import type { SymbolChange } from "../shared/symbol-changes.ts";
import type { Chamber } from "../shared/trade-id.ts";
import type { JobKind } from "../storage/job-status.ts";

/** Art des Laufs (Tages- oder Wochenjob); Adapter nutzen sie von hier, nicht aus `storage`. */
export type { JobKind };

import type { Clock } from "./clock.ts";
import type { ProblemLog } from "./entry-check.ts";

/** Was ein Adapter beim Öffnen bekommt: die Datenwurzel (Rohdaten je Quelle) und die Uhr. */
export interface SourceContext {
  dataRoot: string;
  clock: Clock;
}

/** Ergebnis des Abrufs einer Kammer; Rohdaten und Protokoll legt der Adapter selbst ab. */
export interface TradeFetchResult {
  /** Name des Abrufs in Meldungen und Meldungsschlüsseln, bei FMP der Endpunkt. */
  name: string;
  vollstaendig: boolean;
  grund: string;
  /** Die Quelle antwortete am Ende des Abrufs auch nach allen Wiederholungen nicht, etwa ohne Netz. */
  ohneAntwort: boolean;
  ende: string;
  /** Erklärung für die Meldung „Abruf unvollständig“; nur bei unvollständigem Abruf. */
  text: string;
}

/**
 * Ein Abruf einer Kammer, wie ihn die Trade-Quelle beim Neubau aus ihren Rohdaten abspielt (Spec #49,
 * Teil Trades). Nur ein angenommener Abruf liefert Trades; nur ein vollständiger deckt Meldedaten ab.
 */
export interface TradeFetch {
  chamber: Chamber;
  art: JobKind;
  laufId: string;
  /** Name des Abrufs in Meldungen und Meldungsschlüsseln, bei FMP der Endpunkt. */
  name: string;
  /** Zeitpunkt des Abrufs (Ende), für „nicht mehr geliefert“. */
  ende: string;
  angenommen: boolean;
  vollstaendig: boolean;
  /** Ältestes Meldedatum, bis zu dem der Abruf zurückreichen sollte. */
  zeitgrenze: string;
  /**
   * Der Abruf ist vollständig, weil die Quelle keine weiteren Trades lieferte, bevor die Zeitgrenze
   * erreicht war (Ende der Daten). Dann deckt er nur Meldedaten nach `aeltestesMeldedatum` ab.
   */
  endeteVorZeitgrenze: boolean;
  /** Ältestes lesbare Meldedatum der Lieferung, auch aus fehlerhaften Zeilen; `null` ohne. */
  aeltestesMeldedatum: string | null;
  /** Gültige Trades in Lieferreihenfolge, mit dem Zeitpunkt ihrer Lieferung. */
  trades: { trade: SourceTrade; abrufzeit: string }[];
  /** PTR-Meldungen mit fehlerhaften Zeilen; `ohneLink`: fehlerhafte Zeilen ohne lesbaren Link. */
  fehlerhaft: { links: ReadonlySet<string>; ohneLink: boolean };
}

/** Teil Trades. */
export interface TradesPort {
  fetch(request: {
    laufId: string;
    art: JobKind;
    chamber: Chamber;
    cutoff: string;
  }): Promise<TradeFetchResult>;
  /** Alle bisherigen Abrufe dieser Quelle in Laufreihenfolge, für Erstabruf und Lücken (`ende`). */
  fetches(): { chamber: Chamber; vollstaendig: boolean; zeitgrenze: string; ende: string }[];
  /**
   * Alle Abrufe in Laufreihenfolge aus den Rohdaten, einer nach dem anderen (der Kern behält von einem
   * Abruf nur die Trades, die er braucht); Probleme der Eintrittsprüfung und Hinweise zu den Abrufen
   * meldet der Adapter in `log`.
   */
  replay(log: ProblemLog): Iterable<TradeFetch>;
}

/**
 * Antwort einer Kurs-Quelle für ein Symbol: die splitbereinigte Reihe ab `ab` (`null`: ohne
 * Angabe, also vollständig). `beantwortet` heißt, die Quelle hat eine lesbare Antwort geliefert, auch
 * eine leere; bei Fehler oder unlesbarer Antwort ist es `false`.
 */
export interface PriceSeries {
  symbol: string;
  ab: string | null;
  abrufzeit: string;
  beantwortet: boolean;
  kurse: PricePoint[];
}

/** Eine Lieferung von Tickerwechseln. */
export interface SymbolChangeDelivery {
  abrufzeit: string;
  wechsel: SymbolChange[];
}

/** Eingabe der Kurs-Quelle in der Reihenfolge ihrer Rohdaten. */
export type PriceEvent = ({ art: "kurse" } & PriceSeries) | ({ art: "tickerwechsel" } & SymbolChangeDelivery);

/**
 * Teil Kurse (Spec #49): Die Quelle liefert Reihen und Tickerwechsel in neutralem Format (`^GSPC` und
 * das heutige Tickerformat); Vergleich im Überlappungsfenster, Ersetzen einer Reihe und die Auswahl
 * der Symbole erledigt der Kern. Probleme der Eintrittsprüfung meldet der Adapter in `log`. Die
 * Methoden hängen nicht voneinander ab; jede darf ohne die anderen aufgerufen werden.
 */
export interface PricesPort {
  /** Alle gespeicherten Antworten in Laufreihenfolge, einmal zu durchlaufen. */
  replay(log: ProblemLog): Iterable<PriceEvent>;
  /** Holt die aktuellen Tickerwechsel; eine Quelle mit Nachlade-Bedarf holt ihn hier mit nach. */
  fetchChanges(laufId: string, log: ProblemLog): Promise<SymbolChangeDelivery[]>;
  /** Holt die Reihe eines Symbols ab dem Tag `ab`. */
  fetchSeries(laufId: string, symbol: string, ab: string, log: ProblemLog): Promise<PriceSeries>;
}

/**
 * Felder der Klassifikation, die ein Abruf eines Symbols ergab. Ein Feld fehlt, wenn seine Feldgruppe
 * nicht abgerufen oder ausgefallen ist (letzter Stand bleibt); `null` heißt abgerufen und leer.
 */
export interface ClassificationUpdate {
  symbol: string;
  abrufzeit: string;
  felder: Partial<Classification>;
}

/** Teil Sektor: Felder je Symbol und Abruflauf; den Verlauf nur bei Änderung führt der Kern. */
export interface SectorPort {
  /** Je gespeichertem Lauf die Ergebnisse in Laufreihenfolge, einmal zu durchlaufen. */
  replay(log: ProblemLog): Iterable<ClassificationUpdate[]>;
  fetch(laufId: string, symbols: readonly string[], log: ProblemLog): Promise<ClassificationUpdate[]>;
}

/** Einträge eines Bereichs; `geschuetzt` sind Schlüssel fehlerhafter Einträge, deren Stand bleibt. */
export interface CongressArea<T> {
  werte: Map<string, T>;
  geschuetzt: Set<string>;
}

/**
 * Momentaufnahme der Kongress-Quelle (Quellstand, Glossar). Ausschüsse und Sitze haben Codes ohne
 * Kongress (`thomas_id`, etwa `HSAG` oder `HSAG15`, auch in `oberausschuss`); welchem Kongress sie
 * gelten, entscheidet der Kern. Ein Bereich ist `null`, wenn er in diesem Stand nicht neu gelesen
 * wurde (unverändert) oder fehlt bzw. unlesbar ist: Dann bleibt sein letzter Stand. Der erste
 * gelieferte Stand enthält jeden lesbaren Bereich.
 */
export interface CongressSnapshot {
  /** ID des Stands in der Quelle (congress-legislators: Commit). */
  stand: string;
  zeitpunkt: string;
  /** Tag des Stands (JJJJ-MM-TT); ab ihm gelten seine Änderungen. */
  datum: string;
  /** Hash über die Eingabe: gleicher Hash, gleiche Eingabe. */
  hash: string;
  /** Profilwerte aller lesbaren Personen mit Amtszeit ab dem 119. Kongress. */
  personen: ReadonlyMap<string, ProfileValue>;
  ausschuesse: CongressArea<CommitteeValue> | null;
  sitze: ReadonlyMap<string, CongressArea<Seat>> | null;
}

/** Teil Kongress: Momentaufnahmen der Quelle; Wechsel, Korrekturen und Rollen erledigt der Kern. */
export interface CongressPort {
  /**
   * Aufbauphase (Glossar), wenn die Quelle einen neuen Kongress verzögert einträgt: `sitzeVor` nennt
   * die Sitze im letzten nicht leeren Stand vor Beginn des Kongresses, `null`, wenn ihr Bestand
   * keinen hat. Ohne Aufbauphase (`null`) gelten Ausschüsse und Sitze ab ihrem Stand.
   */
  aufbauphase: { sitzeVor(congress: number): number | null } | null;
  /**
   * Holt die Quelle und liefert ihre Momentaufnahmen nach dem Stand `nach` in Reihenfolge (ohne
   * `nach` alle seit Beginn des Bestands), bei `nurAktuell` nur den aktuellen Stand mit allen
   * Bereichen. Probleme beim Lesen meldet der Adapter über `report`.
   */
  snapshots(
    request: { nach: string | null; nurAktuell: boolean },
    report: (problem: Problem) => void,
  ): Iterable<CongressSnapshot>;
  /**
   * Letzte Änderung des Bereichs, an dem sich zeigt, ob die Quelle stillsteht; `was` benennt ihn
   * für die Meldung. `null`, wenn es keine gibt.
   */
  letzteAenderung(): { stand: string; zeitpunkt: string; was: string } | null;
}

/** Ein geöffneter Adapter: je bedientem Teil seine Schnittstelle. */
export interface SourceAdapter {
  trades?: TradesPort;
  kurse?: PricesPort;
  sektor?: SectorPort;
  kongress?: CongressPort;
}

/** Eintrag im Quellen-Verzeichnis. */
export interface SourceDefinition {
  /** Wert der Einstellung, etwa `fmp`; zugleich Verzeichnis der Rohdaten. */
  name: string;
  /** Anzeigename in Statusleiste und Meldungen, etwa „FMP“. */
  label: string;
  parts: readonly Part[];
  /** Zugänge, die `open` initialisiert (etwa der FMP-Key); für die Meldung, wenn einer fehlt. */
  zugaenge: readonly string[];
  /** Initialisiert die Zugänge; wird nur für gewählte Quellen aufgerufen. */
  open(context: SourceContext): SourceAdapter;
}

export interface SourceRegistry {
  quellen: readonly SourceDefinition[];
  /** Quelle je Teil ohne Einstellung: die heutigen Quellen. */
  standard: SourceSelection;
}

type Ports = Required<SourceAdapter>;

/** Geöffnete Quellen eines Laufs: je Teil die Schnittstelle der aktiven Quelle. */
export type OpenedSources = Ports & {
  /** Name und Anzeigename der aktiven Quelle je Teil. */
  aktiv: ActiveSources;
};

/**
 * Prüft die Auswahl je Teil; ohne Wert gilt der Standard. Eine unbekannte Quelle oder eine, die den
 * Teil nicht bedient, ergibt eine Meldung mit Teil und Wert.
 */
export function selectSources(
  registry: SourceRegistry,
  wanted: { [P in Part]?: string | undefined },
  { laufId, zeitpunkt }: { laufId: string; zeitpunkt: string },
): { auswahl: SourceSelection; problems: Problem[] } {
  const auswahl = { ...registry.standard };
  const problems: Problem[] = [];
  for (const part of PARTS) {
    const value = wanted[part]?.trim();
    if (!value) continue;
    auswahl[part] = value;
    const source = registry.quellen.find((q) => q.name === value);
    if (source?.parts.includes(part)) continue;
    const candidates = registry.quellen.filter((q) => q.parts.includes(part)).map((q) => q.name);
    problems.push({
      schluessel: `quelle-ungueltig:${laufId}:${part}`,
      zeitpunkt,
      titel: `Ungültige Quelle für ${PART_LABELS[part]}: „${value}“`,
      text: `${source ? `Die Quelle „${value}“ bedient den Teil ${PART_LABELS[part]} nicht.` : `„${value}“ ist keine bekannte Quelle.`} Möglich für ${PART_LABELS[part]}: ${candidates.join(", ")}.\n\nDer Job hat vor dem ersten Abruf abgebrochen und nichts geändert; die bisherige Lesekopie bleibt. Einstellung CT_QUELLE_${part.toUpperCase()} prüfen. Lauf ${laufId}.`,
    });
  }
  return { auswahl, problems };
}

/** Öffnet die gewählten Quellen, jede einmal, auch wenn sie mehrere Teile bedient. */
export function openSources(
  registry: SourceRegistry,
  auswahl: SourceSelection,
  context: SourceContext,
): OpenedSources {
  const opened = new Map<string, SourceAdapter>();
  const aktiv = {} as ActiveSources;
  const ports = {} as Record<Part, unknown>;
  for (const part of PARTS) {
    const source = registry.quellen.find((q) => q.name === auswahl[part]);
    if (!source) throw new Error(`Unbekannte Quelle ${auswahl[part]}`);
    let adapter = opened.get(source.name);
    if (!adapter) {
      try {
        adapter = source.open(context);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`Zugang zu ${source.label} fehlt (${source.zugaenge.join(", ")}): ${message}`);
      }
      opened.set(source.name, adapter);
    }
    const port = adapter[part as keyof SourceAdapter];
    if (!port) throw new Error(`Der Adapter ${source.name} liefert keine Schnittstelle für ${part}`);
    ports[part] = port;
    aktiv[part] = { name: source.name, label: source.label };
  }
  return { ...(ports as Ports), aktiv };
}
