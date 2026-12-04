import type { CorrectionRef } from "../../shared/committees.ts";

const link = "text-accent underline underline-offset-3";

/** Markiert einen Wert aus einer Korrektur von Hand, mit Notiz und Beleg. */
export function CorrectionNote({ korrektur }: { korrektur: CorrectionRef }) {
  const { beleg, notiz } = korrektur;
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-1.5 text-sm">
      <span className="rounded-sm bg-warn-soft px-1.5 font-semibold text-warn">Korrektur</span>
      {notiz && <span className="text-ink-muted">{notiz}</span>}
      {/^https?:\/\//.test(beleg) ? (
        <a href={beleg} target="_blank" rel="noopener noreferrer" className={link}>
          Beleg<span aria-hidden="true"> ↗</span>
          <span className="sr-only"> (öffnet in neuem Tab)</span>
        </a>
      ) : (
        <span className="text-ink-muted">Beleg: {beleg}</span>
      )}
    </span>
  );
}
