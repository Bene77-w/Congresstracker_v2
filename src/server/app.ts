import { readFileSync } from "node:fs";
import { join } from "node:path";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { z } from "zod";
import {
  type CommitteeDetail,
  type CommitteeSummary,
  FETCH_OVERDUE_HOURS,
  type MemberDetail,
  type MemberSummary,
  type OperationsStatus,
  type Problem,
  READ_SCOPES,
  type ReadScope,
  type SecurityDetail,
  type Trade,
  type TradeContext,
  type TradeDetail,
} from "../shared/api.ts";
import { classificationOn } from "../shared/classification.ts";
import { servingOn } from "../shared/legislators.ts";
import { dataLayout } from "../shared/paths.ts";
import { INDEX_SYMBOL, noPriceReason, type PricePoint, tradeReturns } from "../shared/prices.ts";
import { parseTradeFilter, type SavedFilter, tradeFilterSchema } from "../shared/trade-filter.ts";
import { containerProblems, lastCompleteFetch, readJobStatus } from "../storage/job-status.ts";
import { createReadCopySource, type ReadCopy, type ReadCopyLookup } from "../storage/read-copy.ts";
import { openUserData } from "../storage/user-data.ts";

export interface AppOptions {
  /** Verzeichnis mit der gebauten SPA (`index.html` und `assets/`). */
  webRoot: string;
  dataRoot: string;
  /** Nutzer, dem alle Nutzerdaten gelten (Release 1: fest aus der Konfiguration). */
  userId: string;
  /** Laufendes Image, für den Betriebsstatus. */
  image: { tag: string; sha: string };
  /** Uhr für die 168-Stunden-Grenze; Tests geben sie vor. */
  now?: () => Date;
}

const readCopyProblem = (lookup: Exclude<ReadCopyLookup, { state: "ok" }>) =>
  lookup.state === "missing"
    ? "Noch keine Lesekopie vorhanden. Sie entsteht beim ersten Joblauf."
    : `Die Lesekopie hat Schemaversion ${lookup.found ?? "unbekannt"}, das Dashboard erwartet ${lookup.expected}. Der nächste Joblauf baut sie im passenden Schema.`;

/** Gültige IDs je Bereich mit Gelesen-Status. */
const readIdSchema: Record<ReadScope, z.ZodType<string>> = {
  ptr: z.string().regex(/^[0-9a-f]{16}$/),
  // Schlüssel von Problemen enthalten Feldnamen und IDs der Quellen; sie werden nur als Daten gespeichert.
  meldung: z.string().min(1).max(1000),
};

const OVERDUE_MS = FETCH_OVERDUE_HOURS * 60 * 60_000;

/** Meldung, solange der letzte vollständige Abruf zu alt ist; ihr Schlüssel hängt an diesem Abruf. */
function overdueFetch(last: string | null, now: Date): Problem[] {
  if (last === null || now.getTime() - Date.parse(last) <= OVERDUE_MS) return [];
  return [
    {
      schluessel: `abruf-ueberfaellig:${last}`,
      zeitpunkt: new Date(Date.parse(last) + OVERDUE_MS).toISOString(),
      titel: `Letzter vollständiger Abruf älter als ${FETCH_OVERDUE_HOURS} Stunden`,
      text: "Seitdem gab es keinen Lauf, in dem jeder Trade-Abruf vollständig war. Die Meldungen der Läufe oder der Job-Status nennen den Grund.",
    },
  ];
}
const savedFilterId = z.string().regex(/^[0-9a-f]{16}$/);
const savedFilterBody = z.strictObject({
  name: z.string().trim().min(1).max(100),
  filter: tradeFilterSchema,
});

const isReadScope = (value: string): value is ReadScope => (READ_SCOPES as readonly string[]).includes(value);

/** Kurse und Klassifikation je Symbol, wie die Lesekopie sie liefert. */
type MarketData = Pick<ReadCopy, "prices" | "classification">;

/**
 * Klassifikation am Handelsdatum, Kurse und Rendite eines Trades: die Regeln der Trade-Seite, die
 * auch der Kontext der Trade-Tabelle nutzt.
 */
