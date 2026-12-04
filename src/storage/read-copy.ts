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
  Member,
  MembershipRow,
  Problem,
  PtrFiling,
  ReadCopyState,
  Trade,
} from "../shared/api.ts";
import { TRADE_FIELDS, type TradeField } from "../shared/trade-id.ts";
import { type Database, openDatabase } from "./sqlite.ts";

/**
 * Schemaversion der Lesekopie. Bei jeder Änderung am Schema erhöhen: Das Dashboard öffnet nur eine
 * Lesekopie mit passender Version, der nächste Joblauf baut sie im neuen Schema.
 */
export const READ_COPY_SCHEMA_VERSION = 4;

const POINTER = "aktuell.json";
const FIELDS: readonly TradeField[] = [...new Set([...TRADE_FIELDS.house, ...TRADE_FIELDS.senate])];
const quoted = (name: string) => `"${name}"`;

export interface ReadCopyContent {
  builtAt: string;
  trades: readonly Trade[];
  /** Jedes Mitglied ab dem 119. Kongress mit dem jüngsten Stand seines Profils. */
  members: readonly Member[];
  /** Jeder Ausschuss des Verzeichnisses mit seinem jüngsten Stand. */
  committees: readonly Committee[];
  /** Zeiträume der Mitgliedschaften der Mitglieder. */
  memberships: readonly MembershipRow[];
  /** Probleme, die sich aus den Rohdaten ergeben, etwa fehlerhafte Zeilen. */
  problems: readonly Problem[];
}

/**
 * Baut eine Lesekopie unter eigenem Dateinamen und schaltet danach den Verweis um. Ältere Lesekopien
 * außer der bisher aktiven werden entfernt. Scheitert der Bau, bleibt die bisherige aktiv.
 */
export function publishReadCopy(dir: string, name: string, content: ReadCopyContent): void {
  const file = `lesekopie-${name}.sqlite`;
  mkdirSync(dir, { recursive: true });
  const tmp = join(dir, `${file}.tmp`);
  rmSync(tmp, { force: true });
  const db = openDatabase(tmp);
  try {
    writeSchema(db);
    writeContent(db, content);
  } finally {
    db.close();
  }
  renameSync(tmp, join(dir, file));

  const previous = readPointer(dir);
  writeFileSync(join(dir, `${POINTER}.tmp`), JSON.stringify({ datei: file }));
  renameSync(join(dir, `${POINTER}.tmp`), join(dir, POINTER));

  for (const old of readdirSync(dir)) {
    if (old.startsWith("lesekopie-") && old !== file && old !== previous)
      rmSync(join(dir, old), { force: true });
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
      ${FIELDS.map((field) => `${quoted(field)} TEXT`).join(",\n      ")}
    );
    CREATE INDEX trades_ptr ON trades (ptr_id);
    CREATE INDEX trades_bioguide ON trades (bioguide);
    CREATE TABLE abgeordnete (bioguide TEXT PRIMARY KEY, profil TEXT NOT NULL);
    CREATE TABLE ausschuesse (code TEXT PRIMARY KEY, name TEXT NOT NULL, kammer TEXT NOT NULL, oberausschuss TEXT, aktiv INTEGER NOT NULL);
    CREATE TABLE mitgliedschaften (bioguide TEXT NOT NULL, code TEXT NOT NULL, von TEXT NOT NULL, bis TEXT NOT NULL, sitz TEXT NOT NULL);
    CREATE INDEX mitgliedschaften_code ON mitgliedschaften (code);
    CREATE INDEX mitgliedschaften_bioguide ON mitgliedschaften (bioguide);
    CREATE TABLE meldungen (schluessel TEXT PRIMARY KEY, zeitpunkt TEXT NOT NULL, titel TEXT NOT NULL, text TEXT NOT NULL);
  `);
}

function writeContent(db: Database, content: ReadCopyContent) {
  const meta = db.prepare("INSERT INTO meta VALUES (?, ?)");
  const columns = ["trade_id", "ptr_id", "chamber", "link", "bioguide", ...FIELDS.map(quoted)];
  const insert = db.prepare(
    `INSERT INTO trades (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
  );
  db.exec("BEGIN");
  meta.run("schema_version", String(READ_COPY_SCHEMA_VERSION));
  meta.run("gebaut_am", content.builtAt);
  for (const t of content.trades) {
    insert.run(t.tradeId, t.ptrId, t.chamber, t.link, t.bioguide, ...FIELDS.map((field) => t[field]));
  }
  const member = db.prepare("INSERT INTO abgeordnete VALUES (?, ?)");
  for (const m of content.members) member.run(m.bioguide, JSON.stringify(m.profile));
  const committee = db.prepare("INSERT INTO ausschuesse VALUES (?, ?, ?, ?, ?)");
  for (const c of content.committees)
    committee.run(c.code, c.name, c.kammer, c.oberausschuss, c.aktiv ? 1 : 0);
  const membership = db.prepare("INSERT INTO mitgliedschaften VALUES (?, ?, ?, ?, ?)");
  for (const m of content.memberships)
    membership.run(m.bioguide, m.code, m.von, m.bis, JSON.stringify(m.seat));
  const problem = db.prepare("INSERT INTO meldungen VALUES (?, ?, ?, ?)");
  for (const p of content.problems) problem.run(p.schluessel, p.zeitpunkt, p.titel, p.text);
  db.exec("COMMIT");
}

