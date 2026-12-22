import { readFileSync } from "node:fs";
import { join } from "node:path";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { compress } from "hono/compress";
import { z } from "zod";
import {
  type CommitteeDetail,
  type CommitteeSummary,
  FETCH_OVERDUE_HOURS,
  FILING_PREVIEW_TRADES,
  type InboxPage,
  isInboxFolder,
  type MemberDetail,
  type MemberSummary,
  type OperationsStatus,
  type Problem,
  type PtrFiling,
  type PtrFilingSummary,
  personName,
  READ_SCOPES,
  type ReadScope,
  type SecurityDetail,
  type Trade,
  type TradeDetail,
} from "../shared/api.ts";
import { classificationOn } from "../shared/classification.ts";
import { latestTerm, memberName, servingOn } from "../shared/legislators.ts";
import { paginate, parsePageQuery } from "../shared/paging.ts";
import { dataLayout } from "../shared/paths.ts";
import { INDEX_SYMBOL, noPriceReason, type PricePoint, tradeReturns } from "../shared/prices.ts";
import {
  type CountedTradeListPage,
  facetCounts,
  NOT_ASSIGNED,
  parseTradeFilter,
  parseTradeListQuery,
  readSearchParams,
  type SavedFilter,
  type TradeRow,
  tradeFilterSchema,
  tradeListPage,
} from "../shared/trade-filter.ts";
import { tradeDirection } from "../shared/trade-values.ts";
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

/** Trade-Quelle der angezeigten Lesekopie; ohne Lesekopie zählen die Läufe aller Quellen. */
const tradeSourceOf = (lookup: ReadCopyLookup) =>
  lookup.state === "ok" ? lookup.readCopy.sources.trades.name : undefined;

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

/** Tickerwechsel, Kurse und Klassifikation je Symbol, wie die Lesekopie sie liefert. */
type MarketData = Pick<ReadCopy, "resolveSymbol" | "prices" | "classification">;

/**
 * Klassifikation am Handelsdatum, Kurse und Rendite eines Trades: die Regeln der Trade-Seite, die
 * auch der Kontext der Trade-Tabelle nutzt.
 */
function marketFacts(trade: Trade, market: MarketData, index: PricePoint[]) {
  const reason = noPriceReason(trade);
  // Das Symbol am Handelsdatum: Ein Tickerwechsel gilt nur für Trades vor seinem Datum.
  const symbol = trade.symbol?.trim() ? market.resolveSymbol(trade.symbol, trade.transactionDate) : null;
  let prices: TradeDetail["prices"] = null;
  if (!reason && symbol) {
    const stock = market.prices(symbol);
    const returns = tradeReturns(stock, index, trade.transactionDate);
    prices = { symbol, stock, index, returns };
  }
  const classification = symbol
    ? classificationOn(market.classification(symbol), trade.transactionDate)
    : null;
  return { classification, noPriceReason: reason, prices };
}

/**
 * Ergebnis, das je Lesekopie einmal berechnet wird: Die Lesekopie ändert sich nicht, ein Joblauf
 * veröffentlicht eine neue.
 */
function perReadCopy<T>(build: (readCopy: ReadCopy) => T): (readCopy: ReadCopy) => T {
  const cache = new WeakMap<ReadCopy, T>();
  return (readCopy) => {
    if (!cache.has(readCopy)) cache.set(readCopy, build(readCopy));
    return cache.get(readCopy) as T;
  };
}

/** Die PTR-Meldungen mit allen Trades, nach ID, und ihre Übersicht für den Posteingang. */
const ptrFilings = perReadCopy((readCopy) => {
  const filings = readCopy.listPtrFilings();
  const summaries: PtrFilingSummary[] = filings.map(({ trades, ...head }) => ({
    ...head,
    tradeCount: trades.length,
    preview: trades
      .slice(0, FILING_PREVIEW_TRADES)
      .map(({ tradeId, type, symbol, description }) => ({ tradeId, type, symbol, description })),
  }));
  return { byId: new Map(filings.map((f): [string, PtrFiling] => [f.ptrId, f])), filings, summaries };
});

/** Kontext eines Trades nach denselben Regeln wie auf der Trade-Seite. */
type TradeContext = Pick<TradeRow, "committees" | "sector" | "returns">;

/**
 * Kontext aller Trades: eine Abfrage für die Mitgliedschaften, Kurse und Klassifikation je Symbol
 * einmal.
 */
