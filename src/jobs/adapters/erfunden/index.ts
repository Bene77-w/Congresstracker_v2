// Erfundener Adapter „erfunden“ (#49, Ticket 06), nur für Tests (dependency-cruiser): Er bedient alle
// vier Teile mit eigenem Rohformat und eigenen Schreibweisen und belegt, dass die Schnittstellen nicht
// nur zu FMP und congress-legislators passen. Seine Lieferungen kommen aus einem Server im Speicher,
// den der Test verändert; abgelegt wird je Lauf und Teil eine JSON-Zeilen-Datei unter
// `rohdaten/erfunden/<lauf>/`. Meldungen tragen eine amtliche Dokument-ID, Art, Besitzer und Betrag
// stehen als Kürzel der Formulare, Tage als TT.MM.JJJJ und Ticker mit Punkt („BRK.B“, Index „SPX“).
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { SourceTrade } from "../../../shared/api.ts";
import type { CommitteeValue, Seat } from "../../../shared/committees.ts";
import type { ProfileValue } from "../../../shared/legislators.ts";
import { dataLayout } from "../../../shared/paths.ts";
import { INDEX_SYMBOL } from "../../../shared/prices.ts";
import { PARTS } from "../../../shared/sources.ts";
import { type Chamber, hash16 } from "../../../shared/trade-id.ts";
import { amountFromPtr, ownerFromPtr, tradeTypeFromPtr } from "../../../shared/trade-values.ts";
import type {
  ClassificationUpdate,
  CongressSnapshot,
  JobKind,
  PriceEvent,
  PriceSeries,
  SourceDefinition,
  SymbolChangeDelivery,
} from "../../sources.ts";

export const ERFUNDEN = "erfunden";

/** Ein Posten einer Meldung in der Schreibweise der erfundenen Quelle. */
export interface ErfundenerPosten {
  ticker: string | null;
  bezeichnung: string;
  /** Kürzel des Formulars: P Kauf, S Verkauf, S (partial) Teilverkauf, E Tausch. */
  art: "P" | "S" | "S (partial)" | "E";
  /** Betrag wie im Formular, etwa „$1,001 - $15,000“. */
  betrag: string;
  /** Kürzel des Besitzers: SP Ehepartner, JT gemeinsam, DC Kind, leer ohne Angabe. */
  inhaber: "" | "SP" | "JT" | "DC";
  /** Handelstag TT.MM.JJJJ. */
  handel: string;
}

/** Eine Meldung mit amtlicher Dokument-ID; die Meldungs-URL baut der Adapter. */
export interface ErfundeneMeldung {
  docId: string;
  kammer: "H" | "S";
  /** Meldetag TT.MM.JJJJ. */
  eingang: string;
  bioguide: string | null;
  name: string;
  posten: ErfundenerPosten[];
}

/** Ein Stand der Kongressdaten; Ausschuss-Codes `<Kongress>:<id>`. */
export interface ErfundenerStand {
  id: string;
  zeitpunkt: string;
  personen: Record<string, ProfileValue>;
  ausschuesse: Record<string, CommitteeValue>;
  sitze: Record<string, Record<string, Seat>>;
}

/** Was die erfundene Quelle gerade liefert; `abrufe` hält jeden Abruf fest. */
export interface ErfundenerServer {
  meldungen: ErfundeneMeldung[];
  /** Schlusskurse je Ticker (eigene Schreibweise) und Tag. */
  kurse: Record<string, Record<string, number>>;
  branchen: Record<string, { sektor: string; branche: string }>;
  /** Stände der Kongressdaten, ältester zuerst. */
  kongress: ErfundenerStand[];
  abrufe: string[];
}

export const createErfundenerServer = (fields: Partial<ErfundenerServer> = {}): ErfundenerServer => ({
  meldungen: [],
  kurse: {},
  branchen: {},
  kongress: [],
  abrufe: [],
  ...fields,
});

/** TT.MM.JJJJ → JJJJ-MM-TT. */
const isoDay = (day: string) => day.split(".").reverse().join("-");
const symbolOf = (ticker: string) => (ticker === "SPX" ? INDEX_SYMBOL : ticker.replaceAll(".", "-"));
const tickerOf = (symbol: string) => (symbol === INDEX_SYMBOL ? "SPX" : symbol.replaceAll("-", "."));
const chamberOf = (kammer: "H" | "S"): Chamber => (kammer === "H" ? "house" : "senate");

