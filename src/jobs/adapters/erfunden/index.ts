// Erfundener Adapter „erfunden“ (#49), nur für Tests (dependency-cruiser, nicht im Image): Er bedient
// alle vier Teile mit eigenem Rohformat und eigenen Schreibweisen und belegt, dass die Schnittstellen
// nicht nur zu FMP und congress-legislators passen. Seine Lieferungen kommen aus einem Server im
// Speicher, den der Test verändert; abgelegt wird je Lauf und Teil eine JSON-Zeilen-Datei unter
// `rohdaten/erfunden/<lauf>/`, jeder gelieferte Kongress-Stand unter `rohdaten/erfunden/kongress/`.
// Meldungen tragen eine amtliche Dokument-ID, Art, Besitzer und Betrag stehen als Kürzel der
// Formulare, Tage als TT.MM.JJJJ und Ticker mit Punkt („BRK.B“, Index „SPX“); Ausschüsse und Sitze
// haben eigene Kürzel. Meldungen, Posten, Ausschüsse und Sitze laufen durch die Eintrittsprüfung.
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { SourceTrade } from "../../../shared/api.ts";
import type { CommitteeValue, Seat } from "../../../shared/committees.ts";
import type { ProfileValue } from "../../../shared/legislators.ts";
import { dataLayout } from "../../../shared/paths.ts";
import { INDEX_SYMBOL } from "../../../shared/prices.ts";
import { PARTS } from "../../../shared/sources.ts";
import { type Chamber, hash16 } from "../../../shared/trade-id.ts";
import { amountFromPtr, ownerFromPtr, tradeTypeFromPtr } from "../../../shared/trade-values.ts";
import { checkRow, type ProblemLog } from "../../entry-check.ts";
import type {
  ClassificationUpdate,
  CongressArea,
  CongressSnapshot,
  JobKind,
  PriceSeries,
  SourceDefinition,
  SymbolChangeDelivery,
  TradeFetch,
} from "../../sources.ts";

export const ERFUNDEN = "erfunden";
const LABEL = "Erfunden";

const day = z.string().regex(/^\d{2}\.\d{2}\.\d{4}$/, "Tag als TT.MM.JJJJ");

const postenSchema = z.object({
  ticker: z.string().nullable(),
  bezeichnung: z.string(),
  /** Kürzel des Formulars: P Kauf, S Verkauf, S (partial) Teilverkauf, E Tausch. */
  art: z.enum(["P", "S", "S (partial)", "E"]),
  /** Betrag wie im Formular, etwa „$1,001 - $15,000“. */
  betrag: z.string().refine((text) => amountFromPtr(text) !== null, "Betrag nicht lesbar"),
  /** Kürzel des Besitzers: SP Ehepartner, JT gemeinsam, DC Kind, leer ohne Angabe. */
  inhaber: z.enum(["", "SP", "JT", "DC"]),
  /** Handelstag TT.MM.JJJJ. */
  handel: day,
});
/** Ein Posten einer Meldung in der Schreibweise der erfundenen Quelle. */
export type ErfundenerPosten = z.infer<typeof postenSchema>;
const POSTEN_FIELDS: ReadonlySet<string> = new Set(Object.keys(postenSchema.shape));

const meldungSchema = z.object({
  docId: z.string().regex(/^\d+$/, "Dokument-ID aus Ziffern"),
  kammer: z.enum(["H", "S"]),
  /** Meldetag TT.MM.JJJJ. */
  eingang: day,
  bioguide: z.string().nullable(),
  name: z.string(),
  posten: z.array(z.record(z.string(), z.unknown())),
});
/** Eine Meldung mit amtlicher Dokument-ID; die Meldungs-URL baut der Adapter. */
export type ErfundeneMeldung = Omit<z.infer<typeof meldungSchema>, "posten"> & { posten: ErfundenerPosten[] };
const MELDUNG_FIELDS: ReadonlySet<string> = new Set(Object.keys(meldungSchema.shape));

const ausschussSchema = z.object({
  titel: z.string().min(1),
  /** H House, S Senate, J gemeinsam. */
  kammer: z.enum(["H", "S", "J"]),
  /** Code des Oberausschusses. */
  ober: z.string().optional(),
});
/** Ein Ausschuss in der Schreibweise der erfundenen Quelle. */
export type ErfundenerAusschuss = z.infer<typeof ausschussSchema>;
const AUSSCHUSS_FIELDS: ReadonlySet<string> = new Set(Object.keys(ausschussSchema.shape));

const sitzSchema = z.object({
  /** BioGuide-ID. */
  wer: z.string().min(1),
  /** M Mehrheit, m Minderheit. */
  seite: z.enum(["M", "m"]),
  rang: z.number().int().optional(),
  titel: z.string().optional(),
});
/** Ein Sitz in der Schreibweise der erfundenen Quelle. */
export type ErfundenerSitz = z.infer<typeof sitzSchema>;
const SITZ_FIELDS: ReadonlySet<string> = new Set(Object.keys(sitzSchema.shape));

