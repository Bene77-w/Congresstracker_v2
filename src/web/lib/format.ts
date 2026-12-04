import { type Seat as CommitteeSeat, type Role, roleOf } from "../../shared/committees.ts";

const dateFormat = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "UTC",
});
const dateTimeFormat = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Berlin",
});

/** Kalenderdatum JJJJ-MM-TT als TT.MM.JJJJ; anderen Text (FMP liefert ihn ungeprüft) unverändert. */
export function formatDay(day: string | null): string {
  if (!day) return "–";
  const date = new Date(`${day}T00:00:00Z`);
  // Ein unmögliches Datum wie 2026-02-30 würde JavaScript zum 02.03. umrechnen.
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day
    ? day
    : dateFormat.format(date);
}

const percentFormat = new Intl.NumberFormat("de-DE", {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  signDisplay: "exceptZero",
});
const pointsFormat = new Intl.NumberFormat("de-DE", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  signDisplay: "exceptZero",
});

/** Rendite als Anteil (0,123) in Prozent: „+12,3 %“; `null` als „–“. */
export const formatPercent = (value: number | null) => (value === null ? "–" : percentFormat.format(value));

const shareFormat = new Intl.NumberFormat("de-DE", { style: "percent", maximumFractionDigits: 0 });

/** Anteil (0,25) in Prozent ohne Vorzeichen: „25 %“. */
export const formatShare = (value: number) => shareFormat.format(value);

/** Differenz zweier Renditen in Prozentpunkten: „+4,1 Pp.“. */
export const formatPoints = (value: number | null) =>
  value === null ? "–" : `${pointsFormat.format(value * 100)}\u00a0Pp.`;

/** Zeitpunkt (ISO) in Berliner Zeit. */
export const formatDateTime = (iso: string) => dateTimeFormat.format(new Date(iso));

export const chamberLabel = { house: "House", senate: "Senate" } as const;

/** Name einer Person aus den FMP-Feldern. */
export const personName = (p: { firstName: string | null; lastName: string | null; office: string | null }) =>
  [p.firstName, p.lastName].filter(Boolean).join(" ") || p.office || "Unbekannt";

/** Kauf, Verkauf oder ein anderer Typ, wie FMP ihn liefert. */
export function tradeDirection(type: string | null): "buy" | "sell" | "other" {
  if (!type) return "other";
  if (/purchase/i.test(type)) return "buy";
  if (/sale/i.test(type)) return "sell";
  return "other";
}

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

type Seat = { type: "rep" | "sen"; state: string; district?: number | undefined };

/** Kammer einer Amtszeit. */
export const termChamber = (term: Seat) => (term.type === "sen" ? "Senate" : "House");

/** Wahlkreis: Staat und Distrikt im House (`CA-3`, ein Sitz für den ganzen Staat `AK-AL`), im Senate der Staat. */
export const seatLabel = (term: Seat) =>
  term.type === "sen" ? term.state : `${term.state}-${term.district ? term.district : "AL"}`;

/** Links zu Bioguide und congress.gov. */
export function memberLinks(bioguide: string, name: string) {
  const slug = name
    .normalize("NFD")
    .replace(/[^\p{L}\p{N} -]/gu, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-");
  return {
    bioguide: `https://bioguide.congress.gov/search/bio/${bioguide}`,
    congressGov: `https://www.congress.gov/member/${slug}/${bioguide}`,
  };
}

export const committeeChamberLabel = { house: "House", senate: "Senate", joint: "Joint" } as const;

const ROLE_LABELS: Record<Role, string> = {
  chair: "Chair",
  vice_chair: "Vice Chair",
  ranking_member: "Ranking Member",
  ex_officio: "Ex Officio",
  member: "Member",
};

/** Rolle nach Ebene, etwa „Subcommittee Chair“; ein unbekannter Titel erscheint, wie die Quelle ihn nennt. */
export function roleLabel(seat: CommitteeSeat, subcommittee: boolean) {
  const role = roleOf(seat.title);
  return `${subcommittee ? "Subcommittee" : "Committee"} ${role ? ROLE_LABELS[role] : seat.title}`;
}

export const sideLabel = { majority: "Mehrheit", minority: "Minderheit" } as const;
