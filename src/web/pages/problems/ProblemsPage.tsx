import { Link, Outlet, useParams } from "@tanstack/react-router";
import type { Problem } from "../../../shared/api.ts";
import { EmptyPane, MasterDetail, PaneHeading } from "../../components/MasterDetail.tsx";
import { QueryState } from "../../components/Page.tsx";
import { ListSummary, ReadMarker, ReadToggle } from "../../components/ReadToggle.tsx";
import { useProblems, useReadIds, useSetRead } from "../../lib/api.ts";
import { cn } from "../../lib/cn.ts";
import { formatDateTime } from "../../lib/format.ts";

/** Meldungen im Aufbau des Posteingangs: ungelesene zuerst, darunter die erledigten, je neueste zuerst. */
export function ProblemsPage() {
  const { schluessel } = useParams({ strict: false }) as { schluessel?: string };
  const problems = useProblems();
  const read = useReadIds("meldung");
  const setRead = useSetRead("meldung");
  const unread = problems.data?.filter((p) => !read.data?.has(p.schluessel)) ?? [];
  const done = problems.data?.filter((p) => read.data?.has(p.schluessel)) ?? [];

  return (
    <MasterDetail
      title="Meldungen"
      header={
        problems.data &&
        read.data && (
          <ListSummary
            count={problems.data.length}
            unread={unread.length}
            showUnread
            noun={["Meldung", "Meldungen"]}
            onMarkAll={() => setRead.mutate({ ids: unread.map((p) => p.schluessel), gelesen: true })}
            markAll={setRead}
          />
        )
      }
      list={
        <QueryState
          queries={[problems, read]}
          label="Meldungen werden geladen"
          render={() =>
            problems.data?.length === 0 ? (
              <p role="status" className="p-5 text-ink-muted">
                Keine Meldungen. Probleme bei Abruf und Neubau der Lesekopie erscheinen hier.
              </p>
            ) : (
              <>
                <ProblemGroup title="Ungelesen" problems={unread} selected={schluessel} isRead={false} />
                <ProblemGroup title="Erledigt" problems={done} selected={schluessel} isRead />
              </>
            )
          }
        />
      }
      paneOpen={schluessel !== undefined}
      backLink={
        <Link to="/meldungen" className="text-accent underline underline-offset-3">
          ← Zur Liste
        </Link>
      }
    >
      <Outlet />
    </MasterDetail>
  );
}

function ProblemGroup({
  title,
  problems,
  selected,
  isRead,
}: {
  title: string;
  problems: Problem[];
  selected: string | undefined;
  isRead: boolean;
}) {
  if (problems.length === 0) return null;
  const id = `gruppe-${isRead ? "erledigt" : "ungelesen"}`;
  return (
    <section aria-labelledby={id}>
      <h2
        id={id}
        className="sticky top-0 z-10 border-line-subtle border-b bg-surface px-5 pt-2.5 pb-1.5 font-semibold text-ink-subtle text-xs uppercase tracking-[0.07em]"
      >
        {title} ({problems.length})
      </h2>
      <ul>
        {problems.map((problem) => (
          <li key={problem.schluessel}>
            <Link
              to="/meldungen/$schluessel"
              params={{ schluessel: problem.schluessel }}
              activeProps={{ "aria-current": "true" }}
              className={cn(
                "mx-2 my-1 block rounded-md px-3.5 py-3 no-underline transition-colors hover:bg-surface-muted",
                problem.schluessel === selected &&
                  "bg-accent-soft shadow-[inset_3px_0_0_var(--color-accent)] hover:bg-accent-soft",
              )}
            >
              <span className="flex items-baseline gap-x-2">
                <span className={isRead ? "font-normal" : "font-bold"}>{problem.titel}</span>
                <ReadMarker isRead={isRead} />
              </span>
              <span className="mt-0.5 block text-ink-muted text-sm">{formatDateTime(problem.zeitpunkt)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function EmptyProblemPane() {
  return <EmptyPane>Eine Meldung aus der Liste öffnet sich hier.</EmptyPane>;
}

export function ProblemPane() {
  const { schluessel } = useParams({ strict: false }) as { schluessel: string };
  const problems = useProblems();
  const problem = problems.data?.find((p) => p.schluessel === schluessel);
  return (
    <QueryState
      queries={[problems]}
      label="Meldung wird geladen"
      render={() =>
        problem ? (
          <article className="px-5 pt-5 pb-16 lg:px-8 lg:pt-8">
            <p className="font-semibold text-ink-subtle text-xs uppercase tracking-[0.07em]">Meldung</p>
            <PaneHeading id={problem.schluessel}>{problem.titel}</PaneHeading>
            <p className="mt-1 text-ink-muted">{formatDateTime(problem.zeitpunkt)}</p>
            <ReadToggle scope="meldung" id={problem.schluessel} />
            <p className="mt-6 max-w-3xl whitespace-pre-wrap rounded-lg border border-line bg-surface p-5 shadow-card">
              {problem.text}
            </p>
            <p className="mt-3 font-mono text-ink-subtle text-xs">{problem.schluessel}</p>
          </article>
        ) : (
          <p role="status" className="px-5 pt-5 lg:px-8">
            Diese Meldung gibt es nicht mehr.
          </p>
        )
      }
    />
  );
}
