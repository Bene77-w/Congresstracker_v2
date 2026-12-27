import { type ReactNode, useEffect, useRef } from "react";
import { cn } from "../../src/web/lib/cn.ts";
import type { Einheit } from "../eingabe.ts";
import { AnfrageFehler } from "./daten.ts";

/** Kopf eines Schritts: was jetzt zu tun ist und die eine Hauptaktion. */
export function Kopf({ titel, satz, children }: { titel: ReactNode; satz: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 border-line border-b bg-surface px-4 py-3 lg:px-6">
      <div className="min-w-0">
        <h1 className="font-bold text-xl leading-tight tracking-tight">{titel}</h1>
        <p className="text-ink-muted">{satz}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

const MARKEN = {
  neutral: "border-control-line bg-surface text-ink",
  gut: "border-transparent bg-buy-soft text-buy",
  warnung: "border-transparent bg-warn-soft text-warn",
  fehler: "border-transparent bg-danger-soft text-danger",
  info: "border-transparent bg-accent-soft text-accent-strong",
};
export function Marke({ art = "neutral", children }: { art?: keyof typeof MARKEN; children: ReactNode }) {
  return (
    <span className={cn("inline-block rounded-sm border px-2 font-semibold text-sm", MARKEN[art])}>
      {children}
    </span>
  );
}

export function Hinweis({ art = "warnung", children }: { art?: "warnung" | "fehler"; children: ReactNode }) {
  return (
    <div role="status" className={cn("rounded-md px-3.5 py-2.5", MARKEN[art])}>
      {children}
    </div>
  );
}

export function Fehler({ von }: { von: (Error | null)[] }) {
  const fehler = von.find(Boolean);
  if (!fehler) return null;
  return (
    <div role="alert" className={cn("rounded-md px-3.5 py-2.5", MARKEN.fehler)}>
      {fehler.message}
      {fehler instanceof AnfrageFehler && fehler.stellen.length > 0 && <Stellen stellen={fehler.stellen} />}
    </div>
  );
}

const MAX_STELLEN = 8;
export const Stellen = ({ stellen }: { stellen: string[] }) => (
  <ul className="mt-1 list-disc pl-5 text-sm">
    {stellen.slice(0, MAX_STELLEN).map((s) => (
      <li key={s}>{s}</li>
    ))}
    {stellen.length > MAX_STELLEN && <li>und {stellen.length - MAX_STELLEN} weitere Stellen</li>}
  </ul>
);

export const Quelllink = ({ url }: { url: string }) => (
  <a href={url} target="_blank" rel="noreferrer" className="text-accent text-sm underline underline-offset-3">
    {new URL(url).hostname.replace(/^www\./, "")} <span aria-hidden>↗</span>
    <span className="sr-only">(neuer Tab)</span>
  </a>
);

export const Zitat = ({ children }: { children: ReactNode }) => (
  <blockquote className="my-1 border-control-line border-l-3 pl-3 text-ink-muted text-sm">
    {children}
  </blockquote>
);

export const karte = "rounded-lg border border-line bg-surface";
export const feld =
  "rounded-md border border-control-line bg-surface px-3 py-1.5 placeholder:text-ink-subtle disabled:text-ink-subtle";

function Forschung({ einheit }: { einheit: Einheit }) {
  const { vorgaenge = [], kurzfassung, luecken } = einheit;
  return (
    <>
      <div className={karte}>
        <div className="px-4 py-3">
          <h3 className="font-semibold">Zuständigkeit</h3>
          <p lang={einheit.text ? "en" : "de"} className="whitespace-pre-wrap">
            {einheit.text ?? "Kein amtlicher Text vorhanden."}
          </p>
          {einheit.url && <Quelllink url={einheit.url} />}
          {einheit.hinweis && <p className="mt-1 text-ink-muted text-sm">{einheit.hinweis}</p>}
        </div>
      </div>
      <div className={karte}>
        <div className="px-4 py-3">
          <h3 className="font-semibold">
            {vorgaenge.length === 1 ? "Recherche: 1 Vorgang" : `Recherche: ${vorgaenge.length} Vorgänge`}
          </h3>
          {kurzfassung && <p>{kurzfassung}</p>}
          {luecken && <p className="mt-1 text-ink-muted text-sm">Offen: {luecken}</p>}
        </div>
        {vorgaenge.map((v) => (
          <div key={v.titel} className="border-line-subtle border-t px-4 py-3">
            <h4 className="font-semibold">{v.titel}</h4>
            <p>{v.wirkung}</p>
            {v.stand && <p className="text-ink-muted text-sm">{v.stand}</p>}
            <ul className="mt-2 space-y-2">
              {v.belege.map((b) => (
                <li key={`${b.datum}${b.inhalt}`} className="text-sm">
                  <span className="text-ink-muted">{b.datum}:</span> {b.inhalt}
                  {b.zitat && <Zitat>{b.zitat}</Zitat>} <Quelllink url={b.url} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </>
  );
}

/** Jurisdiction-Text und Recherche eines Ausschusses, der Hauptausschuss aufklappbar. */
export function QuellenAnsicht({ einheit, kontext }: { einheit: Einheit; kontext: Einheit | null }) {
  return (
    <div className="space-y-3">
      <Forschung einheit={einheit} />
      {kontext && (
        <details key={einheit.code}>
          <summary className="w-fit cursor-pointer font-medium text-accent">
            Zum Hauptausschuss: {kontext.name}
          </summary>
          <div className="mt-3 space-y-3">
            <Forschung einheit={kontext} />
          </div>
        </details>
      )}
    </div>
  );
}

/** Setzt den Fokus auf die Überschrift, wenn ein anderer Eintrag geöffnet wird, nicht beim ersten Laden. */
export function useFokus(schluessel: string | undefined) {
  const ziel = useRef<HTMLHeadingElement>(null);
  const vorher = useRef(schluessel);
  useEffect(() => {
    if (schluessel !== undefined && vorher.current !== schluessel) ziel.current?.focus();
    vorher.current = schluessel;
  }, [schluessel]);
  return ziel;
}
