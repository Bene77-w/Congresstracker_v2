import { Link, useNavigate } from "@tanstack/react-router";
import { type DragEvent, useRef, useState } from "react";
import { Button } from "../../../src/web/components/ui/button.tsx";
import { cn } from "../../../src/web/lib/cn.ts";
import type { EingabeAntwort, Stand } from "../../api.ts";
import { Kopf, karte, Marke, Stellen } from "../bausteine.tsx";
import { AnfrageFehler, useEingabe } from "../daten.ts";

const ARTEN = { jurisdiction: "Jurisdiction-Texte", recherche: "Recherche", industries: "Industries" };
type Art = EingabeAntwort["art"];

const zahl = (n: number, eins: string, viele: string) =>
  `${n.toLocaleString("de-DE")} ${n === 1 ? eins : viele}`;

function kennzahl(stand: Stand | undefined, art: Art): string | null {
  if (art === "jurisdiction" && stand?.jurisdiction)
    return `${zahl(stand.jurisdiction.hauptausschuesse, "Hauptausschuss", "Hauptausschüsse")}, ${stand.jurisdiction.zuzuordnen} zuzuordnen`;
  if (art === "recherche" && stand?.recherche) return zahl(stand.recherche.vorgaenge, "Vorgang", "Vorgänge");
  if (art === "industries" && stand?.industries)
    return `${zahl(stand.industries.namen.length, "Industry", "Industries")} von ${stand.industries.quelle}`;
  return null;
}

export function Eingabe({ stand }: { stand: Stand | undefined }) {
  const eingabe = useEingabe();
  const navigate = useNavigate();
  const auswahl = useRef<HTMLInputElement>(null);
  const [ueber, setUeber] = useState(false);
  const [abgelehnt, setAbgelehnt] = useState<{ name: string; fehler: Error }[]>([]);
  const vollstaendig = !!stand?.jurisdiction && !!stand.recherche && !!stand.industries;

  async function nimm(dateien: File[]) {
    const fehler: typeof abgelehnt = [];
    let kongress: number | undefined;
    for (const datei of dateien) {
      try {
        kongress = (await eingabe.mutateAsync(await datei.text())).kongress;
      } catch (e) {
        fehler.push({ name: datei.name, fehler: e as Error });
      }
    }
    setAbgelehnt(fehler);
    if (kongress) navigate({ to: "/", search: { kongress, schritt: "eingabe" } });
  }
  const ziehen = {
    onDragOver: (e: DragEvent) => {
      e.preventDefault();
      setUeber(true);
    },
    onDragLeave: () => setUeber(false),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setUeber(false);
      void nimm([...e.dataTransfer.files]);
    },
  };

  return (
    <>
      <Kopf
        titel="Eingabe"
        satz={
          vollstaendig
            ? "Alle Dateien sind da. Eine neue Datei ersetzt die alte."
            : "Lege die drei JSON-Dateien ab, einzeln oder zusammen."
        }
      >
        {vollstaendig && (
          <Button asChild variant="primary">
            <Link to="/" search={{ kongress: stand.kongress, schritt: "muster" }}>
              Weiter zur Musterlösung
            </Link>
          </Button>
        )}
      </Kopf>
      <div className="relative space-y-4 px-4 py-5 lg:overflow-y-auto lg:px-6">
        <section
          aria-label="Dateien ablegen"
          {...ziehen}
          className={cn(
            "flex max-w-4xl flex-wrap items-center justify-center gap-3 rounded-lg border-2 border-ink-subtle border-dashed p-6 text-ink-muted",
            ueber && "border-accent bg-accent-soft",
          )}
        >
          Dateien hierher ziehen
          <Button
            onClick={() => auswahl.current?.click()}
            variant={vollstaendig ? "default" : "primary"}
            disabled={eingabe.isPending}
          >
            Dateien auswählen
          </Button>
          <input
            ref={auswahl}
            type="file"
            multiple
            hidden
            accept=".json,application/json"
            aria-label="Eingabedateien"
            onChange={(e) => {
              void nimm([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
        </section>
        {abgelehnt.map(({ name, fehler }) => (
          <div
            key={name}
            role="alert"
            className="max-w-4xl rounded-md bg-danger-soft px-3.5 py-2.5 text-danger"
          >
            <strong>{name}</strong> wurde nicht übernommen. {fehler.message}
            {fehler instanceof AnfrageFehler && <Stellen stellen={fehler.stellen} />}
          </div>
        ))}
        <ul className={cn(karte, "max-w-4xl divide-y divide-line-subtle")}>
          {(Object.keys(ARTEN) as Art[]).map((art) => {
            const wert = kennzahl(stand, art);
            return (
              <li key={art} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
                <div className="min-w-56 flex-1">
                  <span className="block font-semibold">{ARTEN[art]}</span>
                  {wert ? (
                    <>
                      <Marke art="gut">✓ gültig</Marke> {wert}, Stand {stand?.[art]?.stand}
                    </>
                  ) : (
                    <span className="text-ink-muted">fehlt noch</span>
                  )}
                </div>
                <a
                  href={`/api/vorlagen/${art}`}
                  download
                  className="text-accent text-sm underline underline-offset-3"
                >
                  Vorlage herunterladen<span className="sr-only">: {ARTEN[art]}</span>
                </a>
              </li>
            );
          })}
        </ul>
        {!!stand?.recherche?.unbekannt.length && (
          <p className="max-w-4xl rounded-md bg-warn-soft px-3.5 py-2.5 text-warn">
            Die Recherche enthält Ausschüsse, die in den Jurisdiction-Texten fehlen. Sie werden nicht
            zugeordnet: {stand.recherche.unbekannt.join(", ")}
          </p>
        )}
        {!!stand?.jurisdiction && !!stand.recherche?.ohneRecherche.length && (
          <p className="max-w-4xl rounded-md bg-warn-soft px-3.5 py-2.5 text-warn">
            Ohne Recherche, nur mit Jurisdiction-Text: {stand.recherche.ohneRecherche.join(", ")}
          </p>
        )}
      </div>
    </>
  );
}
