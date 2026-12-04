import { Link, useParams } from "@tanstack/react-router";
import type { CommitteeDetail } from "../../../shared/api.ts";
import { latestTerm, memberName } from "../../../shared/legislators.ts";
import { CorrectionNote } from "../../components/CorrectionNote.tsx";
import { ErrorState, Loading, Page } from "../../components/Page.tsx";
import { TradeTable } from "../../components/TradeTable.tsx";
import { useCommittee } from "../../lib/api.ts";
import { committeeChamberLabel, formatDay, roleLabel, sideLabel } from "../../lib/format.ts";

/** Ausschuss-Seite: Ober- und Unterausschüsse, Mitglieder mit Rolle und Zeitraum, ihre Trades. */
export function CommitteePage() {
  const { code } = useParams({ from: "/ausschuesse/$code" });
  const committee = useCommittee(code);
  if (committee.isPending)
    return (
      <Page title="Ausschuss">
        <Loading label="Ausschuss wird geladen" />
      </Page>
    );
  if (committee.isError)
    return (
      <Page title="Ausschuss">
        <ErrorState error={committee.error} />
      </Page>
    );
  return <Committee committee={committee.data} />;
}

const card = "rounded-lg border border-line bg-surface shadow-card";
const cell = "px-3.5 py-2.5";
const link = "text-accent underline underline-offset-3";

function Committee({ committee }: { committee: CommitteeDetail }) {
  const { parent, unterausschuesse, mitglieder } = committee;
  return (
    <Page title={committee.name}>
      <p className="-mt-2 mb-6 text-ink-muted">
        {committeeChamberLabel[committee.kammer]} · {parent ? "Unterausschuss" : "Ausschuss"} ·{" "}
        <span className="font-mono">{committee.code}</span>
        {committee.aktiv ? "" : " · nicht mehr geführt"}
      </p>

      {(parent || unterausschuesse.length > 0) && (
        <section aria-labelledby="struktur" className={`${card} mb-6 px-5 py-4`}>
          <h2 id="struktur" className="font-semibold text-lg">
            {parent ? "Ausschuss" : "Unterausschüsse"}
          </h2>
          <ul className="mt-2 grid gap-1">
            {(parent ? [parent] : unterausschuesse).map((c) => (
              <li key={c.code}>
                <Link to="/ausschuesse/$code" params={{ code: c.code }} className={link}>
                  {c.name}
                </Link>
                {c.aktiv ? "" : <span className="text-ink-muted text-sm"> · nicht mehr geführt</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <Members
        title="Aktuelle Mitglieder"
        rows={mitglieder.filter((m) => m.aktuell)}
        empty="Heute ohne Mitglieder."
        subcommittee={parent !== null}
      />
      <Members
        title="Frühere Mitgliedschaften"
        rows={mitglieder.filter((m) => !m.aktuell)}
        empty="Keine früheren Mitgliedschaften."
        subcommittee={parent !== null}
      />
      <TradeTable
        trades={committee.trades}
        caption="Trades der Mitglieder während ihrer Mitgliedschaft"
        empty="Keine Trades während einer Mitgliedschaft."
        columns={["meldedatum", "person", "wertpapier", "typ", "handelsdatum", "betrag"]}
      />
    </Page>
  );
}

function Members({
  title,
  rows,
  empty,
  subcommittee,
}: {
  title: string;
  rows: CommitteeDetail["mitglieder"];
  empty: string;
  subcommittee: boolean;
}) {
  return (
    <section aria-label={title} className={`${card} mt-6 overflow-x-auto`}>
      <table className="w-full border-collapse">
        <caption className="px-3.5 pt-3 pb-2 text-left font-semibold text-lg">{title}</caption>
        {rows.length > 0 && (
          <thead>
            <tr className="border-line border-y bg-surface-muted text-left text-ink-subtle text-sm">
              {["Name", "Partei", "Rolle", "Seite", "Rang", "Von", "Bis"].map((label) => (
                <th key={label} scope="col" className={`${cell} font-semibold`}>
                  {label}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td className={`${cell} text-ink-muted`}>{empty}</td>
            </tr>
          )}
          {rows.map((m) => (
            <tr key={`${m.bioguide}-${m.von}`} className="border-line-subtle border-b last:border-b-0">
              <th scope="row" className={`${cell} text-left font-normal`}>
                <Link to="/abgeordnete/$bioguide" params={{ bioguide: m.bioguide }} className={link}>
                  {memberName(m.profile)}
                </Link>
              </th>
              <td className={cell}>{latestTerm(m.profile).party ?? "–"}</td>
              <td className={cell}>
                {roleLabel(m.seat, subcommittee)}
                {m.seat.title && <span className="block text-ink-muted text-sm">„{m.seat.title}“</span>}
                {m.korrektur && <CorrectionNote korrektur={m.korrektur} />}
              </td>
              <td className={cell}>{sideLabel[m.seat.side]}</td>
              <td className={`${cell} tabular-nums`}>{m.seat.rank ?? "–"}</td>
              <td className={`${cell} whitespace-nowrap`}>{formatDay(m.von)}</td>
              <td className={`${cell} whitespace-nowrap`}>{m.aktuell ? "heute" : formatDay(m.bis)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
