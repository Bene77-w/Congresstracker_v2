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
import {
  newFilterId,
  useCommittees,
  useMembers,
  usePtrFilings,
  useReadIds,
  useSaveFilter,
  useTradeContexts,
} from "../../lib/api.ts";
import { cn } from "../../lib/cn.ts";
import { chamberLabel, personName, plural } from "../../lib/format.ts";
import { TradeTable } from "./TradeTable.tsx";

/** Alle Trades seit 2025, lokal gefiltert und gruppiert; der Filterzustand steht in der URL. */
export function TradesPage() {
  const filings = usePtrFilings();
  const members = useMembers();
  const read = useReadIds("ptr");
  const contexts = useTradeContexts();
  const committees = useCommittees();
  const rows = useMemo(() => {
    if (!filings.data || !members.data || !read.data || !contexts.data) return [];
    const profiles = new Map(members.data.map((m) => [m.bioguide, m.profile]));
    return filings.data.flatMap((filing) =>
      filing.trades.map((trade): TradeRow => {
        const profile = trade.bioguide ? profiles.get(trade.bioguide) : undefined;
        const context = contexts.data.get(trade.tradeId);
        return {
          trade,
          person: profile ? memberName(profile) : personName(trade),
          party: profile ? (latestTerm(profile).party ?? "ohne Angabe") : NOT_ASSIGNED,
          unread: !read.data.has(trade.ptrId),
          committees: context?.ausschuesse ?? [],
          sector: context?.sektor ?? null,
          returns: context?.rendite ?? null,
        };
      }),
    );
  }, [filings.data, members.data, read.data, contexts.data]);
  // Ausschuss-Code → Name; ein Unterausschuss trägt den Namen seines Ausschusses voran.
  const committeeLabel = useMemo(() => {
    const byCode = new Map(committees.data?.map((c) => [c.code, c]));
    return (code: string) => {
      const committee = byCode.get(code);
      if (!committee) return code;
      const parent = committee.oberausschuss ? byCode.get(committee.oberausschuss) : undefined;
      return parent ? `${parent.name} – ${committee.name}` : committee.name;
    };
  }, [committees.data]);

  return (
    <Page title="Trades">
      <QueryState
        queries={[filings, members, read, contexts, committees]}
        label="Trades werden geladen"
        render={() => <TradeExplorer rows={rows} committeeLabel={committeeLabel} />}
      />
    </Page>
  );
}

const FACET_LABELS: Record<FacetKey, string> = {
  kammer: "Kammer",
  partei: "Partei",
  typ: "Typ",
  betrag: "Betragsklasse",
  sektor: "Sektor am Handelsdatum",
  ausschuss: "Ausschuss am Handelsdatum",
};

const GROUPING_LABELS: Record<Grouping, string> = {
  person: "Person",
  wertpapier: "Wertpapier",
  sektor: "Sektor",
  ausschuss: "Ausschuss",
  meldung: "PTR-Meldung",
};

const control = "rounded-md border border-control-line bg-surface px-2.5 py-1 text-sm";
const option =
  "inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-control-line bg-surface px-2.5 py-1 text-sm has-checked:border-accent has-checked:bg-accent-soft";

function TradeExplorer({
  rows,
  committeeLabel,
}: {
  rows: TradeRow[];
  committeeLabel: (code: string) => string;
}) {
  const filter = useSearch({ from: "/trades" });
  const navigate = useNavigate({ from: "/trades" });
  const visible = useMemo(() => filterTrades(rows, filter), [rows, filter]);
  const counts = useMemo(() => facetCounts(rows, filter), [rows, filter]);
  const valueLabel = (key: FacetKey, value: string) =>
    key === "kammer"
      ? chamberLabel[value as keyof typeof chamberLabel]
      : key === "ausschuss"
        ? committeeLabel(value)
        : value;
  // Ausschüsse nach Namen, damit ein Unterausschuss unter seinem Ausschuss steht.
  const facetValues = (key: FacetKey) =>
    key === "ausschuss"
      ? counts.facets[key].toSorted(([a], [b]) => committeeLabel(a).localeCompare(committeeLabel(b), "en"))
      : counts.facets[key];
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
          <Choices key={key} legend={FACET_LABELS[key]} long={key === "ausschuss"}>
            {facetValues(key).map(([value, n]) => (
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
        <TradeTable rows={visible} grouping={filter.gruppe} committeeLabel={committeeLabel} />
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

/** Eine Facette; eine lange Werteliste nimmt die ganze Breite und scrollt ab einer festen Höhe. */
function Choices({ legend, long, children }: { legend: string; long?: boolean; children: ReactNode }) {
  return (
    <fieldset className={cn("min-w-0", long && "basis-full")}>
      <legend className="mb-1.5 font-semibold text-ink-subtle text-sm">{legend}</legend>
      <div className={cn("flex flex-wrap gap-1.5", long && "max-h-48 overflow-y-auto")}>{children}</div>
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
