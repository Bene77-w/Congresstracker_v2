import type { Member, Problem, Trade } from "../../shared/api.ts";
import { addDays, isoDate, TRADES_SINCE, tradeRowSchema, type ValidTradeRow } from "../../shared/fmp.ts";
import { CONGRESS_119_START } from "../../shared/legislators.ts";
import { type Chamber, hash16, numberTrades, ptrId, TRADE_FIELDS } from "../../shared/trade-id.ts";
import { checkRow, createProblemLog, parseRows } from "../fmp/entry-check.ts";
import { readRawRecords } from "../fmp/raw-data.ts";
import { rawFileOf, readProtocols } from "../fmp/runs.ts";

/**
 * Berechnet Trade-Bestand und Probleme allein aus den Rohdaten: je Lauf und Kammer die Seiten des
 * angenommenen Versuchs in Lieferreihenfolge, gültige Zeilen mit laufender Nummer. Trades, die vor
 * dem Beginn des Bestands gemeldet wurden, liefert FMP auf der letzten Seite mit; sie bleiben draußen.
 * Fehlerhafte Zeilen und unbekannte Felder werden zu Problemen, die gültigen Zeilen zählen trotzdem.
 * Ein Problem steht einmal da, mit dem Zeitpunkt seines ersten Auftretens.
 *
 * „Nicht mehr geliefert“ (Glossar): Fehlt ein Trade in einem vollständigen Wochenabruf seiner Kammer
 * nach seiner letzten Lieferung, obwohl sein Meldedatum in dessen Zeitraum liegt, bleibt er draußen
 * und wird zum Problem, auch wenn spätere Wochenabrufe sein Meldedatum nicht mehr abdecken. Endet der
 * Abruf mit „ende der daten“, deckt er nur Meldedaten nach dem ältesten gelieferten ab; steigt das
 * Meldedatum innerhalb des Abrufs, deckt er nichts ab. Beides wird gemeldet.
 * Fehlerhafte Zeilen in diesem Wochenabruf schützen ihre PTR-Meldung, ohne lesbaren `link` alle.
 *
 * Zuordnung: Die BioGuide-ID steht im ID-Feld `senateID`, auch frühere IDs eines Profils
 * (`bioguide_previous`) passen. Fehlt die ID, gilt im House der Wahlkreis (`holderOfHouseSeat`), sonst
 * die Person der übrigen Trades derselben PTR-Meldung (`assignWithinPtr`). Ohne
 * passendes Profil ist ein Trade „nicht zugeordnet“; je Person (ID, ohne ID der Name) entsteht eine
 * Meldung.
 */
