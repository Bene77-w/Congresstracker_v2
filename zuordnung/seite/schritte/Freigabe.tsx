import { Link, useNavigate } from "@tanstack/react-router";
import { type FormEvent, type ReactNode, type RefObject, useState } from "react";
import { Button } from "../../../src/web/components/ui/button.tsx";
import { cn } from "../../../src/web/lib/cn.ts";
import type { Endergebnis, Stand } from "../../api.ts";
import {
  Fehler,
  feld,
  Kopf,
  karte,
  Marke,
  QuellenAnsicht,
  Quelllink,
  useFokus,
  Zitat,
} from "../bausteine.tsx";
import { useFreigabe, useQuellen, useZuordnungAendern, useZuordnungen } from "../daten.ts";

const FILTER: Record<string, { name: string; passt: (e: Endergebnis) => boolean }> = {
  alle: { name: "Alle", passt: () => true },
  unsicher: { name: "Unsicher", passt: (e) => !!e.unsicher },
  viele: { name: "Mehr als 2", passt: (e) => e.zuordnungen.length > 2 },
  ohne: { name: "Ohne Industry", passt: (e) => e.zuordnungen.length === 0 },
  geaendert: { name: "Geändert", passt: (e) => !!e.aenderung },
};
const rang = (e: Endergebnis) =>
  e.unsicher ? 0 : e.zuordnungen.length > 2 ? 1 : e.zuordnungen.length ? 2 : 3;

interface FreigabeProps {
  stand: Stand;
  code?: string;
  filter?: string;
  suche?: string;
}

export function Freigabe({ stand, code, filter = "alle", suche: gesuchtInUrl = "" }: FreigabeProps) {
  const { kongress, freigabe } = stand;
  const { data, error } = useZuordnungen(kongress);
  const gebeFrei = useFreigabe(kongress);
  const [suche, setSuche] = useState(gesuchtInUrl);
  const navigate = useNavigate();

  const gesucht = suche.toLowerCase();
  const { passt } = FILTER[filter] ?? { passt: () => true };
  const liste = (data ?? [])
    .filter(passt)
    .filter((e) =>
      [e.code, e.name, e.hauptausschuss ?? "", ...e.zuordnungen.map((z) => z.industry)].some((t) =>
        t.toLowerCase().includes(gesucht),
      ),
    )
    .sort((a, b) => rang(a) - rang(b));
  const offen = data?.find((e) => e.code === code);
  // Hier statt in Detail, weil Detail je Ausschuss neu entsteht und den vorigen nicht kennt.
  const titel = useFokus(code);
  const gezeigt = offen ?? liste[0];
  const naechster = gezeigt && liste[liste.indexOf(gezeigt) + 1];
  const adresse = (ziel: { code?: string; filter?: string }, text = suche) => ({
    ...{ kongress, schritt: "freigabe" as const },
    ...(filter !== "alle" && { filter }),
    ...(text && { suche: text }),
    ...ziel,
  });

  return (
    <>
      <Kopf
        titel="Freigabe"
        satz={
          freigabe && !freigabe.geaendert
            ? `Freigegeben am ${new Date(freigabe.datum).toLocaleString("de-DE", { dateStyle: "long", timeStyle: "short" })} Uhr.`
            : freigabe
              ? "Seit der letzten Freigabe hat sich etwas geändert. Gib das Mapping erneut frei."
              : "Unsichere Zuordnungen und solche mit mehr als zwei Industries stehen oben."
        }
      >
        {(!freigabe || freigabe.geaendert) && (
          <Button variant="primary" disabled={gebeFrei.isPending} onClick={() => gebeFrei.mutate()}>
            Mapping freigeben
          </Button>
        )}
      </Kopf>
      <div className="lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(17rem,22rem)_minmax(0,1fr)]">
        <section
          aria-label="Ausschüsse"
          className={cn(
            "flex-col border-line bg-surface lg:flex lg:min-h-0 lg:border-r",
            offen ? "hidden" : "flex",
          )}
        >
          <div className="space-y-2 border-line border-b px-4 py-3">
            <input
              type="search"
              aria-label="Ausschuss oder Industry suchen"
              placeholder="Ausschuss oder Industry suchen"
              value={suche}
              onChange={(e) => {
                setSuche(e.target.value);
                navigate({ to: "/", search: adresse({}, e.target.value), replace: true });
              }}
              className={cn(feld, "w-full")}
            />
            <select
              aria-label="Filter"
              value={filter}
              onChange={(e) => navigate({ to: "/", search: adresse({ filter: e.target.value }) })}
              className={cn(feld, "w-full")}
            >
              {Object.entries(FILTER).map(([id, f]) => (
                <option key={id} value={id}>
                  {f.name} ({data?.filter(f.passt).length ?? 0})
                </option>
              ))}
            </select>
          </div>
          <Fehler von={[error, gebeFrei.error]} />
          <ul className="relative divide-y divide-line-subtle lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
            {liste.map((e) => (
              <li key={e.code}>
                <Link
                  to="/"
                  search={adresse({ code: e.code })}
                  aria-current={e === gezeigt ? "true" : undefined}
                  className={cn(
                    "block px-4 py-2 hover:bg-surface-muted",
                    e === gezeigt && "lg:bg-accent-softer lg:hover:bg-accent-softer",
                  )}
                >
                  <span className="block font-medium">{e.name}</span>
                  <span className="block text-ink-muted text-sm">
                    {e.zuordnungen.map((z) => z.industry).join(", ") || "keine Industry"}
                  </span>
                  <Marken von={e} />
                </Link>
              </li>
            ))}
            {data && liste.length === 0 && (
              <li className="px-4 py-3 text-ink-muted">Kein Ausschuss passt.</li>
            )}
          </ul>
        </section>
        {gezeigt && (
          <section
            aria-label="Ausgewählter Ausschuss"
            className={cn("relative px-4 py-4 lg:block lg:overflow-y-auto lg:px-6", !offen && "hidden")}
          >
            <Detail
              key={gezeigt.code}
              kongress={kongress}
              ergebnis={gezeigt}
              industries={stand.industries?.namen ?? []}
              titel={titel}
            >
              <Button asChild size="sm" className="lg:hidden">
                <Link to="/" search={adresse({})}>
                  Zur Liste
                </Link>
              </Button>
              {naechster && (
                <Button asChild size="sm">
                  <Link to="/" search={adresse({ code: naechster.code })}>
                    Nächster
                  </Link>
                </Button>
              )}
            </Detail>
          </section>
        )}
      </div>
    </>
  );
}

