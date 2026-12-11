// Einheitliche Werte eines Trades (Spec #49): Die Adapter übersetzen die Schreibweisen ihrer Quelle
// hierher, das Dashboard zeigt und filtert nur diese Werte. Läuft auch im Browser.

/** Art eines Trades. */
export const TRADE_TYPES = ["kauf", "verkauf", "teilverkauf", "tausch", "sonstiges"] as const;
export type TradeType = (typeof TRADE_TYPES)[number];
export const TRADE_TYPE_LABELS: Record<TradeType, string> = {
  kauf: "Kauf",
  verkauf: "Verkauf",
  teilverkauf: "Teilverkauf",
  tausch: "Tausch",
  sonstiges: "Sonstiges",
};

/** Kauf, Verkauf (auch Teilverkauf) oder ein anderer Typ. */
export function tradeDirection(type: TradeType): "buy" | "sell" | "other" {
  if (type === "kauf") return "buy";
  if (type === "verkauf" || type === "teilverkauf") return "sell";
  return "other";
}

/** Wertpapierart; Anleihen und Optionen bekommen keine Rendite. */
export const ASSET_TYPES = ["aktie", "fonds", "option", "anleihe", "krypto", "sonstiges"] as const;
export type AssetType = (typeof ASSET_TYPES)[number];
export const ASSET_TYPE_LABELS: Record<AssetType, string> = {
  aktie: "Aktie",
  fonds: "Fonds",
  option: "Option",
  anleihe: "Anleihe",
  krypto: "Kryptowährung",
  sonstiges: "Sonstiges",
};

/** Besitzer; ohne Angabe ist `null`. */
export const OWNERS = ["selbst", "ehepartner", "gemeinsam", "kind"] as const;
export type Owner = (typeof OWNERS)[number];
export const OWNER_LABELS: Record<Owner, string> = {
  selbst: "selbst",
  ehepartner: "Ehepartner",
  gemeinsam: "gemeinsam",
  kind: "Kind",
};

/**
 * Betrag in US-Dollar als Spanne, beide Grenzen eingeschlossen. Ein exakter Betrag hat `von` gleich
 * `bis`, die offene obere Klasse kein `bis`.
 */
export interface Amount {
  von: number;
  bis: number | null;
}

/**
 * Art in der Schreibweise der amtlichen PTR-Formulare (House Clerk, Senate eFD), die auch FMP
 * liefert: Purchase, Sale, Sale (Full), Sale (Partial), Exchange; alles andere ist `sonstiges`.
 * „Sale“ und „Sale (Full)“ sind beide `verkauf`.
 */
export function tradeTypeFromPtr(text: string | null | undefined): TradeType {
  const value = text?.trim().toLowerCase() ?? "";
  if (value === "purchase") return "kauf";
  if (value === "sale" || value === "sale (full)") return "verkauf";
  if (value === "sale (partial)") return "teilverkauf";
  if (value === "exchange") return "tausch";
  return "sonstiges";
}

/** Besitzer in der Schreibweise der PTR-Formulare: Self, Spouse, Joint, Dependent; sonst ohne Angabe. */
export function ownerFromPtr(text: string | null | undefined): Owner | null {
  const owners: Record<string, Owner> = {
    self: "selbst",
    spouse: "ehepartner",
    joint: "gemeinsam",
    dependent: "kind",
  };
  return owners[text?.trim().toLowerCase() ?? ""] ?? null;
}

const DOLLARS = String.raw`\$\s*([\d,]+(?:\.\d+)?)`;
const RANGE = new RegExp(String.raw`^${DOLLARS}\s*-\s*${DOLLARS}$`);
// Das House-Formular kennt zusätzlich „Spouse/DC Over $1,000,000“ (Ehepartner oder Kind).
const OVER = new RegExp(String.raw`^(?:spouse/dc\s+)?over\s+${DOLLARS}$`, "i");
const EXACT = new RegExp(`^${DOLLARS}$`);
const dollars = (text: string) => Number(text.replaceAll(",", ""));

/**
 * Betrag in der Schreibweise der PTR-Formulare: Spanne („$1,001 - $15,000“), offene obere Klasse
 * („Over $50,000,000“, auch „Spouse/DC Over $1,000,000“, ab dem nächsten Dollar) oder exakter Betrag („$823.45“). Nicht lesbar: `null`.
 */
export function amountFromPtr(text: string | null | undefined): Amount | null {
  const value = text?.trim() ?? "";
  const range = RANGE.exec(value);
  if (range) {
    const von = dollars(range[1] as string);
    const bis = dollars(range[2] as string);
    return von <= bis ? { von, bis } : null;
  }
  const over = OVER.exec(value);
  if (over) return { von: dollars(over[1] as string) + 1, bis: null };
  const exact = EXACT.exec(value);
  if (exact) return { von: dollars(exact[1] as string), bis: dollars(exact[1] as string) };
  return null;
}

/** Wert der Facette „Betrag“ für einen exakten Betrag. */
export const EXACT_AMOUNT = "exakt";

/** Wert der Facette „Betrag“: die Spanne `von-bis`, offen `von-`, exakt {@link EXACT_AMOUNT}; `null` ohne Angabe. */
export function amountKey(amount: Amount | null): string | null {
  if (!amount) return null;
  if (amount.bis === amount.von) return EXACT_AMOUNT;
  return `${amount.von}-${amount.bis ?? ""}`;
}

/** Anzeige eines Facettenwerts „Betrag“; andere Werte (etwa „ohne Angabe“) unverändert. */
export function amountKeyLabel(key: string): string {
  if (key === EXACT_AMOUNT) return "exakter Betrag";
  const amount = amountOfKey(key);
  return amount ? amountLabel(amount) : key;
}

/** Spanne zu einem Facettenwert `von-bis` bzw. `von-`; `null` für andere Werte. */
export function amountOfKey(key: string): Amount | null {
  const match = /^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)?$/.exec(key);
  if (!match) return null;
  const von = Number(match[1]);
  const bis = match[2] === undefined ? null : Number(match[2]);
  return bis === null || von < bis ? { von, bis } : null;
}

const dollarsFormat = new Intl.NumberFormat("de-DE", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});
const centsFormat = new Intl.NumberFormat("de-DE", { style: "currency", currency: "USD" });

/** Betrag zur Anzeige: „1.001 $ – 15.000 $“, „ab 50.000.001 $“, exakt „823,45 $“. */
export function amountLabel(amount: Amount | null): string {
  if (!amount) return "ohne Angabe";
  if (amount.bis === null) return `ab ${dollarsFormat.format(amount.von)}`;
  if (amount.bis === amount.von) return centsFormat.format(amount.von);
  return `${dollarsFormat.format(amount.von)} – ${dollarsFormat.format(amount.bis)}`;
}
