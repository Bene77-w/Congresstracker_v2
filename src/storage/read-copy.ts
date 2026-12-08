import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import type {
  Committee,
  CommitteeMembership,
  CommitteeSeat,
  Member,
  MembershipRow,
  Problem,
  PtrFiling,
  ReadCopyState,
  Trade,
} from "../shared/api.ts";
import type { ClassificationChange } from "../shared/classification.ts";
import type { Seat } from "../shared/committees.ts";
import type { PricePoint } from "../shared/prices.ts";
import type { ActiveSources } from "../shared/sources.ts";
import { type SymbolChange, symbolChanges } from "../shared/symbol-changes.ts";
import { type Database, openDatabase } from "./sqlite.ts";

/**
 * Schemaversion der Lesekopie. Bei jeder Änderung am Schema erhöhen: Das Dashboard öffnet nur eine
 * Lesekopie mit passender Version, der nächste Joblauf baut sie im neuen Schema.
 */
export const READ_COPY_SCHEMA_VERSION = 10;

/**
 * Jede Schemaversion hat einen eigenen Verweis auf ihre aktive Lesekopie. So liest ein Dashboard mit
 * älterem Image weiter seine Lesekopie, während ein Job mit neuem Image eine im neuen Schema
 * veröffentlicht (#48). Bis Version 8 hieß der Verweis für alle Versionen `aktuell.json`; der Name
 * bleibt für diese Versionen, damit laufende Dashboards ihn beim Umstieg weiter finden.
 */
const pointerName = (version: number) => (version <= 8 ? "aktuell.json" : `aktuell-v${version}.json`);
const isPointer = (name: string) => name === "aktuell.json" || /^aktuell-v\d+\.json$/.test(name);

/**
 * So lange bleibt der Verweis einer anderen Schemaversion samt Lesekopie erhalten, nachdem er zuletzt
 * umgeschaltet wurde: Ihr Dashboard läuft weiter, bis ein Joblauf mit neuem Image gelingt, und nach
 * einer Rückkehr zu einem älteren Image läuft das neuere Dashboard bis zu dessen erstem Erfolg.
 */
const FOREIGN_POINTER_RETENTION_MS = 14 * 24 * 60 * 60_000;

/** Textfelder des neutralen Trades, je als Spalte gleichen Namens. */
const TEXT_FIELDS = [
  "politicianId",
  "district",
  "name",
  "disclosureDate",
  "transactionDate",
  "symbol",
  "description",
  "assetType",
  "type",
  "owner",
  "comment",
] as const satisfies readonly (keyof Trade)[];
const quoted = (name: string) => `"${name}"`;

export interface ReadCopyContent {
  builtAt: string;
  /** Quelle je Teil, aus der diese Lesekopie gebaut ist. */
  sources: ActiveSources;
  trades: readonly Trade[];
  /** Jedes Mitglied ab dem 119. Kongress mit dem jüngsten Stand seines Profils. */
  members: readonly Member[];
  /** Jeder Ausschuss des Verzeichnisses mit seinem jüngsten Stand. */
  committees: readonly Committee[];
  /** Zeiträume der Mitgliedschaften der Mitglieder. */
  memberships: readonly MembershipRow[];
  /** Probleme, die sich aus den Rohdaten ergeben, etwa fehlerhafte Zeilen. */
  problems: readonly Problem[];
  prices: PriceData;
  /** Verlauf der Klassifikation je abgerufenem Symbol, nur Änderungen, aufsteigend. */
  classifications: ReadonlyMap<string, readonly ClassificationChange[]>;
}

/** Kursreihen je Symbol (aufsteigend nach Datum) und Tickerwechsel. */
export interface PriceData {
  series: ReadonlyMap<string, readonly PricePoint[]>;
  /** Tickerwechsel mit Datum, je altem Symbol und Tag einer; Ketten löst die Lesekopie auf. */
  changes: readonly SymbolChange[];
}

/**
 * Baut eine Lesekopie unter eigenem Dateinamen und schaltet danach den Verweis ihrer Schemaversion
 * um. Scheitert der Bau, bleibt die bisherige aktiv. `version` weicht nur in Tests ab, die Läufe
 * verschiedener Images nachstellen.
 */
