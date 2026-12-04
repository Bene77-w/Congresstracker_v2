import { Link } from "@tanstack/react-router";
import type { MemberSummary } from "../../../shared/api.ts";
import { latestTerm, memberName } from "../../../shared/legislators.ts";
import { EmptyState, Page, QueryState } from "../../components/Page.tsx";
import { useMembers } from "../../lib/api.ts";
import { plural, seatLabel, termChamber } from "../../lib/format.ts";

const byName = (a: MemberSummary, b: MemberSummary) =>
  `${a.profile.name.last} ${a.profile.name.first}`.localeCompare(
    `${b.profile.name.last} ${b.profile.name.first}`,
    "de",
  );

/** Alle Mitglieder ab dem 119. Kongress, auch ohne Trades und ausgeschiedene, nach Nachname. */
export function MembersPage() {
  const members = useMembers();
  return (
    <Page title="Abgeordnete">
      <QueryState
        queries={[members]}
        label="Abgeordnete werden geladen"
        render={() =>
          members.data?.length ? (
            <MemberTable members={members.data.toSorted(byName)} />
          ) : (
            <EmptyState title="Noch keine Profile">
              Nach dem ersten Profil-Update stehen hier alle Mitglieder ab dem 119. Kongress.
            </EmptyState>
          )
        }
      />
    </Page>
  );
}

const cell = "px-3.5 py-2.5";

function MemberTable({ members }: { members: MemberSummary[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface shadow-card">
      <table className="w-full border-collapse">
        <caption className="px-3.5 py-2.5 text-left text-ink-muted text-sm">
          {plural(members.length, "Mitglied", "Mitglieder")} ab dem 119. Kongress,{" "}
          {members.filter((m) => m.serving).length} im Amt
        </caption>
        <thead>
          <tr className="border-line border-y bg-surface-muted text-left text-ink-subtle text-sm">
            {["Name", "Partei", "Kammer", "Wahlkreis", "Status"].map((label) => (
              <th key={label} scope="col" className={`${cell} font-semibold`}>
                {label}
              </th>
            ))}
            <th scope="col" className={`${cell} text-right font-semibold`}>
              Trades
            </th>
          </tr>
        </thead>
        <tbody>
          {members.map((member) => {
            const term = latestTerm(member.profile);
            return (
              <tr key={member.bioguide} className="border-line-subtle border-b last:border-b-0">
                <th scope="row" className={`${cell} text-left font-normal`}>
                  <Link
                    to="/abgeordnete/$bioguide"
                    params={{ bioguide: member.bioguide }}
                    className="font-semibold text-accent underline underline-offset-3"
                  >
                    {memberName(member.profile)}
                  </Link>
                </th>
                <td className={cell}>{term.party ?? "–"}</td>
                <td className={cell}>{termChamber(term)}</td>
                <td className={`${cell} whitespace-nowrap`}>{seatLabel(term)}</td>
                <td className={cell}>{member.serving ? "im Amt" : "ausgeschieden"}</td>
                <td className={`${cell} text-right tabular-nums`}>{member.tradeCount}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
