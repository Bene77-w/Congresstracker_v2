import { Link } from "@tanstack/react-router";
import type { CommitteeSummary } from "../../../shared/api.ts";
import { EmptyState, Page, QueryState } from "../../components/Page.tsx";
import { useCommittees } from "../../lib/api.ts";
import { committeeChamberLabel, plural } from "../../lib/format.ts";

/** Alle Ausschüsse nach Kammer, Unterausschüsse unter ihrem Ausschuss. */
export function CommitteesPage() {
  const committees = useCommittees();
  return (
    <Page title="Ausschüsse">
      <QueryState
        queries={[committees]}
        label="Ausschüsse werden geladen"
        render={() =>
          committees.data?.length ? (
            <CommitteeList committees={committees.data} />
          ) : (
            <EmptyState title="Noch keine Ausschüsse">
              Nach dem ersten Profil-Update stehen hier alle Ausschüsse nach Kammer mit Unterausschüssen.
            </EmptyState>
          )
        }
      />
    </Page>
  );
}

const byName = (a: CommitteeSummary, b: CommitteeSummary) => a.name.localeCompare(b.name, "en");

function CommitteeList({ committees }: { committees: CommitteeSummary[] }) {
  const subs = Map.groupBy(
    committees.filter((c) => c.oberausschuss),
    (c) => c.oberausschuss,
  );
  const top = committees.filter((c) => !c.oberausschuss).toSorted(byName);
  return (
    <div className="grid gap-6 xl:grid-cols-3">
      {(["house", "senate", "joint"] as const).map((kammer) => {
        const list = top.filter((c) => c.kammer === kammer);
        if (list.length === 0) return null;
        return (
          <section
            key={kammer}
            aria-labelledby={`kammer-${kammer}`}
            className="rounded-lg border border-line bg-surface px-5 py-4 shadow-card"
          >
            <h2 id={`kammer-${kammer}`} className="font-semibold text-lg">
              {committeeChamberLabel[kammer]}
            </h2>
            <ul className="mt-2 grid gap-3">
              {list.map((committee) => (
                <li key={committee.code}>
                  <CommitteeLink committee={committee} />
                  {subs.has(committee.code) && (
                    <ul className="mt-1 grid gap-1 border-line-subtle border-l-2 pl-3 text-sm">
                      {subs
                        .get(committee.code)
                        ?.toSorted(byName)
                        .map((sub) => (
                          <li key={sub.code}>
                            <CommitteeLink committee={sub} />
                          </li>
                        ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function CommitteeLink({ committee }: { committee: CommitteeSummary }) {
  return (
    <>
      <Link
        to="/ausschuesse/$code"
        params={{ code: committee.code }}
        className="text-accent underline underline-offset-3"
      >
        {committee.name}
      </Link>{" "}
      <span className="text-ink-muted text-sm">
        · {committee.aktiv ? plural(committee.mitglieder, "Mitglied", "Mitglieder") : "nicht mehr geführt"}
      </span>
    </>
  );
}
