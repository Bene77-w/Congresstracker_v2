// Übersetzung einer gültigen FMP-Trade-Zeile in den neutralen Trade (Spec #49, Einheitliche Werte).
// Art, Betrag und Besitzer schreibt FMP wie die amtlichen PTR-Formulare; die Wertpapierart hat eigene
// Bezeichnungen. Die Originaltexte bleiben am Trade.
import type { SourceTrade } from "../../../shared/api.ts";
import type { Chamber } from "../../../shared/trade-id.ts";
import {
  type AssetType,
  amountFromPtr,
  ownerFromPtr,
  tradeTypeFromPtr,
} from "../../../shared/trade-values.ts";
import type { ValidTradeRow } from "./trade-id.ts";

/** Wertpapierarten von FMP (beobachtet bis 2026-12-07); leer ist `sonstiges`. */
const ASSET_TYPES: Record<string, AssetType> = {
  stock: "aktie",
  "non-public stock": "aktie",
  etf: "fonds",
  "mutual fund": "fonds",
  "other investment fund": "fonds",
  reit: "fonds",
  "stock option": "option",
  "government securities": "anleihe",
  "municipal security": "anleihe",
  "corporate bond": "anleihe",
  cryptocurrency: "krypto",
  other: "sonstiges",
  "other securities": "sonstiges",
};

/**
 * Wertpapierart zu FMPs `assetType`. Unbekannte Bezeichnungen, die nach Anleihe oder Option klingen,
 * bleiben ohne Rendite; alle übrigen sind `sonstiges`.
 */
export function assetTypeFromFmp(text: string | null | undefined): AssetType {
  const value = text?.trim().toLowerCase() ?? "";
  const known = ASSET_TYPES[value];
  if (known) return known;
  if (/bond|municipal|treasur|government secur/.test(value)) return "anleihe";
  if (/option/.test(value)) return "option";
  return "sonstiges";
}

const blankToNull = (value: string | null | undefined) => (value?.trim() ? value : null);

/** Kapitalertrag über 200 $: FMP liefert „True“/„False“. */
function capitalGains(value: string | null | undefined): boolean | null {
  const text = value?.trim().toLowerCase();
  if (text === "true") return true;
  if (text === "false") return false;
  return null;
}

/** Neutraler Trade zu einer gültigen Zeile; die Trade-ID kommt aus der Nummerierung der Rohzeilen. */
export function translateTrade(chamber: Chamber, row: ValidTradeRow, tradeId: string): SourceTrade {
  const name = [row.firstName, row.lastName].filter(Boolean).join(" ") || row.office || null;
  return {
    tradeId,
    chamber,
    link: row.link,
    politicianId: blankToNull(row.senateID),
    // Im Senat steht in `district` der Bundesstaat; ein Wahlkreis ist es nur im House.
    district: chamber === "house" ? blankToNull(row.district) : null,
    name,
    disclosureDate: row.disclosureDate,
    transactionDate: blankToNull(row.transactionDate),
    symbol: blankToNull(row.symbol),
    description: blankToNull(row.assetDescription),
    assetType: assetTypeFromFmp(row.assetType),
    type: tradeTypeFromPtr(row.type),
    amount: amountFromPtr(row.amount),
    owner: ownerFromPtr(row.owner),
    comment: blankToNull(row.comment),
    capitalGainsOver200: capitalGains(row.capitalGainsOver200USD),
    original: {
      type: blankToNull(row.type),
      amount: blankToNull(row.amount),
      assetType: blankToNull(row.assetType),
      owner: blankToNull(row.owner),
    },
  };
}
