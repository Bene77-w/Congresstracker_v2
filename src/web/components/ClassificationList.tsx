import type { ReactNode } from "react";
import { CLASSIFICATION_FIELDS, type Classification } from "../../shared/classification.ts";

type Field = keyof Classification;

export const CLASSIFICATION_LABELS: Record<Field, string> = {
  sector: "Sektor",
  industry: "Industry",
  sicCode: "SIC-Code",
  sicDescription: "SIC-Beschreibung",
  isEtf: "ETF",
  isFund: "Fonds",
  isAdr: "ADR",
  isActivelyTrading: "Aktiv gehandelt",
  cik: "CIK",
  cusip: "CUSIP",
  isin: "ISIN",
};

/** Wert eines Felds, wie die Sektor-Quelle ihn liefert; Kennzeichen als „ja“/„nein“, fehlende als „–“. */
export function formatClassification(value: Classification[Field]): string {
  if (value === null || value === "") return "–";
  if (typeof value === "boolean") return value ? "ja" : "nein";
  return value;
}

/** Felder einer Klassifikation als Beschreibungsliste, mit den Feldnamen der Klassifikation; `extra` hängt weitere Zeilen an. */
export function ClassificationList({
  value,
  fields = CLASSIFICATION_FIELDS,
  extra,
}: {
  value: Classification;
  fields?: readonly Field[];
  extra?: ReactNode;
}) {
  return (
    <dl className="mt-2 grid grid-cols-1 sm:grid-cols-[minmax(10rem,14rem)_1fr]">
      {fields.map((field) => (
        <div key={field} className="contents">
          <dt className="border-line-subtle pt-2 text-ink-muted sm:border-b sm:py-2">
            {CLASSIFICATION_LABELS[field]} <code className="font-mono text-ink-subtle text-xs">{field}</code>
          </dt>
          <dd className="border-line-subtle border-b pb-2 sm:py-2">{formatClassification(value[field])}</dd>
        </div>
      ))}
      {extra}
    </dl>
  );
}