export function publishReadCopy(
  dir: string,
  name: string,
  content: ReadCopyContent,
  version = READ_COPY_SCHEMA_VERSION,
): void {
  const file = `lesekopie-${name}.sqlite`;
  const pointer = pointerName(version);
  mkdirSync(dir, { recursive: true });
  const tmp = join(dir, `${file}.tmp`);
  rmSync(tmp, { force: true });
  const db = openDatabase(tmp);
  try {
    writeSchema(db);
    writeContent(db, content, version);
  } finally {
    db.close();
  }
  renameSync(tmp, join(dir, file));

  const previous = readPointer(dir, pointer);
  writeFileSync(join(dir, `${pointer}.tmp`), JSON.stringify({ datei: file }));
  renameSync(join(dir, `${pointer}.tmp`), join(dir, pointer));
  prune(dir, pointer, [file, previous]);
}

/**
 * Entfernt Verweise anderer Schemaversionen, die länger als die Aufbewahrungsfrist nicht umgeschaltet
 * wurden, und danach jede Lesekopie, auf die kein Verweis mehr zeigt. `keep` enthält die neue und die
 * bisher aktive Lesekopie der eigenen Version, die ein Leser womöglich noch offen hat.
 */
function prune(dir: string, pointer: string, keep: (string | null)[]) {
  const kept = new Set(keep);
  const entries = readdirSync(dir);
  for (const entry of entries) {
    if (!isPointer(entry) || entry === pointer) continue;
    const path = join(dir, entry);
    if (Date.now() - statSync(path).mtimeMs > FOREIGN_POINTER_RETENTION_MS) rmSync(path, { force: true });
    else kept.add(readPointer(dir, entry));
  }
  for (const entry of entries) {
    if (entry.startsWith("lesekopie-") && !kept.has(entry)) rmSync(join(dir, entry), { force: true });
  }
}

function writeSchema(db: Database) {
  db.exec(`
    CREATE TABLE meta (schluessel TEXT PRIMARY KEY, wert TEXT NOT NULL);
    CREATE TABLE trades (
      trade_id TEXT PRIMARY KEY,
      ptr_id TEXT NOT NULL,
      chamber TEXT NOT NULL,
      link TEXT NOT NULL,
      bioguide TEXT,
      ${TEXT_FIELDS.map((field) => `${quoted(field)} TEXT`).join(",\n      ")},
      betrag_von REAL,
      betrag_bis REAL,
      kapitalertrag_ueber_200 INTEGER,
      original TEXT NOT NULL,
      sortiername TEXT
    );
    CREATE INDEX trades_ptr ON trades (ptr_id);
    CREATE INDEX trades_bioguide ON trades (bioguide);
    CREATE TABLE abgeordnete (bioguide TEXT PRIMARY KEY, profil TEXT NOT NULL);
    CREATE TABLE ausschuesse (code TEXT PRIMARY KEY, name TEXT NOT NULL, kammer TEXT NOT NULL, oberausschuss TEXT, aktiv INTEGER NOT NULL);
    CREATE TABLE mitgliedschaften (bioguide TEXT NOT NULL, code TEXT NOT NULL, von TEXT NOT NULL, bis TEXT NOT NULL, sitz TEXT NOT NULL, korrektur TEXT);
    CREATE INDEX mitgliedschaften_code ON mitgliedschaften (code);
    CREATE INDEX mitgliedschaften_bioguide ON mitgliedschaften (bioguide);
    CREATE TABLE meldungen (schluessel TEXT PRIMARY KEY, zeitpunkt TEXT NOT NULL, titel TEXT NOT NULL, text TEXT NOT NULL);
    CREATE TABLE kurse (symbol TEXT NOT NULL, datum TEXT NOT NULL, schluss REAL NOT NULL, PRIMARY KEY (symbol, datum)) WITHOUT ROWID;
    CREATE TABLE tickerwechsel (alt TEXT NOT NULL, datum TEXT NOT NULL, neu TEXT NOT NULL, PRIMARY KEY (alt, datum)) WITHOUT ROWID;
    CREATE TABLE klassifikation (symbol TEXT NOT NULL, seit TEXT NOT NULL, wert TEXT NOT NULL, PRIMARY KEY (symbol, seit)) WITHOUT ROWID;
    CREATE INDEX trades_symbol ON trades ("symbol");
  `);
}

