// Erfundene Trades im neutralen Modell für Tests von Filter, Lesekopie und API; nicht im
// Produktionscode (dependency-cruiser).
import type { Trade } from "./api.ts";
import type { ActiveSources } from "./sources.ts";

/** Ein erfundener Kauf von Erika Muster; `fields` überschreibt einzelne Felder. */
export const fakeNeutralTrade = (tradeId: string, fields: Partial<Trade> = {}): Trade => ({
  tradeId,
  ptrId: `ptr-${tradeId}`,
  chamber: "house",
  link: `https://example.org/${tradeId}.pdf`,
  bioguide: "X000001",
  politicianId: "X000001",
  district: "XX01",
  name: "Erika Muster",
  disclosureDate: "2026-11-20",
  transactionDate: "2026-11-02",
  symbol: "ACME",
  description: "Acme Corp",
  assetType: "aktie",
  type: "kauf",
  amount: { von: 1001, bis: 15000 },
  owner: null,
  comment: null,
  capitalGainsOver200: false,
  original: { type: "Purchase", amount: "$1,001 - $15,000", assetType: "Stock", owner: null },
  ...fields,
});

/** Die heutigen Quellen je Teil, wie eine Lesekopie sie führt. */
export const FAKE_SOURCES: ActiveSources = {
  trades: { name: "fmp", label: "FMP" },
  kurse: { name: "fmp", label: "FMP" },
  sektor: { name: "fmp", label: "FMP" },
  kongress: { name: "congress-legislators", label: "congress-legislators" },
};
