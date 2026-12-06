import type { Member, Problem, Trade } from "../../shared/api.ts";
import { TRADES_SINCE, tradeRowSchema, type ValidTradeRow } from "../../shared/fmp.ts";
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
 * und wird zum Problem, auch wenn spätere Wochenabrufe sein Meldedatum nicht mehr abdecken.
 * Fehlerhafte Zeilen in diesem Wochenabruf schützen ihre PTR-Meldung, ohne lesbaren `link` alle.
 *
 * Zuordnung: Die BioGuide-ID steht im ID-Feld `senateID`, auch frühere IDs eines Profils
 * (`bioguide_previous`) passen. Fehlt die ID, gilt der Sitz aus `district` (`holderOfSeat`). Ohne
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
  const holderOfSeat = createSeatLookup(members);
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
    for (const [, { body, abrufzeit }] of [...pages].sort(([a], [b]) => a - b)) {
      for (const row of parseRows(body) ?? []) {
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
        : holderOfSeat(chamber, row.district, row.transactionDate, row.disclosureDate);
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
    if (protocol.art === "woechentlich" && protocol.vollstaendig) {
      weekly.push({ chamber, index, from: protocol.zeitgrenze, at: protocol.ende, bad });
    }
  }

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
    if (!week) {
      delivered.push(trade);
      if (trade.bioguide === null) {
        log.report({
          schluessel: `nicht-zugeordnet:${trade.chamber}:${trade.senateID || `ohne-id:${hash16(name)}`}`,
          zeitpunkt: firstSeen,
          titel: `Nicht zugeordnet: ${name}`,
          text: `${trade.senateID ? `Zur ID „${trade.senateID}“ gibt es kein Profil.` : "FMP liefert keine Politiker-ID."} Die Trades von ${name} (${trade.chamber === "house" ? "House" : "Senate"}) werden gespeichert und angezeigt, aber keinem Profil zugeordnet, bis ein Profil mit dieser BioGuide-ID entsteht.\n\nErste PTR-Meldung ${trade.link}`,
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

/** Ein vollständiger Wochenabruf, gegen den „nicht mehr geliefert“ geprüft wird. */
interface WeeklyFetch {
  chamber: Chamber;
  /** Position in der Laufreihenfolge. */
  index: number;
  /** Zeitgrenze: Trades mit älterem Meldedatum deckt der Abruf nicht ab. */
  from: string;
  at: string;
  bad: { links: Set<string>; withoutLink: boolean };
}

/** Sitz laut FMP-Feld `district`: im House Staat und zweistellige Nummer (`OH04`, at-large `00`), im Senat der Staat. */
const SEAT_FORMAT: Record<Chamber, RegExp> = { house: /^[A-Z]{2}\d{2}$/, senate: /^[A-Z]{2}$/ };
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Inhaber eines Sitzes laut den Amtszeiten der Profile. Die BioGuide-ID gibt es nur, wenn genau ein
 * Profil den Sitz an allen genannten Tagen innehat (Handels- und Meldedatum); so führen weder ein
 * Inhaberwechsel noch ein neu zugeschnittener Wahlkreis zu einer falschen Zuordnung. Im Senat hat
 * ein Staat zwei Sitze, eindeutig ist er dort nur, wenn einer unbesetzt ist.
 */
function createSeatLookup(members: readonly Member[]) {
  const terms = new Map<string, { bioguide: string; start: string; end: string }[]>();
  for (const { bioguide, profile } of members) {
    for (const { type, state, district, start, end } of profile.terms) {
      const seat =
        type === "rep" ? `house:${state}${String(district ?? 0).padStart(2, "0")}` : `senate:${state}`;
      terms.set(seat, [...(terms.get(seat) ?? []), { bioguide, start, end }]);
    }
  }
  return (chamber: Chamber, district: unknown, ...days: (string | null | undefined)[]): string | null => {
    if (typeof district !== "string" || !SEAT_FORMAT[chamber].test(district)) return null;
    const seatTerms = terms.get(`${chamber}:${district}`) ?? [];
    let holder: string | undefined;
    for (const day of days) {
      if (!day || !DAY.test(day)) return null;
      // Eine Amtszeit endet an ihrem `end`-Tag (wie `servingOn`).
      const onDay = new Set(seatTerms.filter((t) => t.start <= day && day < t.end).map((t) => t.bioguide));
      const [only] = onDay;
      if (onDay.size !== 1 || (holder !== undefined && only !== holder)) return null;
      holder = only;
    }
    return holder ?? null;
  };
}