export function rebuildTrades(
  fmpRaw: string,
  members: readonly Member[],
): { trades: Trade[]; problems: Problem[] } {
  const memberOf = new Map<string, string>();
  for (const { bioguide, profile } of members) {
    for (const previous of profile.bioguide_previous ?? []) memberOf.set(previous, bioguide);
  }
  for (const { bioguide } of members) memberOf.set(bioguide, bioguide);
  const holderOfHouseSeat = createHouseSeatLookup(members);
  const trades = new Map<string, { trade: Trade; lastSeen: number; firstSeen: string }>();
  const log = createProblemLog();
  const weekly: WeeklyFetch[] = [];

  for (const [index, { run, protocol }] of readProtocols(fmpRaw).entries()) {
    if (protocol.angenommenerVersuch === null) continue;
    const { endpunkt, kammer: chamber } = protocol;
    const bad = { links: new Set<string>(), withoutLink: false };
    const known = new Set<string>(["link", ...TRADE_FIELDS[chamber]]);
    const pages = new Map<number, { body: string; abrufzeit: string }>();
    for (const record of readRawRecords(rawFileOf(run, endpunkt))) {
      if (
        record.versuch !== protocol.angenommenerVersuch ||
        record.rolle !== "seite" ||
        record.seite === undefined ||
        record.status !== 200
      )
        continue;
      pages.set(record.seite, record); // bei Wiederholung zählt die letzte Antwort der Seite
    }
    const rows: { row: ValidTradeRow; abrufzeit: string }[] = [];
    const dates: string[] = []; // lesbare Meldedaten in Lieferreihenfolge, auch aus fehlerhaften Zeilen
    for (const [, { body, abrufzeit }] of [...pages].sort(([a], [b]) => a - b)) {
      for (const row of parseRows(body) ?? []) {
        const day = isoDate.safeParse(row.disclosureDate);
        if (day.success) dates.push(day.data);
        const valid = checkRow(row, {
          endpoint: endpunkt,
          fields: known,
          schema: tradeRowSchema,
          abrufzeit,
          log,
        });
        if (valid) rows.push({ row: valid as ValidTradeRow, abrufzeit });
        else if (typeof row.link === "string" && row.link) bad.links.add(row.link);
        else bad.withoutLink = true;
      }
    }
    for (const [i, { row, tradeId }] of numberTrades(
      chamber,
      rows.map((r) => r.row),
    ).entries()) {
      if (row.disclosureDate < TRADES_SINCE) continue;
      const fields = Object.fromEntries(TRADE_FIELDS[chamber].map((field) => [field, row[field] ?? null]));
      const bioguide = row.senateID
        ? (memberOf.get(row.senateID) ?? null)
        : chamber === "house"
          ? holderOfHouseSeat(row.district, row.transactionDate, row.disclosureDate)
          : null;
      const trade = {
        tradeId,
        ptrId: ptrId(row.link),
        chamber,
        link: row.link,
        bioguide,
        ...fields,
      } as Trade;
      const firstSeen = trades.get(tradeId)?.firstSeen ?? rows[i]?.abrufzeit ?? "";
      trades.set(tradeId, { trade, lastSeen: index, firstSeen });
    }
    const rising = firstRise(dates);
    const oldest = dates.reduce<string | undefined>((a, b) => (a === undefined || b < a ? b : a), undefined);
    const where = `${endpunkt} im Lauf ${run.laufId}`;
    const weeklyFetch = protocol.art === "woechentlich";
    if (rising)
      log.report({
        schluessel: `meldedatum-steigt:${run.laufId}:${endpunkt}`,
        zeitpunkt: protocol.ende,
        titel: `Abruf von ${endpunkt} nicht nach Meldedatum sortiert`,
        text: `Das Meldedatum stieg innerhalb des Abrufs von ${where} von ${rising.from} auf ${rising.to}. Abruf und Neubau setzen voraus, dass FMP nach Meldedatum absteigend liefert; ob der Abruf bis zur Zeitgrenze ${protocol.zeitgrenze} reicht, ist deshalb nicht belegt.${weeklyFetch ? " Aus diesem Wochenabruf gilt kein Trade als „nicht mehr geliefert“." : ""}`,
      });
    const endedEarly = protocol.vollstaendig && protocol.grund === "ende der daten";
    if (endedEarly)
      log.report({
        schluessel: `abruf-frueh-beendet:${run.laufId}:${endpunkt}`,
        zeitpunkt: protocol.ende,
        titel: `Abruf von ${endpunkt} endete vor der Zeitgrenze`,
        text: `FMP lieferte im Abruf von ${where} ab Seite ${Math.max(...pages.keys())} keine Trades mehr, bevor die Zeitgrenze ${protocol.zeitgrenze} erreicht war. ${oldest ? `Ältestes geliefertes Meldedatum ${oldest}; Trades, die FMP zwischen Zeitgrenze und diesem Tag gemeldet hat, fehlen eventuell bis zum nächsten vollständigen Abruf.` : "Keine gelieferte Zeile hatte ein lesbares Meldedatum."}${weeklyFetch ? ` ${oldest ? `Aus diesem Wochenabruf gelten nur Trades mit Meldedatum nach dem ${oldest} als „nicht mehr geliefert“.` : "Aus diesem Wochenabruf gilt kein Trade als „nicht mehr geliefert“."}` : ""}`,
      });
    if (weeklyFetch && protocol.vollstaendig && !rising) {
      // Ende der Daten deckt nur Meldedaten nach dem ältesten gelieferten ab: Auf der leeren Seite
      // können weitere Trades vom selben Tag gestanden haben.
      const from = endedEarly ? oldest && max(protocol.zeitgrenze, addDays(oldest, 1)) : protocol.zeitgrenze;
      if (from) weekly.push({ chamber, index, from, at: protocol.ende, bad });
    }
  }

  assignWithinPtr(trades.values());

  const delivered: Trade[] = [];
  for (const { trade, lastSeen, firstSeen } of trades.values()) {
    // Der erste vollständige Wochenabruf nach der letzten Lieferung, der ihn hätte liefern müssen.
    const week = weekly.find(
      (w) =>
        w.chamber === trade.chamber &&
        lastSeen < w.index &&
        (trade.disclosureDate ?? "") >= w.from &&
        !w.bad.withoutLink &&
        !w.bad.links.has(trade.link),
    );
    const name = [trade.firstName, trade.lastName].filter(Boolean).join(" ") || trade.office || "unbekannt";
    const chamberName = trade.chamber === "house" ? "House" : "Senate";
    if (!week) {
      delivered.push(trade);
      if (trade.bioguide === null) {
        log.report({
          schluessel: `nicht-zugeordnet:${trade.chamber}:${trade.senateID || `ohne-id:${hash16(name)}`}`,
          zeitpunkt: firstSeen,
          titel: `Nicht zugeordnet: ${name}`,
          text: `${
            trade.senateID
              ? `Zur ID „${trade.senateID}“ gibt es kein Profil. Die Trades von ${name} (${chamberName}) werden gespeichert und angezeigt, aber keinem Profil zugeordnet, bis ein Profil mit dieser BioGuide-ID entsteht.`
              : `FMP liefert keine Politiker-ID, und der Wahlkreis ergibt keinen eindeutigen Abgeordneten (nur im House ab dem 119. Kongress). Diese Trades von ${name} (${chamberName}) werden gespeichert und angezeigt, aber keinem Profil zugeordnet.`
          }\n\nErste PTR-Meldung ${trade.link}`,
        });
      }
      continue;
    }
    log.report({
      schluessel: `nicht-mehr-geliefert:${trade.tradeId}`,
      zeitpunkt: week.at,
      titel: `Nicht mehr geliefert: ${trade.symbol || trade.assetDescription || "Trade"} von ${name}`,
      text: `Der vollständige Wochenabruf von ${week.at} enthielt diesen Trade nicht mehr. Er ist aus der Lesekopie entfernt, in den Rohdaten bleibt er erhalten; liefert ein späterer Abruf ihn wieder, ist er zurück. Eine geänderte Zeile bei FMP erscheint als neuer Trade.\n\nMeldedatum ${trade.disclosureDate}, Handelsdatum ${trade.transactionDate ?? "–"}, ${trade.type ?? "–"}, ${trade.amount ?? "–"}\nPTR-Meldung ${trade.link}\nTrade-ID ${trade.tradeId}`,
    });
  }
  return { trades: delivered, problems: log.list() };
}

