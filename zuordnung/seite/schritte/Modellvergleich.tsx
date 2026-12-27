import { Link, useNavigate } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { Button } from "../../../src/web/components/ui/button.tsx";
import { cn } from "../../../src/web/lib/cn.ts";
import {
  type Bewertung,
  type Modell,
  type ModellStand,
  modellId,
  modellName,
  PROGRAMME,
  type Programm,
  type Stand,
} from "../../api.ts";
import { Fehler, feld, Hinweis, Kopf, karte, Marke } from "../bausteine.tsx";
import { useAuswahl, useLaufStart, useLaufStopp, useModelle, useSchluessel, useVergleich } from "../daten.ts";

export function Modellvergleich({ stand, nurAbweichung }: { stand: Stand; nurAbweichung: boolean }) {
  const { kongress, modelle } = stand;
  const starte = useLaufStart(kongress);
  const stoppe = useLaufStopp(kongress);
  const waehle = useAuswahl(kongress);
  const auswahl = waehle.isPending ? waehle.variables : stand.auswahl;
  const setzeModelle = useModelle(kongress);
  const [abgewaehlt, setAbgewaehlt] = useState<string[]>([]);
  const navigate = useNavigate();
  const fortschritt = modelle.map((m) => m.muster.fertig).join("-");
  const { data: vergleich, error } = useVergleich(kongress, fortschritt);

  const laufend = modelle.filter((m) => m.laeuft);
  const ohneSchluessel = (m: ModellStand) => m.programm === "jev" && !stand.openrouterSchluessel;
  const offen = modelle.filter(
    (m) => !abgewaehlt.includes(m.id) && !ohneSchluessel(m) && m.muster.fertig < m.muster.gesamt,
  );
  const gewaehlt = modelle.find((m) => m.id === auswahl);
  const mitErgebnis = modelle.filter((m) => vergleich?.modelle.some((v) => v.id === m.id));
  const abweichend = (antworten: Record<string, Bewertung>) =>
    Object.values(antworten).some((a) => a.fehlend.length > 0 || a.falsch.length > 0);
  const faelle = vergleich?.faelle.filter((f) => !nurAbweichung || abweichend(f.antworten)) ?? [];

  return (
    <>
      <Kopf
        titel="Modellvergleich"
        satz={
          laufend.length
            ? `${laufend.map(modellName).join(", ")} ${laufend.length === 1 ? "arbeitet" : "arbeiten"} an den Musterfällen.`
            : offen.length
              ? "Kreuze Modelle an und lass sie die Musterfälle lösen."
              : gewaehlt
                ? `${modellName(gewaehlt)} ist gewählt.`
                : "Wähle das Modell für die Zuordnung."
        }
      >
        {laufend.length > 0 ? (
          <Button onClick={() => stoppe.mutate(laufend.map((m) => m.id))}>Anhalten</Button>
        ) : (
          offen.length > 0 && (
            <Button
              variant={gewaehlt ? "default" : "primary"}
              onClick={() => starte.mutate({ modelle: offen.map((m) => m.id), umfang: "muster" })}
            >
              {offen.length === 1 ? "1 Modell starten" : `${offen.length} Modelle starten`}
            </Button>
          )
        )}
        {gewaehlt && (
          <Button asChild variant="primary">
            <Link to="/" search={{ kongress, schritt: "zuordnung" }}>
              Weiter zur Zuordnung
            </Link>
          </Button>
        )}
      </Kopf>
      <div className="relative space-y-4 px-4 py-5 lg:overflow-y-auto lg:px-6">
        <Fehler von={[starte.error, stoppe.error, waehle.error, setzeModelle.error, error]} />
        {modelle.map(
          (m) =>
            m.meldung && (
              <Hinweis key={m.id}>
                <strong>{modellName(m)}</strong> wurde angehalten: {m.meldung}
              </Hinweis>
            ),
        )}
        <div className={cn(karte, "relative overflow-x-auto")}>
          <table className="w-full whitespace-nowrap text-sm">
            <caption className="sr-only">Modelle und ihr Ergebnis an den Musterfällen</caption>
            <thead className="bg-surface-muted text-left text-ink-muted">
              <tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:font-semibold">
                <th scope="col">Modell</th>
                <th scope="col">Aufruf über</th>
                <th scope="col">Bearbeitet</th>
                <th scope="col" className="text-right">
                  Komplett richtig
                </th>
                <th scope="col" className="text-right">
                  Richtig
                </th>
                <th scope="col" className="text-right">
                  Fehlend
                </th>
                <th scope="col" className="text-right">
                  Falsch
                </th>
                <th scope="col">Für die Zuordnung</th>
                <th scope="col">
                  <span className="sr-only">Entfernen</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {modelle.map((m) => {
                const wert = vergleich?.modelle.find((v) => v.id === m.id);
                return (
                  <tr
                    key={m.id}
                    className={cn(
                      "border-line-subtle border-t [&>*]:px-3 [&>*]:py-2",
                      m.id === auswahl && "bg-accent-soft",
                    )}
                  >
                    <th scope="row" className="text-left font-medium">
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={!abgewaehlt.includes(m.id) && !ohneSchluessel(m)}
                          disabled={ohneSchluessel(m)}
                          onChange={(e) =>
                            setAbgewaehlt((alt) =>
                              e.target.checked ? alt.filter((id) => id !== m.id) : [...alt, m.id],
                            )
                          }
                        />
                        {modellName(m)}
                      </label>
                    </th>
                    <td>{PROGRAMME[m.programm]}</td>
                    <td>
                      {m.laeuft && "läuft, "}
                      {m.muster.fertig} von {m.muster.gesamt}
                    </td>
                    {wert ? (
                      <>
                        <td className="text-right font-bold">
                          {wert.komplett} von {wert.faelle}
                        </td>
                        <td className="text-right">{wert.richtig}</td>
                        <td className="text-right">{wert.fehlend}</td>
                        <td className="text-right">{wert.falsch}</td>
                      </>
                    ) : (
                      <td colSpan={4} className="text-right text-ink-subtle">
                        noch kein Ergebnis
                      </td>
                    )}
                    <td>
                      {wert && (
                        <label className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="auswahl"
                            aria-label={`${modellName(m)} für die Zuordnung wählen`}
                            checked={m.id === auswahl}
                            onChange={() => waehle.mutate(m.id)}
                          />
                          {m.id === auswahl ? "gewählt" : "wählen"}
                        </label>
                      )}
                    </td>
                    <td className="text-right">
                      {m.id !== auswahl && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={setzeModelle.isPending}
                          aria-label={`${modellName(m)} entfernen`}
                          onClick={() => setzeModelle.mutate(modelle.filter((x) => x !== m).map(nurModell))}
                        >
                          Entfernen
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {modelle.some((m) => m.programm === "jev") && <Jev schluessel={stand.openrouterSchluessel} />}
        <NeuesModell
          vorhanden={modelle.map((m) => m.id)}
          fuegeHinzu={(m) => setzeModelle.mutate([...modelle.map(nurModell), m])}
        />
        {vergleich && mitErgebnis.length > 0 && (
          <>
            <label className="flex w-fit items-center gap-2">
              <input
                type="checkbox"
                checked={nurAbweichung}
                onChange={(e) =>
                  navigate({
                    to: "/",
                    search: { kongress, schritt: "vergleich", ...(e.target.checked && { abweichung: true }) },
                    replace: true,
                  })
                }
              />
              Nur Fälle mit Abweichung
            </label>
            <div className={cn(karte, "relative overflow-x-auto")}>
              <table className="w-full text-sm [overflow-wrap:normal]">
                <caption className="sr-only">Antworten der Modelle je Musterfall</caption>
                <thead className="bg-surface-muted text-left text-ink-muted">
                  <tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:font-semibold">
                    <th scope="col">Fall</th>
                    <th scope="col">Musterlösung</th>
                    {mitErgebnis.map((m) => (
                      <th key={m.id} scope="col">
                        {modellName(m)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {faelle.map((f) => (
                    <tr key={f.code} className="border-line-subtle border-t align-top [&>*]:px-3 [&>*]:py-2">
                      <th scope="row" className="min-w-44 text-left font-medium">
                        <Link
                          to="/"
                          search={{ kongress, schritt: "muster", code: f.code }}
                          className="text-accent underline underline-offset-3"
                        >
                          {f.name}
                        </Link>
                      </th>
                      <td className="min-w-40">
                        {[...f.muss, ...f.darf.map((i) => `${i} (darf)`)].map((i) => (
                          <span key={i} className="block">
                            {i}
                          </span>
                        ))}
                        {!f.muss.length && !f.darf.length && "keine Industry"}
                      </td>
                      {mitErgebnis.map((m) => (
                        <td key={m.id} className="min-w-44">
                          <Antwort wert={f.antworten[m.id]} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </>
  );
}

const nurModell = ({ programm, modell, effort }: Modell): Modell => ({ programm, modell, effort });

function Antwort({ wert }: { wert: Bewertung | undefined }) {
  if (!wert) return <span className="text-ink-subtle">offen</span>;
  const { richtig, erlaubt, falsch, fehlend } = wert;
  const leer = !richtig.length && !erlaubt.length && !falsch.length && !fehlend.length;
  return (
    <span className="flex flex-col items-start gap-1">
      {leer && <Marke art="gut">✓ keine</Marke>}
      {richtig.map((i) => (
        <Marke key={i} art="gut">
          ✓ {i}
        </Marke>
      ))}
      {erlaubt.map((i) => (
        <Marke key={i}>erlaubt: {i}</Marke>
      ))}
      {falsch.map((i) => (
        <Marke key={i} art="fehler">
          falsch: {i}
        </Marke>
      ))}
      {fehlend.map((i) => (
        <Marke key={i} art="warnung">
          fehlt: {i}
        </Marke>
      ))}
    </span>
  );
}

function Jev({ schluessel }: { schluessel: boolean }) {
  const speichere = useSchluessel();
  const [wert, setWert] = useState("");
  if (schluessel)
    return (
      <p className="text-ink-muted text-sm">
        Jev liefert nur Wahrscheinlichkeiten. Begründung und Zitat fehlen bei seinen Zuordnungen.
      </p>
    );
  return (
    <form
      className="space-y-1 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        speichere.mutate(wert, { onSuccess: () => setWert("") });
      }}
    >
      <label htmlFor="schluessel">
        Jev braucht einen OpenRouter-Schlüssel. Er wird nicht gespeichert und gilt, bis du das Programm
        beendest.
      </label>
      <div className="flex max-w-md gap-2">
        <input
          id="schluessel"
          type="password"
          autoComplete="off"
          required
          value={wert}
          onChange={(e) => setWert(e.target.value)}
          className={cn(feld, "min-w-0 flex-1")}
        />
        <Button type="submit">Übernehmen</Button>
      </div>
      <Fehler von={[speichere.error]} />
    </form>
  );
}

function NeuesModell({ vorhanden, fuegeHinzu }: { vorhanden: string[]; fuegeHinzu: (m: Modell) => void }) {
  const [doppelt, setDoppelt] = useState(false);
  function sende(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const daten = new FormData(e.currentTarget);
    const programm = daten.get("programm") as Programm;
    const modell: Modell = {
      programm,
      modell: String(daten.get("modell")).trim(),
      effort: (programm !== "jev" && String(daten.get("effort")).trim()) || null,
    };
    const schonDa = vorhanden.includes(modellId(modell));
    setDoppelt(schonDa);
    if (schonDa) return;
    fuegeHinzu(modell);
    e.currentTarget.reset();
  }
  return (
    <details>
      <summary className="w-fit cursor-pointer font-medium text-accent">Weiteres Modell hinzufügen</summary>
      <form onSubmit={sende} className="mt-2 flex flex-wrap items-end gap-3 text-sm">
        <label>
          Aufruf über
          <select name="programm" className={cn(feld, "block")}>
            {Object.entries(PROGRAMME).map(([id, name]) => (
              <option key={id} value={id}>
                {id === "jev" ? "OpenRouter (Jev)" : name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Modell, bei OpenCode mit Anbieter
          <input
            name="modell"
            required
            placeholder="openrouter/google/gemini-…"
            className={cn(feld, "block w-72")}
          />
        </label>
        <label>
          Effort
          <select name="effort" defaultValue="high" className={cn(feld, "block")}>
            <option value="">Standard</option>
            {["low", "medium", "high", "xhigh", "max"].map((e) => (
              <option key={e}>{e}</option>
            ))}
          </select>
        </label>
        <Button type="submit">Hinzufügen</Button>
        {doppelt && (
          <p role="alert" className="text-danger">
            Dieses Modell steht schon in der Liste.
          </p>
        )}
      </form>
    </details>
  );
}