function writeContent(db: Database, content: ReadCopyContent, version: number) {
  const meta = db.prepare("INSERT INTO meta VALUES (?, ?)");
  const columns = [
    "trade_id",
    "ptr_id",
    "chamber",
    "link",
    "bioguide",
    ...TEXT_FIELDS.map(quoted),
    "betrag_von",
    "betrag_bis",
    "kapitalertrag_ueber_200",
    "original",
    "sortiername",
  ];
  const insert = db.prepare(
    `INSERT INTO trades (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
  );
  db.exec("BEGIN");
  meta.run("schema_version", String(version));
  meta.run("gebaut_am", content.builtAt);
  meta.run("quellen", JSON.stringify(content.sources));
  // Trades desselben Meldetags stehen nach Nach- und Vorname der Person; ohne Profil nach dem
  // gelieferten Namen, denn die Quelle muss keinen Nachnamen liefern. Das Trennzeichen sortiert vor
  // jedem anderen, so steht „De“ wie bei getrennten Spalten vor „De La Cruz“.
  const sortNames = new Map(
    content.members.map((m) => [m.bioguide, `${m.profile.name.last}\u0001${m.profile.name.first}`]),
  );
  for (const t of content.trades) {
    insert.run(
      t.tradeId,
      t.ptrId,
      t.chamber,
      t.link,
      t.bioguide,
      ...TEXT_FIELDS.map((field) => t[field]),
      t.amount?.von ?? null,
      t.amount?.bis ?? null,
      t.capitalGainsOver200 === null ? null : Number(t.capitalGainsOver200),
      JSON.stringify(t.original),
      (t.bioguide === null ? undefined : sortNames.get(t.bioguide)) ?? t.name,
    );
  }
  const member = db.prepare("INSERT INTO abgeordnete VALUES (?, ?)");
  for (const m of content.members) member.run(m.bioguide, JSON.stringify(m.profile));
  const committee = db.prepare("INSERT INTO ausschuesse VALUES (?, ?, ?, ?, ?)");
  for (const c of content.committees)
    committee.run(c.code, c.name, c.kammer, c.oberausschuss, c.aktiv ? 1 : 0);
  const membership = db.prepare("INSERT INTO mitgliedschaften VALUES (?, ?, ?, ?, ?, ?)");
  for (const m of content.memberships)
    membership.run(
      m.bioguide,
      m.code,
      m.von,
      m.bis,
      JSON.stringify(m.seat),
      m.korrektur ? JSON.stringify(m.korrektur) : null,
    );
  const problem = db.prepare("INSERT OR IGNORE INTO meldungen VALUES (?, ?, ?, ?)");
  for (const p of content.problems) problem.run(p.schluessel, p.zeitpunkt, p.titel, p.text);
  const price = db.prepare("INSERT INTO kurse VALUES (?, ?, ?)");
  for (const [symbol, points] of content.prices.series) {
    for (const p of points) price.run(symbol, p.date, p.close);
  }
  const change = db.prepare("INSERT INTO tickerwechsel VALUES (?, ?, ?)");
  for (const c of content.prices.changes) change.run(c.alt, c.datum, c.neu);
  const classification = db.prepare("INSERT INTO klassifikation VALUES (?, ?, ?)");
  for (const [symbol, changes] of content.classifications) {
    for (const c of changes) classification.run(symbol, c.seit, JSON.stringify(c.wert));
  }
  db.exec("COMMIT");
}

function readPointer(dir: string, pointer: string): string | null {
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(dir, pointer), "utf8"));
    const file = (parsed as { datei?: unknown }).datei;
    return typeof file === "string" ? file : null;
  } catch {
    return null;
  }
}

/** Lesender Zugriff auf eine veröffentlichte Lesekopie. */
export interface ReadCopy {
  builtAt: string;
  sources: ActiveSources;
  listPtrFilings(): PtrFiling[];
  listProblems(): Problem[];
  /** Alle Mitglieder mit der Zahl ihrer Trades. */
  listMembers(): (Member & { tradeCount: number })[];
  /** Ein Mitglied mit seinen Trades (neueste zuerst) und Mitgliedschaften, `null` ohne Profil. */
  member(bioguide: string): (Member & { trades: Trade[]; mitgliedschaften: CommitteeMembership[] }) | null;
  /** Alle Ausschüsse mit der Zahl ihrer Mitglieder am Tag `day`. */
  listCommittees(day: string): (Committee & { mitglieder: number })[];
  /** Ein Ausschuss mit Unterausschüssen, Mitgliedschaften und den Trades während der Mitgliedschaft. */
  committee(code: string): {
    committee: Committee;
    parent: Committee | null;
    unterausschuesse: Committee[];
    mitglieder: (MembershipRow & { seat: Seat; profile: Member["profile"] })[];
    trades: Trade[];
  } | null;
  /**
   * Mitgliedschaften der Person am Handelsdatum (Glossar: Mitgliedschaften zu einem Datum, mit
   * Korrekturen) für einen Trade oder ohne `tradeId` für alle, nach Ausschuss-Code.
   */
  membershipsOnTradeDate(tradeId?: string): (CommitteeSeat & { tradeId: string })[];
  /** Ein Trade und die übrigen Trades seiner PTR-Meldung, `null` wenn es ihn nicht gibt. */
  trade(tradeId: string): { trade: Trade; otherTrades: Trade[] } | null;
  /**
   * Symbol, unter dem FMP das Wertpapier führt, das am Tag `day` `symbol` hieß (Tickerwechsel gelten
   * nur vor ihrem Datum); ohne gültigen Tag das Symbol vor allen Wechseln.
   */
  resolveSymbol(symbol: string, day?: string | null): string;
  /**
   * Kursreihe eines abgerufenen Symbols (nach `resolveSymbol`), aufsteigend. */
  prices(symbol: string): PricePoint[];
  /**
   * Verlauf der Klassifikation eines abgerufenen Symbols, aufsteigend: die Stände seiner Abschnitte
   * (`spans`), also die der alten Symbole nur vor dem Tag ihres Wechsels und die eines neu vergebenen
   * Symbols erst ab dem Wechsel des vorigen Inhabers.
   */
  classification(symbol: string): ClassificationChange[];
  /**
   * Wertpapier zu einem Symbol ohne Datum, etwa aus einem Link: aufgelöst am jüngsten Handelsdatum
   * der Trades mit genau diesem Symbol, ohne solche Trades vor allen Wechseln. Dazu alle Trades,
   * deren Symbol am Handelsdatum zum selben abgerufenen Symbol führt.
   */
  security(symbol: string): { symbol: string; trades: Trade[] };
}

export type ReadCopyLookup = { state: "ok"; readCopy: ReadCopy } | Exclude<ReadCopyState, { state: "ok" }>;

/**
 * Liefert die aktive Lesekopie über den Verweis der eigenen Schemaversion. Wird er umgeschaltet,
 * öffnet der nächste Aufruf die neue Datei; eine Lesekopie mit anderer Schemaversion wird nicht
 * geöffnet. `version` weicht nur in Tests ab, die Dashboards verschiedener Images nachstellen.
 */
export function createReadCopySource(
  dir: string,
  version = READ_COPY_SCHEMA_VERSION,
): { current(): ReadCopyLookup } {
  const pointer = pointerName(version);
  let open: { file: string; mtimeMs: number; lookup: ReadCopyLookup; db?: Database } | undefined;

  return {
    current() {
      const pointerPath = join(dir, pointer);
      if (!existsSync(pointerPath)) return { state: "missing" };
      const mtimeMs = statSync(pointerPath).mtimeMs;
      const file = readPointer(dir, pointer);
      if (!file || !existsSync(join(dir, file))) return { state: "missing" };
      if (open && open.file === file && open.mtimeMs === mtimeMs) return open.lookup;

      open?.db?.close();
      const db = openDatabase(join(dir, file), { readOnly: true });
      const stored = metaValue(db, "schema_version");
      const found = stored === null ? null : Number(stored);
      if (found !== version) {
        db.close();
        open = {
          file,
          mtimeMs,
          lookup: { state: "incompatible", found, expected: version },
        };
        return open.lookup;
      }
      open = { file, mtimeMs, db, lookup: { state: "ok", readCopy: readCopy(db) } };
      return open.lookup;
    },
  };
}

function metaValue(db: Database, key: string): string | null {
  try {
    const row = db.prepare("SELECT wert FROM meta WHERE schluessel = ?").get(key) as
      | { wert: string }
      | undefined;
    return row?.wert ?? null;
  } catch {
    return null;
  }
}

const TRADE_ORDER = `"disclosureDate" DESC, sortiername, ptr_id, "transactionDate" DESC, "symbol", trade_id`;

/**
 * Der Zeitraum `m` der Mitgliedschaft enthält das Handelsdatum des Trades `t`. Die Zeiträume sind die
 * der Lesefunktion „Mitgliedschaften zu einem Datum“ mit Korrekturen (`membershipPeriods`), die Suche
 * nach dem Zeitraum, der den Tag enthält, ergibt dieselben Sitze wie `membershipsOn`. Einzige Stelle
 * für Ausschuss-Seite, Trade-Seite und die Facette „Ausschuss am Handelsdatum“.
 */
// Vakanzen aus Korrekturen (`sitz` = 'null') sind keine Mitgliedschaft.
const ON_TRADE_DATE = `m.bioguide = t.bioguide AND m.sitz <> 'null' AND t."transactionDate" = date(t."transactionDate") AND t."transactionDate" >= m.von AND t."transactionDate" < m.bis`;

function readCopy(db: Database): ReadCopy {
  const allTrades = db.prepare(`SELECT * FROM trades ORDER BY ${TRADE_ORDER}`);
  const allProblems = db.prepare("SELECT schluessel, zeitpunkt, titel, text FROM meldungen");
  const allMembers = db.prepare(
    "SELECT a.bioguide, a.profil, (SELECT count(*) FROM trades t WHERE t.bioguide = a.bioguide) AS anzahl FROM abgeordnete a",
  );
  const oneMember = db.prepare("SELECT profil FROM abgeordnete WHERE bioguide = ?");
  const memberTrades = db.prepare(`SELECT * FROM trades WHERE bioguide = ? ORDER BY ${TRADE_ORDER}`);
  const memberSeats = db.prepare(
    "SELECT m.*, c.name, c.kammer, c.oberausschuss, c.aktiv FROM mitgliedschaften m JOIN ausschuesse c USING (code) WHERE m.bioguide = ? ORDER BY m.code, m.von",
  );
  const allCommittees = db.prepare(
    "SELECT c.*, (SELECT count(*) FROM mitgliedschaften m WHERE m.code = c.code AND m.sitz <> 'null' AND m.von <= ? AND ? < m.bis) AS anzahl FROM ausschuesse c ORDER BY c.code",
  );
  const oneCommittee = db.prepare("SELECT * FROM ausschuesse WHERE code = ?");
  const subcommittees = db.prepare("SELECT * FROM ausschuesse WHERE oberausschuss = ? ORDER BY name");
  const committeeSeats = db.prepare(
    "SELECT m.*, a.profil FROM mitgliedschaften m JOIN abgeordnete a USING (bioguide) WHERE m.code = ? AND m.sitz <> 'null' ORDER BY m.von, m.bioguide",
  );
  // Trades, deren Handelsdatum in einen Zeitraum der Mitgliedschaft fällt.
  const committeeTrades = db.prepare(
    `SELECT t.* FROM trades t JOIN mitgliedschaften m ON ${ON_TRADE_DATE} WHERE m.code = ? ORDER BY ${TRADE_ORDER}`,
  );
  const seatsOnTradeDate = `SELECT t.trade_id, m.*, c.name, c.kammer, c.oberausschuss, c.aktiv FROM trades t JOIN mitgliedschaften m ON ${ON_TRADE_DATE} JOIN ausschuesse c USING (code)`;
  const allSeatsOnTradeDate = db.prepare(`${seatsOnTradeDate} ORDER BY t.trade_id, m.code`);
  const tradeSeatsOnTradeDate = db.prepare(`${seatsOnTradeDate} WHERE t.trade_id = ? ORDER BY m.code`);
  const oneTrade = db.prepare("SELECT * FROM trades WHERE trade_id = ?");
  const filingTrades = db.prepare(
    `SELECT * FROM trades WHERE ptr_id = ? AND trade_id <> ? ORDER BY ${TRADE_ORDER}`,
  );
  const changes = symbolChanges(
    db.prepare("SELECT alt, neu, datum FROM tickerwechsel").all() as unknown as SymbolChange[],
  );
  const series = db.prepare(
    "SELECT datum AS date, schluss AS close FROM kurse WHERE symbol = ? ORDER BY datum",
  );
  const classificationRows = db.prepare(
    "SELECT seit, wert FROM klassifikation WHERE symbol = ? ORDER BY seit",
  );
  const latestTradeDate = db.prepare(
    `SELECT max("transactionDate") AS tag FROM trades WHERE "symbol" = ? AND "transactionDate" = date("transactionDate")`,
  );
  const tradesWithSymbols = db.prepare(
    `SELECT * FROM trades WHERE "symbol" IN (SELECT value FROM json_each(?)) ORDER BY ${TRADE_ORDER}`,
  );
  return {
    builtAt: metaValue(db, "gebaut_am") ?? "",
    sources: JSON.parse(metaValue(db, "quellen") ?? "{}"),
    listProblems: () => allProblems.all() as unknown as Problem[],
    listMembers: () =>
      (allMembers.all() as { bioguide: string; profil: string; anzahl: number }[]).map((row) => ({
        bioguide: row.bioguide,
        profile: JSON.parse(row.profil),
        tradeCount: row.anzahl,
      })),
    member(bioguide) {
      const row = oneMember.get(bioguide) as { profil: string } | undefined;
      if (!row) return null;
      const trades = (memberTrades.all(bioguide) as TradeRecord[]).map(toTrade);
      const mitgliedschaften = (memberSeats.all(bioguide) as unknown as CommitteeRow[]).map((r) => ({
        ...toMembership(r),
        committee: toCommittee(r),
      }));
      return { bioguide, profile: JSON.parse(row.profil), trades, mitgliedschaften };
    },
    listCommittees: (day) =>
      (allCommittees.all(day, day) as unknown as (CommitteeRow & { anzahl: number })[]).map((r) => ({
        ...toCommittee(r),
        mitglieder: r.anzahl,
      })),
    committee(code) {
      const row = oneCommittee.get(code) as unknown as CommitteeRow | undefined;
      if (!row) return null;
      const parent = row.oberausschuss
        ? (oneCommittee.get(row.oberausschuss) as unknown as CommitteeRow | undefined)
        : undefined;
      return {
        committee: toCommittee(row),
        parent: parent ? toCommittee(parent) : null,
        unterausschuesse: (subcommittees.all(code) as unknown as CommitteeRow[]).map(toCommittee),
        mitglieder: (committeeSeats.all(code) as unknown as (CommitteeRow & { profil: string })[]).map(
          (r) => ({
            ...toMembership(r),
            seat: JSON.parse(r.sitz) as Seat, // ohne Vakanzen aus Korrekturen, siehe Abfrage
            profile: JSON.parse(r.profil),
          }),
        ),
        trades: (committeeTrades.all(code) as TradeRecord[]).map(toTrade),
      };
    },
    membershipsOnTradeDate(tradeId) {
      const rows = tradeId === undefined ? allSeatsOnTradeDate.all() : tradeSeatsOnTradeDate.all(tradeId);
      return (rows as unknown as (CommitteeRow & { trade_id: string })[]).map((r) => ({
        tradeId: r.trade_id,
        ...toMembership(r),
        seat: JSON.parse(r.sitz) as Seat, // ON_TRADE_DATE schließt Vakanzen aus
        committee: toCommittee(r),
      }));
    },
    trade(tradeId) {
      const row = oneTrade.get(tradeId) as TradeRecord | undefined;
      if (!row) return null;
      const trade = toTrade(row);
      const others = filingTrades.all(trade.ptrId, tradeId) as TradeRecord[];
      return { trade, otherTrades: others.map(toTrade) };
    },
    resolveSymbol: changes.resolve,
    prices: (symbol) => series.all(symbol) as unknown as PricePoint[],
    classification(symbol) {
      const rows = (from: string) => classificationRows.all(from) as { seit: string; wert: string }[];
      // Je Stand einmal, auch wenn ein Symbol mehrmals vergeben wurde.
      const found = new Map<string, { seit: string; wert: string }>();
      for (const { symbol: from, von, bis } of changes.spans(symbol)) {
        for (const r of rows(from))
          if ((von === null || r.seit >= von) && (bis === null || r.seit < bis))
            found.set(`${from} ${r.seit}`, r);
      }
      return [...found.values()]
        .sort((a, b) => (a.seit < b.seit ? -1 : a.seit > b.seit ? 1 : 0))
        .map((r) => ({ seit: r.seit, wert: JSON.parse(r.wert) }));
    },
    security(symbol) {
      const day = (latestTradeDate.get(symbol) as { tag: string | null } | undefined)?.tag;
      const target = changes.resolve(symbol, day);
      const candidates = changes.spans(target).map((span) => span.symbol);
      const trades = (tradesWithSymbols.all(JSON.stringify(candidates)) as TradeRecord[])
        .map(toTrade)
        .filter((t) => changes.resolve(t.symbol as string, t.transactionDate) === target);
      return { symbol: target, trades };
    },
    listPtrFilings() {
      const filings = new Map<string, PtrFiling>();
      for (const row of allTrades.all() as TradeRecord[]) {
        const trade = toTrade(row);
        let filing = filings.get(trade.ptrId);
        if (!filing) {
          filing = {
            ptrId: trade.ptrId,
            link: trade.link,
            chamber: trade.chamber,
            bioguide: trade.bioguide,
            disclosureDate: trade.disclosureDate,
            politicianId: trade.politicianId,
            name: trade.name,
            district: trade.district,
            trades: [],
          };
          filings.set(trade.ptrId, filing);
        }
        filing.trades.push(trade);
      }
      return [...filings.values()];
    },
  };
}

/** Eine Zeile der Tabelle `trades`. */
type TradeRecord = Record<string, string | number | null>;

function toTrade(row: TradeRecord): Trade {
  const von = row.betrag_von as number | null;
  const gains = row.kapitalertrag_ueber_200;
  const trade = {
    tradeId: row.trade_id,
    ptrId: row.ptr_id,
    chamber: row.chamber,
    link: row.link,
    bioguide: row.bioguide ?? null,
    ...Object.fromEntries(TEXT_FIELDS.map((field) => [field, row[field] ?? null])),
    amount: von === null ? null : { von, bis: row.betrag_bis as number | null },
    capitalGainsOver200: gains === null ? null : gains === 1,
    original: JSON.parse(row.original as string),
  };
  return trade as Trade;
}

interface CommitteeRow {
  code: string;
  name: string;
  kammer: Committee["kammer"];
  oberausschuss: string | null;
  aktiv: number;
  bioguide: string;
  von: string;
  bis: string;
  sitz: string;
  korrektur: string | null;
}

const toCommittee = (r: CommitteeRow): Committee => ({
  code: r.code,
  name: r.name,
  kammer: r.kammer,
  oberausschuss: r.oberausschuss,
  aktiv: r.aktiv === 1,
});

const toMembership = (r: CommitteeRow): MembershipRow => ({
  bioguide: r.bioguide,
  code: r.code,
  von: r.von,
  bis: r.bis,
  seat: JSON.parse(r.sitz),
  korrektur: r.korrektur === null ? null : JSON.parse(r.korrektur),
});