const Marken = ({ von: e }: { von: Endergebnis }) => (
  <span className="flex flex-wrap gap-1">
    {e.unsicher && <Marke art="warnung">unsicher</Marke>}
    {e.zuordnungen.length > 2 && <Marke>{e.zuordnungen.length} Industries</Marke>}
    {e.aenderung && <Marke art="info">von dir geändert</Marke>}
  </span>
);

interface DetailProps {
  kongress: number;
  ergebnis: Endergebnis;
  industries: string[];
  titel: RefObject<HTMLHeadingElement | null>;
  children: ReactNode;
}
function Detail({ kongress, ergebnis: e, industries, titel, children }: DetailProps) {
  const quellen = useQuellen(kongress, e.code);
  const aendere = useZuordnungAendern(kongress);
  const { entfernt, ergaenzt } = e.aenderung ?? { entfernt: [], ergaenzt: [] };
  const entferne = (industry: string) =>
    aendere.mutate(
      ergaenzt.some((x) => x.industry === industry)
        ? { code: e.code, entfernt, ergaenzt: ergaenzt.filter((x) => x.industry !== industry) }
        : { code: e.code, entfernt: [...entfernt, industry], ergaenzt },
    );
  function ergaenze(ereignis: FormEvent<HTMLFormElement>) {
    ereignis.preventDefault();
    const formular = ereignis.currentTarget;
    const daten = new FormData(formular);
    const neu = { industry: String(daten.get("industry")), begruendung: String(daten.get("begruendung")) };
    aendere.mutate(
      { code: e.code, entfernt, ergaenzt: [...ergaenzt, neu] },
      { onSuccess: () => formular.reset() },
    );
  }
  return (
    <>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 ref={titel} tabIndex={-1} className="font-bold text-xl leading-tight">
            {e.name}
          </h2>
          {e.hauptausschuss && <p className="text-ink-muted">{e.hauptausschuss}</p>}
        </div>
        <div className="flex gap-2">{children}</div>
      </div>
      <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
        <div className={cn(karte, "divide-y divide-line-subtle xl:order-2 xl:sticky xl:top-0")}>
          <h3 className="px-4 py-3 font-semibold">Zuordnung</h3>
          {e.unsicher && <p className="bg-warn-soft px-4 py-2 text-warn">Unsicher: {e.unsicher}</p>}
          {e.zuordnungen.map((z) => (
            <div key={z.industry} className="px-4 py-3">
              <div className="flex items-start justify-between gap-2">
                <span className="font-semibold">{z.industry}</span>
                <Button
                  size="sm"
                  disabled={aendere.isPending}
                  aria-label={`${z.industry} entfernen`}
                  onClick={() => entferne(z.industry)}
                >
                  Entfernen
                </Button>
              </div>
              <p>
                {z.begruendung ??
                  `Ohne Begründung, Wahrscheinlichkeit ${Math.round((z.wahrscheinlichkeit ?? 0) * 100)} %`}
              </p>
              {z.zitat && <Zitat>Beleg: {z.zitat}</Zitat>}
              {z.url && <Quelllink url={z.url} />}
            </div>
          ))}
          {e.grund && <p className="px-4 py-3">{e.grund}</p>}
          {!e.grund && !e.zuordnungen.length && <p className="px-4 py-3">Keine Industry</p>}
          {e.aenderung && (
            <p className="px-4 py-3">
              {entfernt.length > 0 && `Von dir entfernt: ${entfernt.join(", ")}. `}
              <Button
                size="sm"
                variant="ghost"
                onClick={() => aendere.mutate({ code: e.code, entfernt: [], ergaenzt: [] })}
              >
                Änderungen zurücknehmen
              </Button>
            </p>
          )}
          <form onSubmit={ergaenze} className="space-y-2 px-4 py-3">
            <select
              name="industry"
              required
              defaultValue=""
              aria-label="Weitere Industry"
              className={cn(feld, "w-full")}
            >
              <option value="" disabled>
                Industry hinzufügen …
              </option>
              {industries
                .filter((i) => !e.zuordnungen.some((z) => z.industry === i))
                .map((i) => (
                  <option key={i}>{i}</option>
                ))}
            </select>
            <div className="flex gap-2">
              <input
                name="begruendung"
                required
                aria-label="Begründung"
                placeholder="Begründung in einem Satz"
                className={cn(feld, "min-w-0 flex-1")}
              />
              <Button type="submit" disabled={aendere.isPending}>
                Hinzufügen
              </Button>
            </div>
          </form>
          <Fehler von={[aendere.error]} />
        </div>
        <div className="min-w-0">
          <Fehler von={[quellen.error]} />
          {quellen.data && <QuellenAnsicht {...quellen.data} />}
        </div>
      </div>
    </>
  );
}
