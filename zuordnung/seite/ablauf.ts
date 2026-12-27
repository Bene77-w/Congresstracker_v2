// Reihenfolge der Schritte und was für den nächsten fehlt.
import type { Stand } from "../api.ts";
import { modellName } from "../api.ts";

export const SCHRITTE = ["eingabe", "muster", "vergleich", "zuordnung", "freigabe"] as const;
export type Schritt = (typeof SCHRITTE)[number];
export const TITEL: Record<Schritt, string> = {
  eingabe: "Eingabe",
  muster: "Musterlösung",
  vergleich: "Modellvergleich",
  zuordnung: "Zuordnung",
  freigabe: "Freigabe",
};

export interface SchrittStand {
  fertig: boolean;
  text: string;
  /** Warum der Schritt noch nicht möglich ist. */
  gesperrt: string | null;
}

export function schritte(stand: Stand | undefined): Record<Schritt, SchrittStand> {
  const dateien = [stand?.jurisdiction, stand?.recherche, stand?.industries].filter(Boolean).length;
  const muster = stand?.muster ?? [];
  const geloest = muster.filter((f) => f.fertig).length;
  const gewaehlt = stand?.modelle.find((m) => m.id === stand.auswahl);
  const fertigePakete = stand?.pakete.filter((p) => p.stand === "fertig").length ?? 0;
  const pakete = stand?.pakete.length ?? 0;

  const ohneDateien = dateien < 3 ? "Dafür fehlen noch Eingabedateien." : null;
  const ohneMuster =
    ohneDateien ??
    (muster.length > 0 && geloest === muster.length
      ? null
      : `Dafür müssen alle Musterfälle fertig sein (${geloest} von ${muster.length}).`);
  const ohneModell = ohneMuster ?? (gewaehlt ? null : "Dafür musst du erst ein Modell wählen.");
  const unfertig =
    ohneModell ??
    (fertigePakete === pakete
      ? null
      : `Dafür müssen alle Hauptausschüsse zugeordnet sein (${fertigePakete} von ${pakete}).`);
  const freigabe = stand?.freigabe;
  const zeile = (fertig: boolean, text: string, gesperrt: string | null): SchrittStand => ({
    fertig: fertig && !gesperrt,
    text: gesperrt ? "noch gesperrt" : text,
    gesperrt,
  });
  return {
    eingabe: zeile(dateien === 3, `${dateien} von 3 Dateien`, null),
    muster: zeile(!ohneMuster, `${geloest} von ${muster.length} fertig`, ohneDateien),
    vergleich: zeile(!!gewaehlt, gewaehlt ? modellName(gewaehlt) : "Modell wählen", ohneMuster),
    zuordnung: zeile(!unfertig, `${fertigePakete} von ${pakete} fertig`, ohneModell),
    freigabe: zeile(
      !!freigabe && !freigabe.geaendert,
      freigabe ? (freigabe.geaendert ? "seither geändert" : "freigegeben") : "offen",
      unfertig,
    ),
  };
}
