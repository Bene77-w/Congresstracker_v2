import { Link } from "@tanstack/react-router";
import { Button } from "../../../src/web/components/ui/button.tsx";
import { cn } from "../../../src/web/lib/cn.ts";
import { modellName, type PaketStand, type Stand } from "../../api.ts";
import { Fehler, Hinweis, Kopf, karte, Marke } from "../bausteine.tsx";
import { useLaufStart, useLaufStopp } from "../daten.ts";

const REIHENFOLGE: PaketStand["stand"][] = ["fehler", "laeuft", "offen", "fertig"];
const MARKE = {
  fehler: <Marke art="fehler">Fehler</Marke>,
  laeuft: <Marke art="info">läuft</Marke>,
  offen: <Marke>offen</Marke>,
  fertig: <Marke art="gut">✓ fertig</Marke>,
};

export function Zuordnung({ stand }: { stand: Stand }) {
  const { kongress, pakete } = stand;
  const starte = useLaufStart(kongress);
  const stoppe = useLaufStopp(kongress);
  const modell = stand.modelle.find((m) => m.id === stand.auswahl);
  if (!modell) return null;
  const fertig = pakete.filter((p) => p.stand === "fertig").length;
  const fehler = pakete.filter((p) => p.stand === "fehler").length;
  const alle = fertig === pakete.length;
  const sortiert = [...pakete].sort((a, b) => REIHENFOLGE.indexOf(a.stand) - REIHENFOLGE.indexOf(b.stand));
  return (
    <>
      <Kopf
        titel="Zuordnung"
        satz={
          alle
            ? "Alle Hauptausschüsse sind bearbeitet und automatisch geprüft."
            : modell.laeuft === "muster"
              ? `${modellName(modell)} arbeitet noch am Modellvergleich. Danach kannst du hier starten.`
              : modell.laeuft
                ? `${modellName(modell)} arbeitet. Du kannst die Seite schließen, der Laptop muss an bleiben.`
                : `${modellName(modell)} bearbeitet die ${pakete.length - fertig} übrigen Hauptausschüsse.`
        }
      >
        {alle ? (
          <Button asChild variant="primary">
            <Link to="/" search={{ kongress, schritt: "freigabe" }}>
              Weiter zur Freigabe
            </Link>
          </Button>
        ) : modell.laeuft === "muster" ? null : modell.laeuft ? (
          <Button onClick={() => stoppe.mutate([modell.id])}>Anhalten</Button>
        ) : (
          <Button variant="primary" onClick={() => starte.mutate({ modelle: [modell.id], umfang: "alle" })}>
            {fertig + fehler > 0 ? "Fortsetzen" : "Starten"}
          </Button>
        )}
      </Kopf>
      <div className="relative space-y-4 px-4 py-5 lg:overflow-y-auto lg:px-6">
        <Fehler von={[starte.error, stoppe.error]} />
        {modell.meldung && !modell.laeuft && (
          <Hinweis>Der Lauf wurde angehalten: {modell.meldung}. Fertiges bleibt erhalten.</Hinweis>
        )}
        {fehler > 0 && !modell.laeuft && (
          <Hinweis>
            {fehler === 1 ? "Ein Hauptausschuss ist" : `${fehler} Hauptausschüsse sind`} am Aufruf oder an der
            automatischen Prüfung gescheitert. „Fortsetzen“ versucht es noch einmal.
          </Hinweis>
        )}
        <div className="flex max-w-4xl items-center gap-3">
          <progress
            value={fertig}
            max={pakete.length}
            aria-label="Fortschritt"
            className="h-2 min-w-0 flex-1 appearance-none overflow-hidden rounded-full bg-line [&::-moz-progress-bar]:bg-accent [&::-webkit-progress-bar]:bg-line [&::-webkit-progress-value]:bg-accent"
          />
          <span>
            {fertig} von {pakete.length}
          </span>
        </div>
        <ul className={cn(karte, "max-w-4xl divide-y divide-line-subtle")}>
          {sortiert.map((p) => (
            <li key={p.code} className="px-4 py-2">
              <div className="flex items-baseline justify-between gap-x-4">
                <span>
                  {p.name}{" "}
                  <span className="text-ink-muted text-sm">
                    {p.einheiten === 1 ? "1 Ausschuss" : `${p.einheiten} Ausschüsse`}
                  </span>
                </span>
                <span className="shrink-0">{MARKE[p.stand]}</span>
              </div>
              {p.fehler && <p className="whitespace-pre-wrap text-danger text-sm">{p.fehler}</p>}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
