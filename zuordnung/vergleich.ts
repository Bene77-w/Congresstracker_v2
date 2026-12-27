// Vergleich der Modelle an der Musterlösung.
import type { Ergebnis } from "./antwort.ts";
import type { Bewertung, Musterfall, Vergleich } from "./api.ts";

function bewerte({ muss, darf }: Musterfall, ergebnis: Ergebnis): Bewertung {
  const genannt = ergebnis.zuordnungen.map((z) => z.industry);
  return {
    richtig: genannt.filter((i) => muss.includes(i)),
    erlaubt: genannt.filter((i) => darf.includes(i)),
    falsch: genannt.filter((i) => !muss.includes(i) && !darf.includes(i)),
    fehlend: muss.filter((i) => !genannt.includes(i)),
  };
}

/** `antwort` liefert `null`, solange ein Modell den Ausschuss nicht bearbeitet hat. */
export function vergleiche(
  faelle: (Musterfall & { name: string })[],
  ids: string[],
  antwort: (id: string, code: string) => Ergebnis | null,
): Vergleich {
  const bewertet = faelle.map((fall) => ({
    ...fall,
    antworten: Object.fromEntries(
      ids.flatMap((id) => {
        const ergebnis = antwort(id, fall.code);
        return ergebnis ? [[id, bewerte(fall, ergebnis)]] : [];
      }),
    ),
  }));
  return {
    faelle: bewertet,
    modelle: ids.flatMap((id) => {
      const antworten = bewertet.flatMap((f) => f.antworten[id] ?? []);
      if (!antworten.length) return [];
      const summe = (feld: keyof Bewertung) => antworten.reduce((n, a) => n + a[feld].length, 0);
      return {
        id,
        richtig: summe("richtig"),
        fehlend: summe("fehlend"),
        falsch: summe("falsch"),
        komplett: antworten.filter((a) => !a.fehlend.length && !a.falsch.length).length,
        faelle: antworten.length,
      };
    }),
  };
}
