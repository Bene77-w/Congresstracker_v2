// Adapter congress-legislators (CC0): bedient den Teil Kongress aus einer lokalen Git-Kopie, die
// zugleich die Rohdaten dieser Quelle ist (ADR: Quelle ist das YAML in `main`).
import { dataLayout } from "../../../shared/paths.ts";
import { updateProfiles } from "../../profiles/update-profiles.ts";
import type { SourceDefinition } from "../../sources.ts";
import { createSourceRepo } from "./source.ts";

/** congress-legislators im Quellen-Verzeichnis; `remote` ist das Git-Remote (Tests: ein lokales Repo). */
export function congressLegislatorsSource(remote: string): SourceDefinition {
  return {
    name: "congress-legislators",
    label: "congress-legislators",
    parts: ["kongress"],
    zugaenge: [],
    open({ dataRoot }) {
      const repo = createSourceRepo(dataLayout(dataRoot).legislators, remote);
      return { kongress: { update: (profilesDir, run) => updateProfiles(repo, profilesDir, run) } };
    },
  };
}