const tradeContexts = perReadCopy((readCopy): Map<string, TradeContext> => {
  const memo = <T>(load: (symbol: string) => T) => {
    const loaded = new Map<string, T>();
    return (symbol: string) => {
      if (!loaded.has(symbol)) loaded.set(symbol, load(symbol));
      return loaded.get(symbol) as T;
    };
  };
  const market: MarketData = {
    resolveSymbol: readCopy.resolveSymbol,
    prices: memo(readCopy.prices),
    classification: memo(readCopy.classification),
  };
  const index = readCopy.prices(INDEX_SYMBOL);
  const committees = readCopy.committeesOnTradeDate();
  const contexts = new Map<string, TradeContext>();
  for (const trade of ptrFilings(readCopy).filings.flatMap((filing) => filing.trades)) {
    const { classification, prices } = marketFacts(trade, market, index);
    contexts.set(trade.tradeId, {
      committees: committees.get(trade.tradeId) ?? [],
      sector: classification?.sector || null,
      returns: prices?.returns?.untilLatest ?? null,
    });
  }
  return contexts;
});

/** Zeilen der Trade-Tabelle ohne Gelesen-Status, der je Nutzer und Anfrage hinzukommt. */
const tradeRows = perReadCopy((readCopy): Omit<TradeRow, "unread">[] => {
  const profiles = new Map(readCopy.listMembers().map((m) => [m.bioguide, m.profile]));
  const contexts = tradeContexts(readCopy);
  return ptrFilings(readCopy).filings.flatMap((filing) =>
    filing.trades.map((trade) => {
      const profile = trade.bioguide ? profiles.get(trade.bioguide) : undefined;
      return {
        trade,
        person: profile ? memberName(profile) : personName(trade),
        party: profile ? (latestTerm(profile).party ?? "ohne Angabe") : NOT_ASSIGNED,
        ...(contexts.get(trade.tradeId) ?? { committees: [], sector: null, returns: null }),
      };
    }),
  );
});

/**
 * Kennzahlen und Sektor-Aufteilung der Trades einer Person (Zeilen neueste zuerst); Sektoren
 * häufigste zuerst, ohne Angabe zuletzt.
 */
