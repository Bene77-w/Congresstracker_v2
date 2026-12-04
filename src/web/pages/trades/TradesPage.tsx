import { useNavigate, useSearch } from "@tanstack/react-router";
import { type ReactNode, useId, useMemo, useState } from "react";
import { latestTerm, memberName } from "../../../shared/legislators.ts";
import {
  FACET_KEYS,
  type FacetKey,
  facetCounts,
  filterTrades,
  GROUPINGS,
  type Grouping,
  NOT_ASSIGNED,
  parseTradeFilter,
  selectedValues,
  type TradeFilter,
  type TradeRow,
} from "../../../shared/trade-filter.ts";
import { Page, QueryState } from "../../components/Page.tsx";
import { Button } from "../../components/ui/button.tsx";
import { newFilterId, useMembers, usePtrFilings, useReadIds, useSaveFilter } from "../../lib/api.ts";
import { chamberLabel, personName, plural } from "../../lib/format.ts";
import { TradeTable } from "./TradeTable.tsx";

/** Alle Trades seit 2025, lokal gefiltert und gruppiert; der Filterzustand steht in der URL. */
export function TradesPage() {
  const filings = usePtrFilings();
  const members = useMembers();
  const read = useReadIds("ptr");
  const rows = useMemo(() => {
    if (!filings.data || !members.data || !read.data) return [];
    const profiles = new Map(members.data.map((m) => [m.bioguide, m.profile]));
    return filings.data.flatMap((filing) =>
      filing.trades.map((trade): TradeRow => {
        const profile = trade.bioguide ? profiles.get(trade.bioguide) : undefined;
        return {
          trade,
          person: profile ? memberName(profile) : personName(trade),
          party: profile ? (latestTerm(profile).party ?? "ohne Angabe") : NOT_ASSIGNED,
          unread: !read.data.has(trade.ptrId),
        };
      }),
    );
  }, [filings.data, members.data, read.data]);

  return (
    <Page title="Trades">
      <QueryState
        queries={[filings, members, read]}
        label="Trades werden geladen"
        render={() => <TradeExplorer rows={rows} />}
      />
    </Page>
  );
}

const FACET_LABELS: Record<FacetKey, string> = {
  kammer: "Kammer",
  partei: "Partei",
  typ: "Typ",
  betrag: "Betragsklasse",
};
const valueLabel = (key: FacetKey, value: string) =>
  key === "kammer" ? chamberLabel[value as keyof typeof chamberLabel] : value;

const GROUPING_LABELS: Record<Grouping, string> = {
  person: "Person",
  wertpapier: "Wertpapier",
  meldung: "PTR-Meldung",
};

const control = "rounded-md border border-control-line bg-surface px-2.5 py-1 text-sm";
const option =
  "inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-control-line bg-surface px-2.5 py-1 text-sm has-checked:border-accent has-checked:bg-accent-soft";

