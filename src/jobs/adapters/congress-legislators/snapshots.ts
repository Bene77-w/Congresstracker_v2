// Momentaufnahmen von congress-legislators: je Commit auf `main`, der eine gelesene Datei ändert, ein
// Quellstand mit Personen, Ausschüssen und Sitzen. Ausschüsse und Sitze liest der erste Stand eines
// Abrufs ganz, danach nur, wenn ihr Blob sich gegenüber dem vorigen Stand ändert; Personen einer
// unlesbaren Datei behalten ihren zuletzt gelesenen Stand.
import type { Problem } from "../../../shared/api.ts";
import { congressStart } from "../../../shared/committees.ts";
import { CONGRESS_119_START, type ProfileValue } from "../../../shared/legislators.ts";
import { hash16 } from "../../../shared/trade-id.ts";
import type { CongressPort, CongressSnapshot } from "../../sources.ts";
import { formatProblem, readCommittees, readMembership, seatCount } from "./committees.ts";
import {
  LEGISLATOR_FILES,
  legislatorSchema,
  profileValueOf,
  unknownLegislatorFields,
} from "./legislators.ts";
import {
  COMMITTEES_FILE,
  MEMBERSHIP_FILE,
  type SourceEntry,
  type SourceRepo,
  type SourceState,
  splitYamlList,
} from "./source.ts";

type Report = (p: Problem) => void;

export function congressLegislatorsPort(repo: SourceRepo): CongressPort {
  return {
    // Die Quelle trägt einen neuen Kongress erst nach Wochen bis Monaten vollständig ein (#47).
    aufbauphase: {
      sitzeVor(congress) {
        for (const blob of repo.blobsBefore(MEMBERSHIP_FILE, congressStart(congress))) {
          const seats = seatCount(repo.read(blob));
          if (seats > 0) return seats;
        }
        return null;
      },
    },

    *snapshots({ nach, nurAktuell }, report) {
      repo.fetch();
      const latest = nurAktuell ? repo.latestState() : null;
      const states = nurAktuell ? (latest ? [latest] : []) : repo.statesAfter(nach);
      const lastBlob: Record<string, string | null> = {};
      const current = new Map<string, { blob: string | null; values: Map<string, ProfileValue> }>();
      const cache = new Map<string, SourceEntry>();

      /** Inhalt einer Datei, wenn ihr Blob sich gegenüber dem vorigen Stand ändert, sonst `null`. */
      const readChanged = <T>(
        state: SourceState,
        file: string,
        expected: string,
        read: (content: string) => T | null,
      ): T | null => {
        const blob = state.dateien[file] ?? null;
        if (file in lastBlob && lastBlob[file] === blob) return null;
        lastBlob[file] = blob;
        const result = blob === null ? null : read(repo.read(blob));
        if (!result) report(formatProblem(file, blob, state, expected));
        return result;
      };

      for (const state of states) {
        for (const file of LEGISLATOR_FILES) {
          const blob = state.dateien[file] ?? null;
          if (current.get(file)?.blob === blob && blob !== null) continue;
          const values = readLegislators(repo, file, blob, state, cache, report);
          if (values) current.set(file, { blob, values });
        }
        // `current` vor `historical`: Wer in beiden steht, gilt mit seinem aktuellen Eintrag.
        const personen = new Map<string, ProfileValue>();
        for (const file of [...LEGISLATOR_FILES].reverse())
          for (const [id, value] of current.get(file)?.values ?? []) personen.set(id, value);

        const snapshot: CongressSnapshot = {
          stand: state.commit,
          zeitpunkt: state.zeitpunkt,
          datum: state.datum,
          hash: hash16(JSON.stringify(state.dateien)),
          personen,
          ausschuesse: readChanged(state, COMMITTEES_FILE, "YAML-Liste von Ausschüssen", (content) =>
            readCommittees(content, state, report),
          ),
          sitze: readChanged(state, MEMBERSHIP_FILE, "Zuordnung von Ausschüssen zu Sitzen", (content) =>
            readMembership(content, state, report),
          ),
        };
        yield snapshot;
      }
    },

    // Die Mitgliedschaften ändern sich am seltensten (Median 36,5 Tage, höchstens 86): Ihr letzter
    // Quellstand bestimmt, ob die Quelle stillsteht.
    letzteAenderung() {
      const last = repo.lastChange(MEMBERSHIP_FILE);
      return last && { stand: last.commit, zeitpunkt: last.zeitpunkt, was: MEMBERSHIP_FILE };
    },
  };
}

/** Enthält der Eintrag eine Amtszeit oder Rolle, die nach Beginn des 119. Kongresses endet? */
const endsAfter119 = (text: string) =>
  [...text.matchAll(/\bend: ['"]?(\d{4}-\d{2}-\d{2})/g)].some(([, day]) => (day ?? "") > CONGRESS_119_START);

/** Liest die Profilwerte einer Datei eines Quellstands; `null`, wenn sie fehlt oder unlesbar ist. */
function readLegislators(
  repo: SourceRepo,
  file: string,
  blob: string | null,
  state: SourceState,
  cache: Map<string, SourceEntry>,
  report: Report,
): Map<string, ProfileValue> | null {
  const entries = blob === null ? null : splitYamlList(repo.read(blob), endsAfter119, cache);
  if (!entries) {
    report(formatProblem(file, blob, state, "YAML-Liste von Personen"));
    return null;
  }
  const values = new Map<string, ProfileValue>();
  for (const entry of entries) {
    for (const field of entry.value === undefined ? [] : unknownLegislatorFields(entry.value)) {
      report({
        schluessel: `profil-neues-feld:${file}:${field}`,
        zeitpunkt: state.zeitpunkt,
        titel: `Neues Feld „${field}“ in ${file}`,
        text: `congress-legislators führt ein Feld, das das Profil-Update nicht kennt; es wird nicht übernommen. Zuerst gesehen im Quellstand ${state.commit.slice(0, 7)} vom ${state.datum}.`,
      });
    }
    const parsed = entry.error === undefined ? legislatorSchema.safeParse(entry.value) : undefined;
    if (parsed?.success) {
      const value = profileValueOf(parsed.data);
      if (value) values.set(parsed.data.id.bioguide, value);
      continue;
    }
    const issues =
      entry.error ??
      parsed?.error.issues.map((i) => `${i.path.join(".") || "Eintrag"}: ${i.message}`).join("\n");
    report({
      schluessel: `profil-fehlerhafte-zeile:${file}:${hash16(entry.text)}`,
      zeitpunkt: state.zeitpunkt,
      titel: `Fehlerhafter Eintrag in ${file}`,
      text: `${issues}\n\nQuellstand ${state.commit.slice(0, 7)} vom ${state.datum}. Der Eintrag wird übersprungen, das Profil behält seinen bisherigen Stand.\n\n${entry.text.slice(0, 2000)}`,
    });
  }
  return values;
}
