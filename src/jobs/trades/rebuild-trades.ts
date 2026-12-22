import type { Member, Problem, Trade } from "../../shared/api.ts";
import { addDays, isoDate, laterDay } from "../../shared/dates.ts";
import { CONGRESS_119_START } from "../../shared/legislators.ts";
import { hash16, ptrId } from "../../shared/trade-id.ts";
import { amountLabel, TRADE_TYPE_LABELS } from "../../shared/trade-values.ts";
import { createProblemLog } from "../entry-check.ts";
import type { TradeFetch, TradesPort } from "../sources.ts";

/**
 * Berechnet Trade-Bestand und Probleme aus den Abrufen der aktiven Trade-Quelle (Kern, Spec #49).
 * Nur angenommene Abrufe liefern Trades, und nur ab ihrer Zeitgrenze: Davor bringt die letzte Seite
 * einzelne Zeilen mit, deren alte Fassung der Abruf nicht entfernen könnte; umgeschriebene Trades
 * stünden doppelt da. Ein Problem steht einmal da, mit dem Zeitpunkt seines ersten Auftretens.
 *
 * „Nicht mehr geliefert“ (Glossar): Fehlt ein Trade in einem vollständigen Wochenabruf seiner Kammer
 * nach seiner letzten Lieferung, obwohl sein Meldedatum in dem Bereich liegt, den der Abruf abdeckt,
 * bleibt er draußen, auch wenn spätere Wochenabrufe sein Meldedatum nicht mehr abdecken. Je
 * PTR-Meldung und Wochenabruf entsteht dafür eine Meldung (#76). Endete der Abruf vor der Zeitgrenze
 * (Ende der Daten), deckt er nur Meldedaten nach dem ältesten gelieferten ab, mit Meldung (#54):
 * Hinter dem Ende können weitere Trades vom selben Tag gestanden haben. Fehlerhafte Zeilen in diesem
 * Wochenabruf schützen ihre PTR-Meldung, ohne lesbaren Link alle.
 *
 * Zuordnung: Die gelieferte Politiker-ID ist die BioGuide-ID, auch frühere IDs eines Profils
 * (`bioguide_previous`) passen. Fehlt die ID, gilt im House der Wahlkreis (`holderOfHouseSeat`), sonst
 * die Person der übrigen Trades derselben PTR-Meldung (`assignWithinPtr`). Ohne
 * passendes Profil ist ein Trade „nicht zugeordnet“; je Person (ID, ohne ID der Name) entsteht eine
 * Meldung.
 */
export function rebuildTrades(
  trades: TradesPort,
  label: string,
  members: readonly Member[],
): { trades: Trade[]; problems: Problem[] } {
  const memberOf = new Map<string, string>();
  for (const { bioguide, profile } of members) {
    for (const previous of profile.bioguide_previous ?? []) memberOf.set(previous, bioguide);
  }
  for (const { bioguide } of members) memberOf.set(bioguide, bioguide);
  const holderOfHouseSeat = createHouseSeatLookup(members);
  const current = new Map<string, { trade: Trade; lastSeen: number; firstSeen: string }>();
  const log = createProblemLog();
  // Je Abruf nur, was „nicht mehr geliefert“ braucht; die Trades hält allein `current`.
  const fetches: (Omit<TradeFetch, "trades"> & { abgedecktAb: string | null })[] = [];

  for (const { trades: deliveries, ...fetched } of trades.replay(log)) {
    const index = fetches.push({ ...fetched, abgedecktAb: coveredFrom(fetched) }) - 1;
    if (!fetched.angenommen) continue;
    if (fetched.vollstaendig && fetched.endeteVorZeitgrenze) log.report(endedEarlyProblem(fetched, label));
    for (const { trade: delivered, abrufzeit } of deliveries) {
      if (delivered.disclosureDate < fetched.zeitgrenze) continue;
      const bioguide = delivered.politicianId
        ? (memberOf.get(delivered.politicianId) ?? null)
        : delivered.chamber === "house"
          ? holderOfHouseSeat(delivered.district, delivered.transactionDate, delivered.disclosureDate)
          : null;
      const trade: Trade = { ...delivered, ptrId: ptrId(delivered.link), bioguide };
      const firstSeen = current.get(trade.tradeId)?.firstSeen ?? abrufzeit;
      current.set(trade.tradeId, { trade, lastSeen: index, firstSeen });
    }
  }

  assignWithinPtr(current.values());

  const result: Trade[] = [];
  const removed: { trade: Trade; week: { laufId: string; ende: string } }[] = [];
  for (const { trade, lastSeen, firstSeen } of current.values()) {
    // Der erste vollständige Wochenabruf nach der letzten Lieferung, der ihn hätte liefern müssen.
    const week = fetches.find(
      (f, index) =>
        f.art === "woechentlich" &&
        f.abgedecktAb !== null &&
        f.chamber === trade.chamber &&
        lastSeen < index &&
        trade.disclosureDate >= f.abgedecktAb &&
        !f.fehlerhaft.ohneLink &&
        !f.fehlerhaft.links.has(trade.link),
    );
    const name = trade.name ?? "unbekannt";
    const chamberName = trade.chamber === "house" ? "House" : "Senate";
    if (!week) {
      result.push(trade);
      if (trade.bioguide === null) {
        log.report({
          schluessel: `nicht-zugeordnet:${trade.chamber}:${trade.politicianId ?? `ohne-id:${hash16(name)}`}`,
          zeitpunkt: firstSeen,
          titel: `Nicht zugeordnet: ${name}`,
          text: `${
            trade.politicianId
              ? `Zur ID „${trade.politicianId}“ gibt es kein Profil. Die Trades von ${name} (${chamberName}) werden gespeichert und angezeigt, aber keinem Profil zugeordnet, bis ein Profil mit dieser BioGuide-ID entsteht.`
              : `${label} liefert keine Politiker-ID, und der Wahlkreis ergibt keinen eindeutigen Abgeordneten (nur im House ab dem 119. Kongress). Diese Trades von ${name} (${chamberName}) werden gespeichert und angezeigt, aber keinem Profil zugeordnet.`
          }\n\nErste PTR-Meldung ${trade.link}`,
        });
      }
      continue;
    }
    removed.push({ trade, week });
  }

  const presentByPtr = Map.groupBy(result, (trade) => trade.ptrId);
  // Je PTR-Meldung und Wochenabruf eine Meldung, der Schlüssel bleibt bei jedem Neubau gleich.
  const removedByKey = Map.groupBy(
    removed,
    ({ trade, week }) => `nicht-mehr-geliefert:${trade.ptrId}:${week.laufId}`,
  );
  for (const [schluessel, entries] of removedByKey) {
    const [{ trade, week }] = entries as [(typeof removed)[number]];
    const name = trade.name ?? "unbekannt";
    log.report({
      schluessel,
      zeitpunkt: week.ende,
      titel: `Nicht mehr geliefert: ${entries.length} ${entries.length === 1 ? "Trade" : "Trades"} von ${name}`,
      text: `Im vollständigen Wochenabruf von ${week.ende} fehlten Trades dieser PTR-Meldung. Sie sind aus der Lesekopie entfernt, in den Rohdaten bleiben sie erhalten; liefert ein späterer Abruf sie wieder, sind sie zurück. Eine geänderte Zeile bei ${label} erscheint als neuer Trade.\n\nEntfernte Trades: ${entries.length}, jetzt vorhanden: ${presentByPtr.get(trade.ptrId)?.length ?? 0}\nPTR-Meldung ${trade.link}\n\n${entries.map((e) => tradeLine(e.trade)).join("\n")}`,
    });
  }
  return { trades: result, problems: log.list() };
}