function TradeExplorer({ rows }: { rows: TradeRow[] }) {
  const filter = useSearch({ from: "/trades" });
  const navigate = useNavigate({ from: "/trades" });
  const visible = useMemo(() => filterTrades(rows, filter), [rows, filter]);
  const counts = useMemo(() => facetCounts(rows, filter), [rows, filter]);
  // Jede Änderung ist ein eigener Eintrag in der Historie, damit Zurück den vorigen Zustand herstellt.
  const update = (change: Partial<TradeFilter>) =>
    navigate({ search: parseTradeFilter({ ...filter, ...change }) });
  const toggle = (key: FacetKey, value: string) => {
    const selected = selectedValues(filter, key);
    update({ [key]: selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value] });
  };

  return (
    <>
      <section
        aria-label="Filter"
        className="flex flex-wrap gap-x-8 gap-y-4 rounded-lg border border-line bg-surface p-4 shadow-card"
      >
        <Choices legend="Status">
          {(["neu", "alle"] as const).map((status) => (
            <label key={status} className={option}>
              <input
                type="radio"
                name="status"
                className="accent-accent"
                checked={(filter.status ?? "neu") === status}
                onChange={() => update({ status: status === "alle" ? "alle" : undefined })}
              />
              {status === "neu" ? "Neu" : "Alle"} <Count n={counts.status[status]} />
            </label>
          ))}
        </Choices>
        {FACET_KEYS.map((key) => (
          <Choices key={key} legend={FACET_LABELS[key]}>
            {counts.facets[key].map(([value, n]) => (
              <label key={value} className={option}>
                <input
                  type="checkbox"
                  className="accent-accent"
                  checked={selectedValues(filter, key).includes(value)}
                  onChange={() => toggle(key, value)}
                />
                {valueLabel(key, value)} <Count n={n} />
              </label>
            ))}
          </Choices>
        ))}
        <Period filter={filter} update={update} />
      </section>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-4">
          <Field label="Gruppierung">
            {(id) => (
              <select
                id={id}
                className={control}
                value={filter.gruppe ?? ""}
                onChange={(e) => update({ gruppe: (e.target.value || undefined) as Grouping | undefined })}
              >
                <option value="">keine (flach)</option>
                {GROUPINGS.map((g) => (
                  <option key={g} value={g}>
                    {GROUPING_LABELS[g]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <p role="status" className="pb-1 text-ink-muted">
            {plural(visible.length, "Trade", "Trades")}
          </p>
        </div>
        <SaveFilter filter={filter} />
      </div>

      {visible.length > 0 ? (
        <TradeTable rows={visible} grouping={filter.gruppe} />
      ) : (
        <p className="mt-4 rounded-lg border border-line bg-surface p-6 text-ink-muted shadow-card">
          Keine Trades zu diesem Filter.
          {filter.status !== "alle" && (
            <>
              {" "}
              <Button variant="ghost" size="sm" onClick={() => update({ status: "alle" })}>
                Auch gelesene anzeigen
              </Button>
            </>
          )}
        </p>
      )}
    </>
  );
}

function Count({ n }: { n: number }) {
  return (
    <span className="text-ink-subtle tabular-nums">
      {n}
      <span className="sr-only"> Trades</span>
    </span>
  );
}

function Choices({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 font-semibold text-ink-subtle text-sm">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </fieldset>
  );
}

function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="font-semibold text-ink-subtle text-sm">
        {label}
      </label>
      {children(id)}
    </div>
  );
}

function Period({ filter, update }: { filter: TradeFilter; update: (change: Partial<TradeFilter>) => void }) {
  return (
    <fieldset className="flex min-w-0 flex-wrap items-end gap-3">
      <legend className="mb-1.5 font-semibold text-ink-subtle text-sm">Zeitraum</legend>
      <Field label="nach">
        {(id) => (
          <select
            id={id}
            className={control}
            value={filter.datum ?? "melde"}
            onChange={(e) => update({ datum: e.target.value === "handel" ? "handel" : undefined })}
          >
            <option value="melde">Meldedatum</option>
            <option value="handel">Handelsdatum</option>
          </select>
        )}
      </Field>
      {(["von", "bis"] as const).map((bound) => (
        <Field key={bound} label={bound}>
          {(id) => (
            <input
              id={id}
              type="date"
              min="2025-01-01"
              className={control}
              value={filter[bound] ?? ""}
              onChange={(e) => update({ [bound]: e.target.value || undefined })}
            />
          )}
        </Field>
      ))}
    </fieldset>
  );
}

/** Speichert den aktuellen Filterzustand unter einem Namen. */
function SaveFilter({ filter }: { filter: TradeFilter }) {
  const save = useSaveFilter();
  const [name, setName] = useState("");
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate({ id: newFilterId(), name, filter }, { onSuccess: () => setName("") });
      }}
    >
      <Field label="Name des Filters">
        {(id) => (
          <input
            id={id}
            required
            maxLength={100}
            className={control}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        )}
      </Field>
      <Button type="submit" disabled={save.isPending}>
        Filter speichern
      </Button>
      <span role="status" className="basis-full text-sm">
        {save.isSuccess && (
          <span className="text-ink-subtle">Gespeichert als „{save.variables.name.trim()}“.</span>
        )}
        {save.isError && <span className="text-danger">Nicht gespeichert: {save.error.message}</span>}
      </span>
    </form>
  );
}