function readPointer(dir: string): string | null {
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(dir, POINTER), "utf8"));
    const file = (parsed as { datei?: unknown }).datei;
    return typeof file === "string" ? file : null;
  } catch {
    return null;
  }
}

/** Lesender Zugriff auf eine veröffentlichte Lesekopie. */
export interface ReadCopy {
  builtAt: string;
  listPtrFilings(): PtrFiling[];
  listProblems(): Problem[];
  /** Alle Mitglieder mit der Zahl ihrer Trades. */
  listMembers(): (Member & { tradeCount: number })[];
  /** Ein Mitglied mit seinen Trades (neueste zuerst) und Mitgliedschaften, `null` ohne Profil. */
  member(
    bioguide: string,
  ): (Member & { trades: Trade[]; mitgliedschaften: (MembershipRow & { committee: Committee })[] }) | null;
  /** Alle Ausschüsse mit der Zahl ihrer Mitglieder am Tag `day`. */
  listCommittees(day: string): (Committee & { mitglieder: number })[];
  /** Ein Ausschuss mit Unterausschüssen, Mitgliedschaften und den Trades während der Mitgliedschaft. */
  committee(code: string): {
    committee: Committee;
    parent: Committee | null;
    unterausschuesse: Committee[];
    mitglieder: (MembershipRow & { profile: Member["profile"] })[];
    trades: Trade[];
  } | null;
}

export type ReadCopyLookup = { state: "ok"; readCopy: ReadCopy } | Exclude<ReadCopyState, { state: "ok" }>;

/**
 * Liefert die aktive Lesekopie. Wird der Verweis umgeschaltet, öffnet der nächste Aufruf die neue
 * Datei; eine Lesekopie mit anderer Schemaversion wird nicht geöffnet.
 */
export function createReadCopySource(dir: string): { current(): ReadCopyLookup } {
  let open: { file: string; mtimeMs: number; lookup: ReadCopyLookup; db?: Database } | undefined;

  return {
    current() {
      const pointerPath = join(dir, POINTER);
      if (!existsSync(pointerPath)) return { state: "missing" };
      const mtimeMs = statSync(pointerPath).mtimeMs;
      const file = readPointer(dir);
      if (!file || !existsSync(join(dir, file))) return { state: "missing" };
      if (open && open.file === file && open.mtimeMs === mtimeMs) return open.lookup;

      open?.db?.close();
      const db = openDatabase(join(dir, file), { readOnly: true });
      const version = metaValue(db, "schema_version");
      const found = version === null ? null : Number(version);
      if (found !== READ_COPY_SCHEMA_VERSION) {
        db.close();
        open = {
          file,
          mtimeMs,
          lookup: { state: "incompatible", found, expected: READ_COPY_SCHEMA_VERSION },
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

const TRADE_ORDER = `"disclosureDate" DESC, "lastName", "firstName", ptr_id, "transactionDate" DESC, "symbol", trade_id`;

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
    "SELECT c.*, (SELECT count(*) FROM mitgliedschaften m WHERE m.code = c.code AND m.von <= ? AND ? < m.bis) AS anzahl FROM ausschuesse c ORDER BY c.code",
  );
  const oneCommittee = db.prepare("SELECT * FROM ausschuesse WHERE code = ?");
  const subcommittees = db.prepare("SELECT * FROM ausschuesse WHERE oberausschuss = ? ORDER BY name");
  const committeeSeats = db.prepare(
    "SELECT m.*, a.profil FROM mitgliedschaften m JOIN abgeordnete a USING (bioguide) WHERE m.code = ? ORDER BY m.von, m.bioguide",
  );
  // Trades, deren Handelsdatum in einen Zeitraum der Mitgliedschaft fällt.
  const committeeTrades = db.prepare(
    `SELECT t.* FROM trades t JOIN mitgliedschaften m ON m.bioguide = t.bioguide WHERE m.code = ? AND t."transactionDate" >= m.von AND t."transactionDate" < m.bis ORDER BY ${TRADE_ORDER}`,
  );
  return {
    builtAt: metaValue(db, "gebaut_am") ?? "",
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
      const trades = (memberTrades.all(bioguide) as Record<string, string | null>[]).map(toTrade);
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
            profile: JSON.parse(r.profil),
          }),
        ),
        trades: (committeeTrades.all(code) as Record<string, string | null>[]).map(toTrade),
      };
    },
    listPtrFilings() {
      const filings = new Map<string, PtrFiling>();
      for (const row of allTrades.all() as Record<string, string | null>[]) {
        const trade = toTrade(row);
        let filing = filings.get(trade.ptrId);
        if (!filing) {
          filing = {
            ptrId: trade.ptrId,
            link: trade.link,
            chamber: trade.chamber,
            bioguide: trade.bioguide,
            disclosureDate: trade.disclosureDate ?? "",
            senateID: trade.senateID,
            firstName: trade.firstName,
            lastName: trade.lastName,
            office: trade.office,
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

function toTrade(row: Record<string, string | null>): Trade {
  const trade = {
    tradeId: row.trade_id,
    ptrId: row.ptr_id,
    chamber: row.chamber,
    link: row.link,
    bioguide: row.bioguide ?? null,
    ...Object.fromEntries(FIELDS.map((field) => [field, row[field] ?? null])),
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
});