function marketFacts(trade: Trade, market: MarketData, index: PricePoint[]) {
  const reason = noPriceReason(trade);
  let prices: TradeDetail["prices"] = null;
  if (!reason) {
    const stock = market.prices(trade.symbol as string);
    const returns = tradeReturns(stock.points, index, trade.transactionDate);
    prices = { symbol: stock.symbol, stock: stock.points, index, returns };
  }
  const classification = trade.symbol?.trim()
    ? classificationOn(market.classification(trade.symbol), trade.transactionDate)
    : null;
  return { classification, noPriceReason: reason, prices };
}

/**
 * Kontext aller Trades: eine Abfrage für die Mitgliedschaften, Kurse und Klassifikation je Symbol
 * einmal. Die Lesekopie ändert sich nicht, deshalb wird das Ergebnis je Lesekopie einmal berechnet.
 */
const tradeContexts = (() => {
  const cache = new WeakMap<ReadCopy, Map<string, TradeContext>>();
  const memo = <T>(load: (symbol: string) => T) => {
    const loaded = new Map<string, T>();
    return (symbol: string) => {
      if (!loaded.has(symbol)) loaded.set(symbol, load(symbol));
      return loaded.get(symbol) as T;
    };
  };
  return (readCopy: ReadCopy): Map<string, TradeContext> => {
    const cached = cache.get(readCopy);
    if (cached) return cached;
    const market: MarketData = {
      prices: memo(readCopy.prices),
      classification: memo(readCopy.classification),
    };
    const index = readCopy.prices(INDEX_SYMBOL).points;
    const committees = Map.groupBy(readCopy.membershipsOnTradeDate(), (m) => m.tradeId);
    const contexts = new Map<string, TradeContext>();
    for (const trade of readCopy.listPtrFilings().flatMap((filing) => filing.trades)) {
      const { classification, prices } = marketFacts(trade, market, index);
      contexts.set(trade.tradeId, {
        tradeId: trade.tradeId,
        ausschuesse: [...new Set(committees.get(trade.tradeId)?.map((m) => m.code))],
        sektor: classification?.sector || null,
        rendite: prices?.returns?.untilLatest ?? null,
      });
    }
    cache.set(readCopy, contexts);
    return contexts;
  };
})();

/** Sektor-Aufteilung von Trades nach ihrem Kontext: häufigste zuerst, ohne Angabe zuletzt. */
function sectorBreakdown(trades: Trade[], contexts: Map<string, TradeContext>): MemberDetail["sektoren"] {
  const counts = new Map<string | null, number>();
  for (const { tradeId } of trades) {
    const sektor = contexts.get(tradeId)?.sektor ?? null;
    counts.set(sektor, (counts.get(sektor) ?? 0) + 1);
  }
  return [...counts]
    .map(([sektor, n]) => ({ sektor, trades: n }))
    .sort(
      (a, b) =>
        Number(a.sektor === null) - Number(b.sektor === null) ||
        b.trades - a.trades ||
        (a.sektor ?? "").localeCompare(b.sektor ?? "", "en"),
    );
}

/**
 * Der Dashboard-Server: JSON-API unter `/api` (lesend auf der Lesekopie und dem Job-Status,
 * schreibend nur auf den Nutzerdaten), statische Dateien der SPA unter `/assets`, jeder andere Pfad liefert `index.html`, damit
 * Direktlinks auf Seiten der SPA funktionieren.
 */
