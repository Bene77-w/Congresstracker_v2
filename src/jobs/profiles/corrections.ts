// Korrekturen von Mitgliedschaften (Glossar: Korrektur): Der Nutzer pflegt sie von Hand in der
// Korrekturdatei des Daten-Repos; sie kommen mit dem Holen des Daten-Repos vor jedem Lauf an.
import { existsSync, readFileSync } from "node:fs";
import type { MembershipRow, Problem } from "../../shared/api.ts";
import {
  applyCorrections,
  type Correction,
  correctionSchema,
  membershipPeriods,
} from "../../shared/committees.ts";
import type { ProfileFile } from "../../shared/legislators.ts";
import { hash16 } from "../../shared/trade-id.ts";
import { type ProcessedState, profileLayout } from "./update-profiles.ts";

/**
 * Liest die Korrekturdatei. Fehlerhafte Einträge werden gemeldet und ignoriert, eine unlesbare
 * Datei als Ganzes.
 */
function readCorrections(file: string, zeitpunkt: string) {
  const corrections: Correction[] = [];
  const problems: Problem[] = [];
  if (!existsSync(file)) return { corrections, problems };
  const content = readFileSync(file, "utf8");
  const report = (entry: string, grund: string) =>
    problems.push({
      schluessel: `korrektur-fehlerhaft:${hash16(entry)}`,
      zeitpunkt,
      titel: "Korrektur fehlerhaft",
      text: `${grund}\n\n${entry}\n\nDer Eintrag wird ignoriert, bis er in profile/korrekturen.json berichtigt ist.`,
    });
  let entries: unknown;
  try {
    entries = JSON.parse(content);
  } catch (error) {
    report(content, `Die Korrekturdatei ist kein gültiges JSON: ${(error as Error).message}`);
    return { corrections, problems };
  }
  if (!Array.isArray(entries)) {
    report(content, "Die Korrekturdatei ist keine Liste.");
    return { corrections, problems };
  }
  for (const entry of entries) {
    const parsed = correctionSchema.safeParse(entry);
    if (parsed.success) corrections.push(parsed.data);
    else
      report(
        JSON.stringify(entry),
        parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
      );
  }
  return { corrections, problems };
}

/**
 * Zeiträume der Mitgliedschaften aller Profile mit angewendeten Korrekturen, dazu Meldungen zu
 * fehlerhaften und durch die Quelle aufgehobenen Korrekturen. Das Commit-Datum eines Quellstands
 * kommt aus der Liste der verarbeiteten Quellstände.
 */
export function correctedMemberships(
  profilesDir: string,
  profiles: ProfileFile[],
  zeitpunkt: string,
): { memberships: MembershipRow[]; problems: Problem[] } {
  const layout = profileLayout(profilesDir);
  const { corrections, problems } = readCorrections(layout.corrections, zeitpunkt);
  const states: ProcessedState[] = existsSync(layout.states)
    ? JSON.parse(readFileSync(layout.states, "utf8"))
    : [];
  const days = new Map(states.map((s) => [s.commit, s.zeitpunkt.slice(0, 10)]));
  const commitDay = (quellstand: string) => days.get(quellstand) ?? "";
  const byPerson = Map.groupBy(corrections, (c) => c.bioguide);

  const memberships = profiles.flatMap((p) => {
    const applied = applyCorrections(p.mitgliedschaften, byPerson.get(p.bioguide) ?? [], commitDay);
    for (const { correction: c, datum } of applied.lifted)
      problems.push({
        schluessel: `korrektur-aufgehoben:${c.id}`,
        zeitpunkt: `${datum}T00:00:00.000Z`,
        titel: "Korrektur durch Quelle aufgehoben",
        text: `Die Korrektur ${c.id} (${p.bioguide}, ${c.ausschuss}, ab ${c.von}) gilt nur bis ${datum}: Ein Quellstand von diesem Tag ändert die Mitgliedschaft auf einen anderen Wert, ab dort gilt die Quelle.\n\nBeleg: ${c.beleg}`,
      });
    return membershipPeriods(applied.memberships).map((period) => ({
      bioguide: p.bioguide,
      ...period,
      korrektur: period.korrektur ?? null,
    }));
  });
  return { memberships, problems };
}
