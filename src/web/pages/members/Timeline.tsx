import { Link } from "@tanstack/react-router";
import type { MemberDetail } from "../../../shared/api.ts";
import { congressOf, congressStart, roleOf } from "../../../shared/committees.ts";
import { CorrectionNote } from "../../components/CorrectionNote.tsx";
import { cn } from "../../lib/cn.ts";
import { formatDay, roleLabel, sideLabel } from "../../lib/format.ts";

type Period = MemberDetail["mitgliedschaften"][number];

/**
 * Zeitstrahl der Mitgliedschaften seit dem 119. Kongress: je Ausschuss eine Zeile mit Balken über
 * die Kongresse und den Zeiträumen als Text; Rollenwechsel und Korrekturen sind markiert.
 */
export function Timeline({ periods }: { periods: Period[] }) {
  if (periods.length === 0)
    return <p className="mt-1 text-ink-muted">Keine Ausschussmitgliedschaft seit dem 119. Kongress.</p>;

  const from = Date.parse(congressStart(Math.min(...periods.map((p) => congressOf(p.code)))));
  const to = Math.max(...periods.map((p) => Date.parse(p.bis)));
  const at = (day: string) => ((Date.parse(day) - from) / (to - from)) * 100;
  // Nach Code: Ein Unterausschuss-Code beginnt mit dem seines Ausschusses und steht darunter.
  const rows = [...Map.groupBy(periods, (p) => p.code)].toSorted(([a], [b]) => a.localeCompare(b));

  return (
    <ul className="mt-3 grid gap-4">
      {rows.map(([, list]) => {
        const { committee } = list[0] as Period;
        const sub = committee.oberausschuss !== null;
        return (
          <li key={committee.code} className={cn(sub && "pl-4")}>
            <Link
              to="/ausschuesse/$code"
              params={{ code: committee.code }}
              className="font-semibold text-accent underline underline-offset-3"
            >
              {committee.name}
            </Link>
            <span className="text-ink-muted text-sm"> · {sub ? "Unterausschuss" : "Ausschuss"}</span>
            <div aria-hidden="true" className="relative mt-1.5 h-2.5 rounded-sm bg-line-subtle">
              {list.map((p) => (
                <div
                  key={p.von}
                  className={cn(
                    "absolute inset-y-0 rounded-sm border-surface border-l-2",
                    p.korrektur
                      ? "bg-warn"
                      : roleOf(p.seat?.title) === "member"
                        ? "bg-control-line"
                        : "bg-accent",
                  )}
                  style={{ left: `${at(p.von)}%`, width: `${at(p.bis) - at(p.von)}%` }}
                />
              ))}
            </div>
            <ul className="mt-1 text-sm">
              {list.map((p, i) => {
                const { seat } = p;
                const before = list[i - 1]?.seat;
                const roleChange =
                  list[i - 1]?.bis === p.von && before && seat && before.title !== seat.title;
                return (
                  <li key={p.von}>
                    {formatDay(p.von)} bis {p.aktuell ? "heute" : formatDay(p.bis)}:{" "}
                    {seat
                      ? `${roleLabel(seat, sub)}${seat.title ? ` („${seat.title}“)` : ""}, ${sideLabel[seat.side]}${seat.rank ? `, Rang ${seat.rank}` : ""}`
                      : "kein Mitglied"}
                    {roleChange && (
                      <span className="ml-2 rounded-sm bg-accent-soft px-1.5 font-semibold text-accent-strong">
                        Rollenwechsel
                      </span>
                    )}
                    {p.korrektur && (
                      <span className="ml-2">
                        <CorrectionNote korrektur={p.korrektur} />
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}
