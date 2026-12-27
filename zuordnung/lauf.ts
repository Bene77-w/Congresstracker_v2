// Läufe der Modelle: je Hauptausschuss eine Datei, Fertiges bleibt, ein neuer Start holt den Rest.
import type { Ablage, Laufdatei } from "./ablage.ts";
import { type Modell, modellId, type Umfang } from "./api.ts";
import type { Paket } from "./auftrag.ts";
import { type AdapterVerzeichnis, Laufstopp } from "./modelle.ts";

/** Gleichzeitige Pakete je Modell. */
const PARALLEL = 3;

interface Lauf {
  abbruch: AbortController;
  inArbeit: Set<string>;
  laeuft: Umfang | null;
  meldung: string | null;
}

export function laeufe(ablage: Ablage, adapter: AdapterVerzeichnis) {
  const alle = new Map<string, Lauf>();
  const datei = (id: string, paket: Paket) => `laeufe/${id}/${paket.code}.json` as const;

  /** Ergebnis oder Fehler zum heutigen Stand von Regel und Eingabe; Überholtes zählt als offen. */
  const lies = (kongress: number, id: string, paket: Paket): Laufdatei | null => {
    const gespeichert = ablage.lies(kongress, datei(id, paket));
    return gespeichert?.stand === paket.stand ? gespeichert : null;
  };
  const ergebnis = (kongress: number, id: string, paket: Paket) => {
    const gespeichert = lies(kongress, id, paket);
    return gespeichert && "ergebnis" in gespeichert ? gespeichert.ergebnis : null;
  };

  async function bearbeite(kongress: number, modell: Modell, paket: Paket, lauf: Lauf): Promise<void> {
    const id = modellId(modell);
    const beginn = Date.now();
    lauf.inArbeit.add(paket.code);
    const kopf = () => ({ stand: paket.stand, ende: new Date().toISOString() });
    try {
      const ergebnis = await adapter[modell.programm](paket, modell, lauf.abbruch.signal);
      const dauerS = Math.round((Date.now() - beginn) / 1000);
      ablage.schreibe(kongress, datei(id, paket), { ...kopf(), dauerS, ergebnis });
    } catch (error) {
      if (lauf.abbruch.signal.aborted) return;
      const meldung = error instanceof Error ? error.message : String(error);
      if (error instanceof Laufstopp) {
        lauf.meldung = meldung;
        lauf.abbruch.abort();
      } else ablage.schreibe(kongress, datei(id, paket), { ...kopf(), fehler: meldung });
    } finally {
      lauf.inArbeit.delete(paket.code);
    }
  }

  return {
    lies,
    ergebnis,
    stand: (kongress: number, id: string) => {
      const lauf = alle.get(`${kongress}/${id}`);
      return {
        laeuft: lauf?.laeuft ?? null,
        meldung: lauf?.meldung ?? null,
        inArbeit: lauf?.inArbeit ?? new Set<string>(),
      };
    },
    /** Startet alle offenen und gescheiterten Pakete. Läuft das Modell schon, passiert nichts. */
    starte(kongress: number, modell: Modell, umfang: Umfang, pakete: Paket[]): void {
      const schluessel = `${kongress}/${modellId(modell)}`;
      if (alle.get(schluessel)?.laeuft) return;
      const lauf: Lauf = {
        abbruch: new AbortController(),
        inArbeit: new Set(),
        laeuft: umfang,
        meldung: null,
      };
      alle.set(schluessel, lauf);
      const offen = pakete.filter((p) => !ergebnis(kongress, modellId(modell), p));
      const arbeiter = async () => {
        for (let p = offen.shift(); p && !lauf.abbruch.signal.aborted; p = offen.shift())
          await bearbeite(kongress, modell, p, lauf);
      };
      Promise.all(Array.from({ length: PARALLEL }, arbeiter))
        .catch((error) => {
          lauf.meldung = String(error);
        })
        .finally(() => {
          lauf.laeuft = null;
        });
    },
    halteAn: (kongress: number, id: string) => alle.get(`${kongress}/${id}`)?.abbruch.abort(),
    halteAlleAn: () => {
      for (const lauf of alle.values()) lauf.abbruch.abort();
    },
  };
}