const TYPES = { P: "Purchase", S: "Sale", "S (partial)": "Sale (Partial)", E: "Exchange" } as const;
const OWNERS = { "": null, SP: "Spouse", JT: "Joint", DC: "Dependent" } as const;

function linkOf({ kammer, docId, eingang }: ErfundeneMeldung): string {
  return kammer === "H"
    ? `https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/${isoDay(eingang).slice(0, 4)}/${docId}.pdf`
    : `https://efdsearch.senate.gov/search/view/ptr/${docId}/`;
}

function translate(meldung: ErfundeneMeldung, posten: ErfundenerPosten, nr: number): SourceTrade {
  return {
    tradeId: hash16(`${ERFUNDEN}:${meldung.docId}:${nr}`),
    chamber: chamberOf(meldung.kammer),
    link: linkOf(meldung),
    politicianId: meldung.bioguide,
    district: null,
    name: meldung.name,
    disclosureDate: isoDay(meldung.eingang),
    transactionDate: isoDay(posten.handel),
    symbol: posten.ticker && symbolOf(posten.ticker),
    description: posten.bezeichnung,
    assetType: posten.ticker ? "aktie" : "sonstiges",
    type: tradeTypeFromPtr(TYPES[posten.art]),
    amount: amountFromPtr(posten.betrag),
    owner: ownerFromPtr(OWNERS[posten.inhaber]),
    comment: null,
    capitalGainsOver200: null,
    original: { type: posten.art, amount: posten.betrag, assetType: null, owner: posten.inhaber || null },
  };
}

type TradeRecord = {
  kammer: "H" | "S";
  art: JobKind;
  zeitgrenze: string;
  ende: string;
  meldungen: ErfundeneMeldung[];
};
type PriceRecord =
  | { art: "wechsel"; abrufzeit: string }
  | { art: "kurse"; ticker: string; ab: string; abrufzeit: string; reihe: Record<string, number> };
type SectorRecord = {
  ticker: string;
  abrufzeit: string;
  branche: { sektor: string; branche: string } | null;
};