function memberStats(rows: Omit<TradeRow, "unread">[]): Pick<MemberDetail, "kennzahlen" | "sektoren"> {
  const directions = rows.map((r) => tradeDirection(r.trade.type));
  const counts = new Map<string | null, number>();
  for (const { sector } of rows) counts.set(sector, (counts.get(sector) ?? 0) + 1);
  return {
    kennzahlen: {
      trades: rows.length,
      ptrMeldungen: new Set(rows.map((r) => r.trade.ptrId)).size,
      kaeufe: directions.filter((d) => d === "buy").length,
      verkaeufe: directions.filter((d) => d === "sell").length,
      letzteMeldung: rows[0]?.trade.disclosureDate ?? null,
    },
    sektoren: [...counts]
      .map(([sektor, n]) => ({ sektor, trades: n }))
      .sort(
        (a, b) =>
          Number(a.sektor === null) - Number(b.sektor === null) ||
          b.trades - a.trades ||
          (a.sektor ?? "").localeCompare(b.sektor ?? "", "en"),
      ),
  };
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
  const readPtrIds = () => {
    const prefix = "ptr:";
    return new Set(userData.entries(userId, "gelesen", prefix).map(({ key }) => key.slice(prefix.length)));
  };

  // Komprimiert, wenn der Browser es anbietet: Die Antworten sind JSON und Text.
  app.use(compress());

  app.get("/api/status", (c) => {
    const lookup = readCopies.current();
    const last = lastCompleteFetch(readJobStatus(layout.jobStatus), tradeSourceOf(lookup));
    const status: OperationsStatus = {
      lastCompleteFetch: last,
      fetchOverdue: overdueFetch(last, now()).length > 0,
      readCopy: lookup.state === "ok" ? { state: "ok", builtAt: lookup.readCopy.builtAt } : lookup,
      sources: lookup.state === "ok" ? lookup.readCopy.sources : null,
      image,
    };
    return c.json(status);
  });

  // Posteingang: eine Seite des Ordners, je PTR-Meldung Kopf und Vorschau; alle Trades liefert die
  // einzelne Meldung.
  app.get("/api/ptr-meldungen", (c) => {
    const lookup = readCopies.current();
    if (lookup.state !== "ok") return c.json({ fehler: readCopyProblem(lookup) }, 503);
    const folder = c.req.query("ordner");
    if (!isInboxFolder(folder)) return c.json({ fehler: "Erwartet: ordner=neu oder ordner=alle" }, 400);
    const all = ptrFilings(lookup.readCopy).summaries;
    const read = readPtrIds();
    const unread = all.filter((filing) => !read.has(filing.ptrId));
    const visible = folder === "neu" ? unread : all;
    const page: InboxPage = {
      meldungen: visible.length,
      ungelesen: unread.length,
      stand: lookup.readCopy.builtAt,
      ...paginate(visible, parsePageQuery(readSearchParams(c.req.query()))),
    };
    return c.json(page);
  });

  app.get("/api/ptr-meldungen/:ptrId", (c) => {
    const lookup = readCopies.current();
    if (lookup.state !== "ok") return c.json({ fehler: readCopyProblem(lookup) }, 503);
    const filing = ptrFilings(lookup.readCopy).byId.get(c.req.param("ptrId"));
    if (!filing) return c.json({ fehler: "Diese PTR-Meldung gibt es in der Lesekopie nicht." }, 404);
    return c.json(filing);
  });

  // Trade-Liste: Filter, Gruppen und eine Seite, mit `zaehler=true` auch die Zähler der Facetten; der
  // Filterzustand kommt wie in der URL der SPA.
  app.get("/api/trades", (c) => {
    const lookup = readCopies.current();
    if (lookup.state !== "ok") return c.json({ fehler: readCopyProblem(lookup) }, 503);
    const read = readPtrIds();
    const rows = tradeRows(lookup.readCopy).map((row) => ({ ...row, unread: !read.has(row.trade.ptrId) }));
    const query = parseTradeListQuery(readSearchParams(c.req.query()));
    const page = tradeListPage(rows, query);
    if (c.req.query("zaehler") !== "true") return c.json(page);
    const counted: CountedTradeListPage = { ...page, zaehler: facetCounts(rows, query) };
    return c.json(counted);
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
      ...memberStats(tradeRows(lookup.readCopy).filter((r) => r.trade.bioguide === member.bioguide)),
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

  app.get("/api/trades/:tradeId", (c) => {
    const lookup = readCopies.current();
    if (lookup.state !== "ok") return c.json({ fehler: readCopyProblem(lookup) }, 503);
    const found = lookup.readCopy.trade(c.req.param("tradeId"));
    if (!found) return c.json({ fehler: "Diesen Trade gibt es in der Lesekopie nicht." }, 404);
    const { readCopy } = lookup;
    const detail: TradeDetail = {
      ...found,
      mitgliedschaften: readCopy.membershipsOnTradeDate(found.trade.tradeId),
      ...marketFacts(found.trade, readCopy, readCopy.prices(INDEX_SYMBOL)),
    };
    return c.json(detail);
  });

  app.get("/api/wertpapiere/:symbol", (c) => {
    const lookup = readCopies.current();
    if (lookup.state !== "ok") return c.json({ fehler: readCopyProblem(lookup) }, 503);
    const symbol = c.req.param("symbol");
    const { symbol: fetchedSymbol, trades } = lookup.readCopy.security(symbol);
    if (trades.length === 0) return c.json({ fehler: "Zu diesem Symbol gibt es keine Trades." }, 404);
    const detail: SecurityDetail = {
      symbol,
      fetchedSymbol,
      classification: lookup.readCopy.classification(fetchedSymbol),
      trades,
      stock: lookup.readCopy.prices(fetchedSymbol),
      index: lookup.readCopy.prices(INDEX_SYMBOL),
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
      ...overdueFetch(lastCompleteFetch(entries, tradeSourceOf(lookup)), now()),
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

  // „Alle als gelesen markieren“ gilt für alle PTR-Meldungen, nicht nur für die angezeigte Seite.
  app.post("/api/ptr-meldungen/gelesen", async (c) => {
    const body = z.object({ stand: z.string() }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ fehler: "Erwartet: { stand: Stand der Lesekopie }" }, 400);
    const lookup = readCopies.current();
    if (lookup.state !== "ok") return c.json({ fehler: readCopyProblem(lookup) }, 503);
    if (body.data.stand !== lookup.readCopy.builtAt)
      return c.json({ fehler: "Inzwischen gibt es einen neuen Datenstand. Bitte die Liste prüfen." }, 409);
    const read = readPtrIds();
    const unread = ptrFilings(lookup.readCopy).summaries.filter((filing) => !read.has(filing.ptrId));
    userData.write(
      userId,
      "gelesen",
      unread.map((filing) => `ptr:${filing.ptrId}`),
      new Date().toISOString(),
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

  // Dateien unter `/assets` tragen den Hash ihres Inhalts im Namen, der Browser lädt sie nur einmal.
  // `index.html` nennt die Dateien des laufenden Images und wird deshalb jedes Mal geprüft.
  app.use("*", async (c, next) => {
    await next();
    if (!c.res.ok) return;
    const hashed = c.req.path.startsWith("/assets/");
    c.header("cache-control", hashed ? "public, max-age=31536000, immutable" : "no-cache");
  });
  app.use("/assets/*", serveStatic({ root: webRoot }));
  app.get("/assets/*", (c) => c.notFound());

  app.get("*", serveStatic({ root: webRoot }));
  app.get("*", (c) => {
    indexHtml ??= readFileSync(join(webRoot, "index.html"), "utf8");
    return c.html(indexHtml);
  });

  return app;
}