/**
 * Ältestes Meldedatum, das ein vollständiger Abruf abdeckt: die Zeitgrenze oder, wenn er vor ihr
 * endete, der Tag nach dem ältesten gelieferten Meldedatum; `null`, wenn er nichts sicher abdeckt.
 */
function coveredFrom(fetch: Omit<TradeFetch, "trades">): string | null {
  if (!fetch.vollstaendig) return null;
  if (!fetch.endeteVorZeitgrenze) return fetch.zeitgrenze;
  const oldest = fetch.aeltestesMeldedatum;
  return oldest === null ? null : laterDay(fetch.zeitgrenze, addDays(oldest, 1));
}

/** Einzelheiten eines entfernten Trades als Zeile seiner Meldung. */
const tradeLine = (t: Trade) =>
  `• ${t.symbol || t.description || "ohne Symbol"}: ${TRADE_TYPE_LABELS[t.type]}, ${amountLabel(t.amount)}, Handelsdatum ${t.transactionDate ?? "–"}, Meldedatum ${t.disclosureDate}, Trade-ID ${t.tradeId}`;

/** Meldung, wenn ein Abruf vor der Zeitgrenze endete (#54). */
function endedEarlyProblem(fetch: Omit<TradeFetch, "trades">, label: string): Problem {
  const { name, laufId, zeitgrenze, aeltestesMeldedatum: oldest } = fetch;
  const weekly = fetch.art === "woechentlich";
  return {
    schluessel: `abruf-frueh-beendet:${laufId}:${name}`,
    zeitpunkt: fetch.ende,
    titel: `Abruf von ${name} endete vor der Zeitgrenze`,
    text: `${label} lieferte im Abruf von ${name} im Lauf ${laufId} keine weiteren Trades, bevor die Zeitgrenze ${zeitgrenze} erreicht war. ${oldest ? `Ältestes geliefertes Meldedatum ${oldest}; Trades, die zwischen Zeitgrenze und diesem Tag gemeldet wurden, fehlen eventuell bis zum nächsten vollständigen Abruf.` : "Keine gelieferte Zeile hatte ein lesbares Meldedatum."}${weekly ? ` ${oldest ? `Aus diesem Wochenabruf gelten nur Trades mit Meldedatum nach dem ${oldest} als „nicht mehr geliefert“.` : "Aus diesem Wochenabruf gilt kein Trade als „nicht mehr geliefert“."}` : ""}`,
  };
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
    if (trade.bioguide === null && !trade.politicianId && people?.size === 1)
      trade.bioguide = [...people][0] ?? null;
  }
}

/** Wahlkreis laut Quelle: Staat und zweistellige Nummer (`OH04`, at-large `00`). */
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