export function createApp({ webRoot, dataRoot, userId, image, now = () => new Date() }: AppOptions): Hono {
  const app = new Hono();
  const layout = dataLayout(dataRoot);
  const readCopies = createReadCopySource(layout.readCopy);
  const userData = openUserData(layout.userData);
  let indexHtml: string | undefined;

  app.get("/api/status", (c) => {
    const lookup = readCopies.current();
    const last = lastCompleteFetch(readJobStatus(layout.jobStatus));
    const status: OperationsStatus = {
      lastCompleteFetch: last,
      fetchOverdue: overdueFetch(last, now()).length > 0,
      readCopy: lookup.state === "ok" ? { state: "ok", builtAt: lookup.readCopy.builtAt } : lookup,
      image,
    };
    return c.json(status);
  });

  app.get("/api/ptr-meldungen", (c) => {
    const lookup = readCopies.current();
    if (lookup.state !== "ok") return c.json({ fehler: readCopyProblem(lookup) }, 503);
    return c.json(lookup.readCopy.listPtrFilings());
  });

  app.get("/api/abgeordnete", (c) => {
    const lookup = readCopies.current();
    if (lookup.state !== "ok") return c.json({ fehler: readCopyProblem(lookup) }, 503);
    const today = now().toISOString().slice(0, 10);
    const members: MemberSummary[] = lookup.readCopy
      .listMembers()
      .map((m) => ({ ...m, serving: servingOn(m.profile, today) }));
    return c.json(members);
  });

  app.get("/api/abgeordnete/:bioguide", (c) => {
    const lookup = readCopies.current();
    if (lookup.state !== "ok") return c.json({ fehler: readCopyProblem(lookup) }, 503);
    const member = lookup.readCopy.member(c.req.param("bioguide"));
    if (!member) return c.json({ fehler: "Zu dieser BioGuide-ID gibt es kein Profil." }, 404);
    const today = now().toISOString().slice(0, 10);
    const detail: MemberDetail = {
      ...member,
      serving: servingOn(member.profile, today),
      sektoren: sectorBreakdown(member.trades, tradeContexts(lookup.readCopy)),
      mitgliedschaften: member.mitgliedschaften.map((m) => ({
        ...m,
        aktuell: m.von <= today && today < m.bis,
      })),
    };
    return c.json(detail);
  });

  app.get("/api/ausschuesse", (c) => {
    const lookup = readCopies.current();
    if (lookup.state !== "ok") return c.json({ fehler: readCopyProblem(lookup) }, 503);
    const committees: CommitteeSummary[] = lookup.readCopy.listCommittees(now().toISOString().slice(0, 10));
    return c.json(committees);
  });

  app.get("/api/ausschuesse/:code", (c) => {
    const lookup = readCopies.current();
    if (lookup.state !== "ok") return c.json({ fehler: readCopyProblem(lookup) }, 503);
    const found = lookup.readCopy.committee(c.req.param("code"));
    if (!found) return c.json({ fehler: "Zu diesem Ausschuss-Code gibt es keinen Ausschuss." }, 404);
    const today = now().toISOString().slice(0, 10);
    const { committee, mitglieder, ...rest } = found;
    const detail: CommitteeDetail = {
      ...committee,
      ...rest,
      mitglieder: mitglieder.map((m) => ({ ...m, aktuell: m.von <= today && today < m.bis })),
    };
    return c.json(detail);
  });

  // Kontext je Trade für Facetten, Gruppen und Renditespalte der Trade-Tabelle.
  app.get("/api/trade-kontext", (c) => {
    const lookup = readCopies.current();
    if (lookup.state !== "ok") return c.json({ fehler: readCopyProblem(lookup) }, 503);
    return c.json([...tradeContexts(lookup.readCopy).values()]);
  });

  app.get("/api/trades/:tradeId", (c) => {
    const lookup = readCopies.current();
    if (lookup.state !== "ok") return c.json({ fehler: readCopyProblem(lookup) }, 503);
    const found = lookup.readCopy.trade(c.req.param("tradeId"));
    if (!found) return c.json({ fehler: "Diesen Trade gibt es in der Lesekopie nicht." }, 404);
    const { readCopy } = lookup;
    const detail: TradeDetail = {
      ...found,
      mitgliedschaften: readCopy
        .membershipsOnTradeDate(found.trade.tradeId)
        .map(({ tradeId: _, ...membership }) => membership),
      ...marketFacts(found.trade, readCopy, readCopy.prices(INDEX_SYMBOL).points),
    };
    return c.json(detail);
  });

  app.get("/api/wertpapiere/:symbol", (c) => {
    const lookup = readCopies.current();
    if (lookup.state !== "ok") return c.json({ fehler: readCopyProblem(lookup) }, 503);
    const symbol = c.req.param("symbol");
    const trades = lookup.readCopy.securityTrades(symbol);
    if (trades.length === 0) return c.json({ fehler: "Zu diesem Symbol gibt es keine Trades." }, 404);
    const stock = lookup.readCopy.prices(symbol);
    const detail: SecurityDetail = {
      symbol,
      fetchedSymbol: stock.symbol,
      classification: lookup.readCopy.classification(symbol),
      trades,
      stock: stock.points,
      index: lookup.readCopy.prices(INDEX_SYMBOL).points,
    };
    return c.json(detail);
  });

  // Meldungen aus Job-Status, Lesekopie und Betriebszustand; jede nur einmal, neueste zuerst.
  app.get("/api/meldungen", (c) => {
    const entries = readJobStatus(layout.jobStatus);
    const lookup = readCopies.current();
    const all = [
      ...entries.flatMap((entry) => (entry.typ === "joblauf" ? entry.meldungen : [])),
      ...containerProblems(entries),
      ...(lookup.state === "ok" ? lookup.readCopy.listProblems() : []),
      ...overdueFetch(lastCompleteFetch(entries), now()),
    ];
    const unique = [...new Map(all.reverse().map((p) => [p.schluessel, p])).values()];
    return c.json(unique.sort((a, b) => b.zeitpunkt.localeCompare(a.zeitpunkt)));
  });

  // Gelesen-Status: Schlüssel `<bereich>:<id>` der Art „gelesen“, Wert ist der Zeitpunkt.
  app.get("/api/gelesen/:bereich", (c) => {
    const scope = c.req.param("bereich");
    if (!isReadScope(scope)) return c.json({ fehler: `Unbekannter Bereich: ${scope}` }, 404);
    const prefix = `${scope}:`;
    return c.json(userData.entries(userId, "gelesen", prefix).map(({ key }) => key.slice(prefix.length)));
  });

  // Gespeicherte Filter: Art „filter“, Schlüssel ist die ID, Wert `{ name, filter }` als JSON.
  app.get("/api/filter", (c) => {
    const filters: SavedFilter[] = userData.entries(userId, "filter").map(({ key, value }) => {
      const { name, filter } = JSON.parse(value) as Omit<SavedFilter, "id">;
      // Nachsichtig gelesen: Ändert sich der Filterzustand, bleiben ältere Filter nutzbar.
      return { id: key, name, filter: parseTradeFilter(filter) };
    });
    return c.json(filters.sort((a, b) => a.name.localeCompare(b.name, "de")));
  });

  // Schreibende Anfragen nur als JSON: Eine fremde Seite kann dann nicht ohne CORS-Vorabfrage schreiben.
  app.on(["POST", "PUT", "DELETE"], "/api/*", async (c, next) => {
    if (!c.req.header("content-type")?.startsWith("application/json"))
      return c.json({ fehler: "Erwartet: Content-Type application/json" }, 415);
    await next();
  });

  app.post("/api/gelesen/:bereich", async (c) => {
    const scope = c.req.param("bereich");
    if (!isReadScope(scope)) return c.json({ fehler: `Unbekannter Bereich: ${scope}` }, 404);
    const body = z
      .object({ ids: z.array(readIdSchema[scope]), gelesen: z.boolean() })
      .safeParse(await c.req.json().catch(() => null));
    if (!body.success)
      return c.json({ fehler: "Erwartet: { ids: [gültige IDs], gelesen: true|false }" }, 400);
    const { ids, gelesen } = body.data;
    userData.write(
      userId,
      "gelesen",
      ids.map((id) => `${scope}:${id}`),
      gelesen ? new Date().toISOString() : null,
    );
    return c.body(null, 204);
  });

  // Anlegen und Umbenennen: Ein PUT schreibt den ganzen Filter und lässt sich gefahrlos wiederholen.
  app.put("/api/filter/:id", async (c) => {
    const id = savedFilterId.safeParse(c.req.param("id"));
    const body = savedFilterBody.safeParse(await c.req.json().catch(() => null));
    if (!id.success) return c.json({ fehler: "Erwartet: ID aus 16 Hex-Zeichen" }, 400);
    if (!body.success)
      return c.json(
        { fehler: "Erwartet: { name: Text bis 100 Zeichen, filter: gültiger Filterzustand }" },
        400,
      );
    const { name, filter } = body.data;
    userData.write(userId, "filter", [id.data], JSON.stringify({ name, filter: parseTradeFilter(filter) }));
    return c.body(null, 204);
  });

  app.delete("/api/filter/:id", (c) => {
    userData.write(userId, "filter", [c.req.param("id")], null);
    return c.body(null, 204);
  });

  app.all("/api/*", (c) => c.json({ fehler: `Unbekannter API-Pfad: ${c.req.path}` }, 404));

  app.use("/assets/*", serveStatic({ root: webRoot }));
  app.get("/assets/*", (c) => c.notFound());

  app.get("*", serveStatic({ root: webRoot }));
  app.get("*", (c) => {
    indexHtml ??= readFileSync(join(webRoot, "index.html"), "utf8");
    return c.html(indexHtml);
  });

  return app;
}
