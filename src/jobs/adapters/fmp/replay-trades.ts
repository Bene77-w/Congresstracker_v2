import { addDays, isoDate } from "../../../shared/dates.ts";
import { checkRow, type ProblemLog, parseRows } from "../../entry-check.ts";
import type { TradeFetch } from "../../sources.ts";
import { readRawRecords } from "./raw-data.ts";
import { rawFileOf, readProtocols } from "./runs.ts";
import { FMP_LABEL } from "./schemas.ts";
import { numberTrades, TRADE_FIELDS, tradeRowSchema, type ValidTradeRow } from "./trade-id.ts";
import { translateTrade } from "./translate.ts";

/**
 * Spielt die Trade-Abrufe aus den Rohdaten unter `rohdaten/fmp/` ab: je Lauf und Kammer die Seiten
 * des angenommenen Versuchs in Lieferreihenfolge (bei Wiederholung die letzte Antwort einer Seite),
 * gültige Zeilen mit laufender Nummer vor Datumsfilter und Übersetzung. Fehlerhafte Zeilen und
 * unbekannte Felder werden zu Problemen, die gültigen Zeilen zählen trotzdem.
 *
 * Liefert die Abrufe nacheinander, damit beim Neubau nur die Trades eines Abrufs im Speicher sind.
 *
 * Endet ein vollständiger Abruf mit „ende der daten“, deckt er nur Meldedaten nach dem ältesten
 * gelieferten ab: Auf der leeren Seite können weitere Trades vom selben Tag gestanden haben (#54).
 */
export function* replayTrades(fmpRaw: string, log: ProblemLog): Generator<TradeFetch> {
  for (const { run, protocol } of readProtocols(fmpRaw)) {
    const { endpunkt, kammer: chamber } = protocol;
    const base = {
      chamber,
      art: protocol.art,
      laufId: run.laufId,
      ende: protocol.ende,
      vollstaendig: protocol.vollstaendig,
    };
    if (protocol.angenommenerVersuch === null) {
      yield {
        ...base,
        angenommen: false,
        abgedecktAb: null,
        trades: [],
        fehlerhaft: { links: new Set<string>(), ohneLink: false },
      };
      continue;
    }
    const links = new Set<string>();
    let ohneLink = false;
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
      pages.set(record.seite, record);
    }
    const rows: { row: ValidTradeRow; abrufzeit: string }[] = [];
    let oldest: string | undefined; // ältestes lesbares Meldedatum, auch aus fehlerhaften Zeilen
    for (const [, { body, abrufzeit }] of [...pages].sort(([a], [b]) => a - b)) {
      for (const row of parseRows(body) ?? []) {
        const day = isoDate.safeParse(row.disclosureDate);
        if (day.success && (oldest === undefined || day.data < oldest)) oldest = day.data;
        const valid = checkRow(row, {
          source: FMP_LABEL,
          endpoint: endpunkt,
          fields: known,
          schema: tradeRowSchema,
          abrufzeit,
          log,
        });
        if (valid) rows.push({ row: valid as ValidTradeRow, abrufzeit });
        else if (typeof row.link === "string" && row.link) links.add(row.link);
        else ohneLink = true;
      }
    }
    const trades = numberTrades(
      chamber,
      rows.map((r) => r.row),
    ).map(({ row, tradeId }, i) => ({
      trade: translateTrade(chamber, row, tradeId),
      abrufzeit: rows[i]?.abrufzeit ?? "",
    }));

    const weeklyFetch = protocol.art === "woechentlich";
    const endedEarly = protocol.vollstaendig && protocol.grund === "ende der daten";
    if (endedEarly)
      log.report({
        schluessel: `abruf-frueh-beendet:${run.laufId}:${endpunkt}`,
        zeitpunkt: protocol.ende,
        titel: `Abruf von ${endpunkt} endete vor der Zeitgrenze`,
        text: `FMP lieferte im Abruf von ${endpunkt} im Lauf ${run.laufId} ab Seite ${Math.max(...pages.keys())} keine Trades mehr, bevor die Zeitgrenze ${protocol.zeitgrenze} erreicht war. ${oldest ? `Ältestes geliefertes Meldedatum ${oldest}; Trades, die FMP zwischen Zeitgrenze und diesem Tag gemeldet hat, fehlen eventuell bis zum nächsten vollständigen Abruf.` : "Keine gelieferte Zeile hatte ein lesbares Meldedatum."}${weeklyFetch ? ` ${oldest ? `Aus diesem Wochenabruf gelten nur Trades mit Meldedatum nach dem ${oldest} als „nicht mehr geliefert“.` : "Aus diesem Wochenabruf gilt kein Trade als „nicht mehr geliefert“."}` : ""}`,
      });
    const abgedecktAb = !protocol.vollstaendig
      ? null
      : endedEarly
        ? oldest === undefined
          ? null
          : max(protocol.zeitgrenze, addDays(oldest, 1))
        : protocol.zeitgrenze;
    yield { ...base, angenommen: true, abgedecktAb, trades, fehlerhaft: { links, ohneLink } };
  }
}

const max = (a: string, b: string) => (a > b ? a : b);