function priceSeries(record: Extract<PriceRecord, { art: "kurse" }>): PriceSeries {
  return {
    symbol: symbolOf(record.ticker),
    ab: record.ab,
    abrufzeit: record.abrufzeit,
    beantwortet: true,
    kurse: Object.entries(record.reihe)
      .map(([date, close]) => ({ date, close }))
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}

const sectorUpdate = ({ ticker, abrufzeit, branche }: SectorRecord): ClassificationUpdate => ({
  symbol: symbolOf(ticker),
  abrufzeit,
  felder: { sector: branche?.sektor ?? null, industry: branche?.branche ?? null },
});

function snapshotOf(stand: ErfundenerStand): CongressSnapshot {
  const area = <T>(werte: Record<string, T>) => ({
    werte: new Map(Object.entries(werte)),
    geschuetzt: new Set<string>(),
  });
  return {
    stand: stand.id,
    zeitpunkt: stand.zeitpunkt,
    datum: stand.zeitpunkt.slice(0, 10),
    hash: hash16(JSON.stringify(stand)),
    personen: new Map(Object.entries(stand.personen)),
    ausschuesse: area(stand.ausschuesse),
    sitze: new Map(Object.entries(stand.sitze).map(([code, seats]) => [code, area(seats)])),
  };
}

/** Die erfundene Quelle im Quellen-Verzeichnis; sie braucht keinen Zugang. */
export function erfundenSource(server: ErfundenerServer): SourceDefinition {
  return {
    name: ERFUNDEN,
    label: "Erfunden",
    parts: PARTS,
    zugaenge: [],
    open({ dataRoot, clock }) {
      const raw = dataLayout(dataRoot).raw(ERFUNDEN);
      const now = () => clock.now().toISOString();
      const append = (laufId: string, part: string, record: unknown) => {
        mkdirSync(join(raw, laufId), { recursive: true });
        appendFileSync(join(raw, laufId, `${part}.jsonl`), `${JSON.stringify(record)}\n`);
      };
      /** Alle Einträge eines Teils in Laufreihenfolge. */
      function* records<T>(part: string): Generator<T & { laufId: string }> {
        if (!existsSync(raw)) return;
        for (const laufId of readdirSync(raw).sort()) {
          const file = join(raw, laufId, `${part}.jsonl`);
          if (!existsSync(file)) continue;
          for (const line of readFileSync(file, "utf8").split("\n"))
            if (line) yield { ...(JSON.parse(line) as T), laufId };
        }
      }

      return {
        trades: {
          async fetch({ laufId, art, chamber, cutoff }) {
            const kammer = chamber === "house" ? "H" : "S";
            server.abrufe.push(`meldungen ${kammer} ab ${cutoff}`);
            const meldungen = server.meldungen.filter(
              (m) => m.kammer === kammer && isoDay(m.eingang) >= cutoff,
            );
            const ende = now();
            append(laufId, "meldungen", {
              kammer,
              art,
              zeitgrenze: cutoff,
              ende,
              meldungen,
            } satisfies TradeRecord);
            return {
              name: `erfunden-${kammer}`,
              vollstaendig: true,
              zeitgrenze: cutoff,
              grund: "",
              ende,
              text: "",
            };
          },
          fetches: () =>
            [...records<TradeRecord>("meldungen")].map((r) => ({
              chamber: chamberOf(r.kammer),
              vollstaendig: true,
              zeitgrenze: r.zeitgrenze,
              ende: r.ende,
            })),
          *replay() {
            for (const r of records<TradeRecord>("meldungen"))
              yield {
                chamber: chamberOf(r.kammer),
                art: r.art,
                laufId: r.laufId,
                ende: r.ende,
                angenommen: true,
                vollstaendig: true,
                abgedecktAb: r.zeitgrenze,
                trades: r.meldungen.flatMap((m) =>
                  m.posten.map((p, nr) => ({ trade: translate(m, p, nr), abrufzeit: r.ende })),
                ),
                fehlerhaft: { links: new Set<string>(), ohneLink: false },
              };
          },
        },
        kurse: {
          replay: () => ({
            events: (function* (): Generator<PriceEvent> {
              for (const r of records<PriceRecord>("kurse"))
                yield r.art === "wechsel"
                  ? { art: "tickerwechsel", abrufzeit: r.abrufzeit, wechsel: [] }
                  : { art: "kurse", ...priceSeries(r) };
            })(),
            async fetchChanges(laufId): Promise<SymbolChangeDelivery[]> {
              const abrufzeit = now();
              append(laufId, "kurse", { art: "wechsel", abrufzeit } satisfies PriceRecord);
              return [{ abrufzeit, wechsel: [] }];
            },
            async fetchSeries(laufId, symbol, ab) {
              const ticker = tickerOf(symbol);
              server.abrufe.push(`kurse ${ticker} ab ${ab}`);
              const reihe = Object.fromEntries(
                Object.entries(server.kurse[ticker] ?? {}).filter(([day]) => day >= ab),
              );
              const record = { art: "kurse", ticker, ab, abrufzeit: now(), reihe } as const;
              append(laufId, "kurse", record);
              return priceSeries(record);
            },
          }),
        },
        sektor: {
          replay: () => ({
            runs: (function* () {
              const byRun = new Map<string, ClassificationUpdate[]>();
              for (const r of records<SectorRecord>("branchen"))
                byRun.set(r.laufId, [...(byRun.get(r.laufId) ?? []), sectorUpdate(r)]);
              yield* byRun.values();
            })(),
            async fetch(laufId, symbols) {
              return symbols.map((symbol) => {
                const ticker = tickerOf(symbol);
                server.abrufe.push(`branche ${ticker}`);
                const record: SectorRecord = {
                  ticker,
                  abrufzeit: now(),
                  branche: server.branchen[ticker] ?? null,
                };
                append(laufId, "branchen", record);
                return sectorUpdate(record);
              });
            },
          }),
        },
        kongress: {
          aufbauphase: false,
          *snapshots({ nach, nurAktuell }) {
            server.abrufe.push(nurAktuell ? "kongress aktuell" : `kongress nach ${nach}`);
            const states = server.kongress;
            const start = nach === null ? 0 : states.findIndex((s) => s.id === nach) + 1;
            for (const stand of nurAktuell ? states.slice(-1) : states.slice(start)) yield snapshotOf(stand);
          },
          letzteAenderung() {
            const last = server.kongress.at(-1);
            return last ? { stand: last.id, zeitpunkt: last.zeitpunkt, was: "die Ausschusslisten" } : null;
          },
        },
      };
    },
  };
}