const max = (a: string, b: string) => (a > b ? a : b);

/**
 * Erster Anstieg der Meldedaten in Lieferreihenfolge. FMP liefert nach Meldedatum absteigend (#54: in
 * den Rohdaten der Inbetriebnahme ohne Ausnahme); steigt es doch, belegt der Abruf seine Zeitgrenze nicht.
 */
function firstRise(dates: readonly string[]): { from: string; to: string } | undefined {
  let previous: string | undefined;
  for (const day of dates) {
    if (previous !== undefined && day > previous) return { from: previous, to: day };
    previous = day;
  }
  return undefined;
}

/** Ein vollständiger Wochenabruf, gegen den „nicht mehr geliefert“ geprüft wird. */
interface WeeklyFetch {
  chamber: Chamber;
  /** Position in der Laufreihenfolge. */
  index: number;
  /** Ältestes abgedecktes Meldedatum: die Zeitgrenze, bei Ende der Daten der Tag nach dem ältesten gelieferten. */
  from: string;
  at: string;
  bad: { links: Set<string>; withoutLink: boolean };
}

/**
 * Eine PTR-Meldung stammt von genau einer Person. Ergeben die zugeordneten Trades einer Meldung genau
 * ein Profil, gilt es auch für ihre Trades ohne ID, denen Wahlkreis oder Datum keine Zuordnung gaben.
 * Trades mit unbekannter ID bleiben unberührt; die ID widerspricht dann der Meldung.
 */
function assignWithinPtr(entries: Iterable<{ trade: Trade }>) {
  const list = [...entries];
  const assignedIn = new Map<string, Set<string>>();
  for (const { trade } of list) {
    if (trade.bioguide === null) continue;
    assignedIn.set(trade.ptrId, (assignedIn.get(trade.ptrId) ?? new Set()).add(trade.bioguide));
  }
  for (const { trade } of list) {
    const people = assignedIn.get(trade.ptrId);
    if (trade.bioguide === null && !trade.senateID && people?.size === 1)
      trade.bioguide = [...people][0] ?? null;
  }
}

/** Wahlkreis laut FMP-Feld `district`: Staat und zweistellige Nummer (`OH04`, at-large `00`). */
const HOUSE_SEAT = /^[A-Z]{2}\d{2}$/;

/**
 * Abgeordneter eines House-Wahlkreises laut den Amtszeiten der Profile. Die BioGuide-ID gibt es nur,
 * wenn genau ein Profil den Wahlkreis am Handels- und am Meldedatum innehat; so führen weder ein
 * Inhaberwechsel noch ein neu zugeschnittener Wahlkreis zu einer falschen Zuordnung. Tage vor dem
 * 119. Kongress ordnen nicht zu, weil die Profile erst ab dort alle Amtszeiten enthalten.
 */
function createHouseSeatLookup(members: readonly Member[]) {
  const terms = new Map<string, { bioguide: string; start: string; end: string }[]>();
  for (const { bioguide, profile } of members) {
    for (const { type, state, district, start, end } of profile.terms) {
      if (type !== "rep" || district === undefined) continue; // ohne Nummer kein bestimmbarer Wahlkreis
      const seat = `${state}${String(district).padStart(2, "0")}`;
      const seatTerms = terms.get(seat) ?? [];
      seatTerms.push({ bioguide, start, end });
      terms.set(seat, seatTerms);
    }
  }
  const holderOn = (seat: string, value: unknown): string | null => {
    const day = isoDate.safeParse(value);
    if (!day.success || day.data < CONGRESS_119_START) return null;
    // Eine Amtszeit endet an ihrem `end`-Tag (wie `servingOn`).
    const holders = new Set(
      (terms.get(seat) ?? []).filter((t) => t.start <= day.data && day.data < t.end).map((t) => t.bioguide),
    );
    return holders.size === 1 ? ([...holders][0] ?? null) : null;
  };
  return (district: unknown, transactionDate: unknown, disclosureDate: unknown): string | null => {
    if (typeof district !== "string" || !HOUSE_SEAT.test(district)) return null;
    const holder = holderOn(district, transactionDate);
    return holder !== null && holder === holderOn(district, disclosureDate) ? holder : null;
  };
}