/** Ein Stand der Kongressdaten; Ausschuss-Codes ohne Kongress (`HSAG`, `HSAG15`). */
export interface ErfundenerStand {
  id: string;
  zeitpunkt: string;
  /** Profilwert je BioGuide-ID, schon in der Form, in der die Profile ihn speichern. */
  personen: Record<string, ProfileValue>;
  ausschuesse: Record<string, ErfundenerAusschuss>;
  sitze: Record<string, ErfundenerSitz[]>;
}

/** Was die erfundene Quelle gerade liefert; `abrufe` hält jeden Abruf fest. */
export interface ErfundenerServer {
  meldungen: ErfundeneMeldung[];
  /** Schlusskurse je Ticker (eigene Schreibweise) und Tag. */
  kurse: Record<string, Record<string, number>>;
  branchen: Record<string, { sektor: string; branche: string }>;
  /** Stände der Kongressdaten, ältester zuerst. */
  kongress: ErfundenerStand[];
  /** Der Kongress-Abruf scheitert mit diesem Fehler (etwa Netz weg). */
  kongressFehler?: string;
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
const isoDay = (text: string) => text.split(".").reverse().join("-");
const symbolOf = (ticker: string) => (ticker === "SPX" ? INDEX_SYMBOL : ticker.replaceAll(".", "-"));
const tickerOf = (symbol: string) => (symbol === INDEX_SYMBOL ? "SPX" : symbol.replaceAll("-", "."));
const chamberOf = (kammer: "H" | "S"): Chamber => (kammer === "H" ? "house" : "senate");

const TYPES = { P: "Purchase", S: "Sale", "S (partial)": "Sale (Partial)", E: "Exchange" } as const;
const OWNERS = { "": null, SP: "Spouse", JT: "Joint", DC: "Dependent" } as const;
const CHAMBERS = { H: "house", S: "senate", J: "joint" } as const;
const SIDES = { M: "majority", m: "minority" } as const;

function linkOf({ kammer, docId, eingang }: Pick<ErfundeneMeldung, "kammer" | "docId" | "eingang">): string {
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
  /** Die Meldungen, wie die Quelle sie lieferte (ungeprüft). */
  meldungen: unknown[];
};
type PriceRecord =
  | { art: "wechsel"; abrufzeit: string }
  | { art: "kurse"; ticker: string; ab: string; abrufzeit: string; reihe: Record<string, number> };
type SectorRecord = {
  ticker: string;
  abrufzeit: string;
  branche: { sektor: string; branche: string } | null;
};

const asRow = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/**
 * Spielt einen Abruf ab: Meldungen und Posten laufen durch die Eintrittsprüfung. Ein fehlerhafter
 * Posten schützt seine PTR-Meldung; eine fehlerhafte Meldung hat keinen lesbaren Link.
 */
function replayFetch(r: TradeRecord & { laufId: string }, log: ProblemLog): TradeFetch {
  const name = `erfunden-${r.kammer}`;
  const origin = { source: LABEL, endpoint: name, abrufzeit: r.ende, log };
  const trades: TradeFetch["trades"] = [];
  const links = new Set<string>();
  let ohneLink = false;
  let oldest: string | null = null;
  for (const raw of r.meldungen) {
    const header = checkRow(asRow(raw), { ...origin, fields: MELDUNG_FIELDS, schema: meldungSchema });
    if (!header) {
      ohneLink = true;
      continue;
    }
    const disclosed = isoDay(header.eingang);
    if (oldest === null || disclosed < oldest) oldest = disclosed;
    const posten: ErfundenerPosten[] = [];
    for (const row of header.posten) {
      const valid = checkRow(row, { ...origin, fields: POSTEN_FIELDS, schema: postenSchema });
      if (valid) posten.push(valid);
      else links.add(linkOf(header));
    }
    const meldung = { ...header, posten };
    for (const [nr, p] of posten.entries())
      trades.push({ trade: translate(meldung, p, nr), abrufzeit: r.ende });
  }
  return {
    chamber: chamberOf(r.kammer),
    art: r.art,
    laufId: r.laufId,
    name,
    ende: r.ende,
    angenommen: true,
    vollstaendig: true,
    zeitgrenze: r.zeitgrenze,
    endeteVorZeitgrenze: false,
    aeltestesMeldedatum: oldest,
    trades,
    fehlerhaft: { links, ohneLink },
  };
}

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

/**
 * Übersetzt einen Kongress-Stand. Ein fehlerhafter Ausschuss oder Sitz wird gemeldet und behält
 * seinen gespeicherten Stand (`geschuetzt`).
 */
function snapshotOf(stand: ErfundenerStand, report: ProblemLog["report"]): CongressSnapshot {
  const origin = {
    source: LABEL,
    endpoint: "erfunden-kongress",
    abrufzeit: stand.zeitpunkt,
    log: { report },
  };
  const ausschuesse: CongressArea<CommitteeValue> = { werte: new Map(), geschuetzt: new Set() };
  for (const [code, raw] of Object.entries(stand.ausschuesse)) {
    const a = checkRow(asRow(raw), { ...origin, fields: AUSSCHUSS_FIELDS, schema: ausschussSchema });
    if (!a) ausschuesse.geschuetzt.add(code);
    else
      ausschuesse.werte.set(code, {
        name: a.titel,
        kammer: CHAMBERS[a.kammer],
        ...(a.ober !== undefined && { oberausschuss: a.ober }),
      });
  }
  const sitze = new Map<string, CongressArea<Seat>>();
  for (const [code, list] of Object.entries(stand.sitze)) {
    const area: CongressArea<Seat> = { werte: new Map(), geschuetzt: new Set() };
    for (const raw of list) {
      const s = checkRow(asRow(raw), { ...origin, fields: SITZ_FIELDS, schema: sitzSchema });
      const wer = asRow(raw).wer;
      if (!s) {
        if (typeof wer === "string") area.geschuetzt.add(wer);
        continue;
      }
      area.werte.set(s.wer, {
        side: SIDES[s.seite],
        ...(s.rang !== undefined && { rank: s.rang }),
        ...(s.titel !== undefined && { title: s.titel }),
      });
    }
    sitze.set(code, area);
  }
  return {
    stand: stand.id,
    zeitpunkt: stand.zeitpunkt,
    datum: stand.zeitpunkt.slice(0, 10),
    hash: hash16(JSON.stringify(stand)),
    personen: new Map(Object.entries(stand.personen)),
    ausschuesse,
    sitze,
  };
}

/** Die erfundene Quelle im Quellen-Verzeichnis; sie braucht keinen Zugang. */
export function erfundenSource(server: ErfundenerServer): SourceDefinition {
  return {
    name: ERFUNDEN,
    label: LABEL,
    parts: PARTS,
    zugaenge: [],
    open({ dataRoot, clock }) {
      const raw = dataLayout(dataRoot).raw(ERFUNDEN);
      const congressDir = join(raw, "kongress");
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
              grund: "",
              ohneAntwort: false,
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
          *replay(log) {
            for (const r of records<TradeRecord>("meldungen")) yield replayFetch(r, log);
          },
        },
        kurse: {
          *replay() {
            for (const r of records<PriceRecord>("kurse"))
              yield r.art === "wechsel"
                ? { art: "tickerwechsel", abrufzeit: r.abrufzeit, wechsel: [] }
                : { art: "kurse", ...priceSeries(r) };
          },
          async fetchChanges(laufId): Promise<SymbolChangeDelivery[]> {
            const abrufzeit = now();
            append(laufId, "kurse", { art: "wechsel", abrufzeit } satisfies PriceRecord);
            return [{ abrufzeit, wechsel: [] }];
          },
          async fetchSeries(laufId, symbol, ab) {
            const ticker = tickerOf(symbol);
            server.abrufe.push(`kurse ${ticker} ab ${ab}`);
            const reihe = Object.fromEntries(
              Object.entries(server.kurse[ticker] ?? {}).filter(([d]) => d >= ab),
            );
            const record = { art: "kurse", ticker, ab, abrufzeit: now(), reihe } as const;
            append(laufId, "kurse", record);
            return priceSeries(record);
          },
        },
        sektor: {
          *replay() {
            const byRun = new Map<string, ClassificationUpdate[]>();
            for (const r of records<SectorRecord>("branchen"))
              byRun.set(r.laufId, [...(byRun.get(r.laufId) ?? []), sectorUpdate(r)]);
            yield* byRun.values();
          },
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
        },
        kongress: {
          aufbauphase: null,
          *snapshots({ nach, nurAktuell }, report) {
            server.abrufe.push(nurAktuell ? "kongress aktuell" : `kongress nach ${nach}`);
            if (server.kongressFehler) throw new Error(server.kongressFehler);
            const states = server.kongress;
            const start = nach === null ? 0 : states.findIndex((s) => s.id === nach) + 1;
            for (const stand of nurAktuell ? states.slice(-1) : states.slice(start)) {
              // Jeder gelieferte Stand bleibt unverändert aufbewahrt.
              mkdirSync(congressDir, { recursive: true });
              writeFileSync(join(congressDir, `${stand.id}.json`), JSON.stringify(stand));
              yield snapshotOf(stand, report);
            }
          },
          letzteAenderung() {
            const last = server.kongress.at(-1);
            return last ? { stand: last.id, zeitpunkt: last.zeitpunkt, was: "die Sitze" } : null;
          },
        },
      };
    },
  };
}
