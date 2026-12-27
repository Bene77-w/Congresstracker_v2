import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "../../../src/web/components/ui/button.tsx";
import { cn } from "../../../src/web/lib/cn.ts";
import type { Musterfall, Stand } from "../../api.ts";
import { Fehler, feld, Kopf, Marke, QuellenAnsicht, useFokus } from "../bausteine.tsx";
import { useMusterfall, useQuellen } from "../daten.ts";

export function Musterloesung({ stand, code }: { stand: Stand; code: string | undefined }) {
  const { kongress, ausschuesse, muster: faelle } = stand;
  const speichere = useMusterfall(kongress);
  const navigate = useNavigate();
  const [suche, setSuche] = useState("");
  const offen = faelle.find((f) => !f.fertig);
  const fall = faelle.find((f) => f.code === code) ?? offen ?? faelle[0];
  const nummer = fall ? faelle.indexOf(fall) : -1;
  const ausschuss = ausschuesse.find((a) => a.code === fall?.code);
  const quellen = useQuellen(kongress, ausschuss?.code);
  const titel = useFokus(fall?.code);
  const alleFertig = faelle.length > 0 && !offen;

  const oeffne = (ziel: string | undefined) => {
    setSuche("");
    navigate({ to: "/", search: { kongress, schritt: "muster", ...(ziel && { code: ziel }) } });
  };
  const aendere = (teil: Partial<Musterfall>) => {
    if (!fall) return;
    const { code, muss, darf } = fall;
    speichere.mutate({ code, loesung: { muss, darf, fertig: false, ...teil } });
  };
  const markiere = (industry: string, als: "muss" | "darf") => {
    if (!fall) return;
    const ohne = (liste: string[]) => liste.filter((i) => i !== industry);
    const war = fall[als].includes(industry);
    aendere({
      muss: ohne(fall.muss),
      darf: ohne(fall.darf),
      ...(!war && { [als]: [...ohne(fall[als]), industry] }),
    });
  };
  const fertig = () => {
    if (!fall) return;
    aendere({ fertig: true });
    const naechster = [...faelle.slice(nummer + 1), ...faelle.slice(0, nummer)].find((f) => !f.fertig);
    if (naechster) oeffne(naechster.code);
  };

  const treffer = (stand.industries?.namen ?? []).filter((i) =>
    i.toLowerCase().includes(suche.toLowerCase()),
  );
  const entfernen = fall && (
    <Button
      size="sm"
      onClick={() => {
        speichere.mutate({ code: fall.code, loesung: null });
        oeffne(undefined);
      }}
    >
      Fall entfernen
    </Button>
  );
  const leer = fall && !fall.muss.length && !fall.darf.length;

  return (
    <>
      <Kopf
        titel={fall ? `Fall ${nummer + 1} von ${faelle.length}` : "Musterlösung"}
        satz={
          !fall
            ? "Wähle schwierige Unterausschüsse, an denen sich die Modelle messen."
            : alleFertig
              ? "Alle Fälle sind fertig. Eine Änderung öffnet den Fall wieder."
              : "Markiere, was zugeordnet werden muss oder darf. Alles andere gilt als falsch."
        }
      >
        {fall && ausschuss && !fall.fertig && (
          <Button variant="primary" onClick={fertig}>
            {leer ? "Fertig, keine Industry" : "Fertig"}
          </Button>
        )}
        {alleFertig && (
          <Button asChild variant="primary">
            <Link to="/" search={{ kongress, schritt: "vergleich" }}>
              Weiter zum Modellvergleich
            </Link>
          </Button>
        )}
      </Kopf>
      <div className="flex flex-wrap items-center gap-1 border-line border-b px-4 py-2 lg:px-6">
        <nav aria-label="Musterfälle" className="flex flex-wrap gap-1">
          {faelle.map((f, i) => (
            <Link
              key={f.code}
              to="/"
              search={{ kongress, schritt: "muster", code: f.code }}
              onClick={() => setSuche("")}
              aria-current={f === fall ? "true" : undefined}
              title={ausschuesse.find((a) => a.code === f.code)?.name}
              className={cn(
                "min-w-9 rounded-sm border border-control-line bg-surface px-1.5 py-0.5 text-center text-sm",
                f.fertig && "border-buy bg-buy-soft font-semibold text-buy",
                f === fall && "outline-2 outline-accent",
              )}
            >
              {f.fertig && "✓"}
              {i + 1}
              <span className="sr-only">
                {f.fertig ? ", fertig" : ", offen"}: {ausschuesse.find((a) => a.code === f.code)?.name}
              </span>
            </Link>
          ))}
        </nav>
        <select
          aria-label="Fall hinzufügen"
          value=""
          onChange={(e) => {
            speichere.mutate({ code: e.target.value, loesung: { muss: [], darf: [], fertig: false } });
            oeffne(e.target.value);
          }}
          className={cn(feld, "ml-auto max-w-56 px-2 py-0.5 text-sm")}
        >
          <option value="" disabled>
            Fall hinzufügen …
          </option>
          {ausschuesse
            .filter((a) => !faelle.some((f) => f.code === a.code))
            .map((a) => (
              <option key={a.code} value={a.code}>
                {a.code} {a.name}
              </option>
            ))}
        </select>
      </div>
      {speichere.error && (
        <div className="px-4 pt-3 lg:px-6">
          <Fehler von={[speichere.error]} />
        </div>
      )}
      {fall && !ausschuss && (
        <div className="space-y-3 px-4 py-4 lg:px-6">
          <p>{fall.code} steht nicht mehr in den Jurisdiction-Texten.</p>
          {entfernen}
        </div>
      )}
      {fall && ausschuss && (
        <div className="lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_minmax(22rem,28rem)]">
          <section aria-label="Quellen" className="relative px-4 py-4 lg:overflow-y-auto lg:px-6">
            <div className="max-w-3xl">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 ref={titel} tabIndex={-1} className="font-bold text-xl leading-tight">
                    {ausschuss.name}
                  </h2>
                  {ausschuss.hauptausschuss && <p className="text-ink-muted">{ausschuss.hauptausschuss}</p>}
                </div>
                {entfernen}
              </div>
              <Fehler von={[quellen.error]} />
              {quellen.data && <QuellenAnsicht {...quellen.data} />}
            </div>
          </section>
          <section
            aria-label="Industries"
            className="flex flex-col border-line border-t bg-surface lg:min-h-0 lg:border-t-0 lg:border-l"
          >
            <div className="space-y-2 border-line border-b px-4 py-3">
              <input
                type="search"
                aria-label="Industry suchen"
                placeholder={`Industry suchen (${stand.industries?.namen.length})`}
                value={suche}
                onChange={(e) => setSuche(e.target.value)}
                className={cn(feld, "w-full")}
              />
              {(["muss", "darf"] as const).map((als) => (
                <div key={als} className="flex flex-wrap items-center gap-1">
                  <span className="w-12 font-semibold text-sm">{als === "muss" ? "Muss" : "Darf"}</span>
                  {fall[als].length === 0 && <span className="text-ink-subtle">–</span>}
                  {fall[als].map((i) => (
                    <button
                      key={i}
                      type="button"
                      aria-label={`${i} entfernen`}
                      onClick={() => markiere(i, als)}
                      className="cursor-pointer"
                    >
                      <Marke art={als === "muss" ? "info" : "neutral"}>
                        {i} <span aria-hidden>×</span>
                      </Marke>
                    </button>
                  ))}
                </div>
              ))}
            </div>
            <ul className="relative max-h-[60vh] overflow-y-auto lg:max-h-none lg:min-h-0 lg:flex-1">
              {treffer.map((i) => (
                <li
                  key={i}
                  className={cn(
                    "flex items-center gap-1.5 border-line-subtle border-b px-4 py-1",
                    [...fall.muss, ...fall.darf].includes(i) && "bg-accent-soft",
                  )}
                >
                  <span className="flex-1">{i}</span>
                  {(["muss", "darf"] as const).map((als) => {
                    const an = fall[als].includes(i);
                    return (
                      <button
                        key={als}
                        type="button"
                        aria-pressed={an}
                        aria-label={`${i}: ${als}`}
                        onClick={() => markiere(i, als)}
                        className={cn(
                          "w-18 cursor-pointer rounded-sm border border-control-line bg-surface py-0.5 text-sm hover:bg-surface-muted",
                          an && "border-accent bg-accent font-semibold text-on-accent hover:bg-accent-strong",
                        )}
                      >
                        {an && "✓ "}
                        {als === "muss" ? "Muss" : "Darf"}
                      </button>
                    );
                  })}
                </li>
              ))}
              {treffer.length === 0 && <li className="px-4 py-3 text-ink-muted">Keine Industry heißt so.</li>}
            </ul>
          </section>
        </div>
      )}
    </>
  );
}
