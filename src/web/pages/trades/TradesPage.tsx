import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  FACET_KEYS,
  type FacetKey,
  GROUPINGS,
  type Grouping,
  parseTradeFilter,
  selectedValues,
  type TradeFilter,
  type TradeListPage,
  type TradeListQuery,
} from "../../../shared/trade-filter.ts";
import { amountKeyLabel, TRADE_TYPE_LABELS, type TradeType } from "../../../shared/trade-values.ts";
import { Page, QueryState } from "../../components/Page.tsx";
import { Button } from "../../components/ui/button.tsx";
import { newFilterId, useCommittees, useSaveFilter, useTradeList } from "../../lib/api.ts";
import { cn } from "../../lib/cn.ts";
import { chamberLabel, plural } from "../../lib/format.ts";
import { TradeTable } from "./TradeTable.tsx";

/**
 * Alle Trades seit 2025: Der Server filtert, zählt und gruppiert und liefert eine Seite; Filter und
 * Seite stehen in der URL.
 */
export function TradesPage() {
  const query = useSearch({ from: "/trades" });
  const list = useTradeList(query);
  const committees = useCommittees();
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
        queries={[list, committees]}
        label="Trades werden geladen"
        render={() =>
          list.data && (
            <TradeExplorer
              page={list.data}
              updating={list.isPlaceholderData}
              committeeLabel={committeeLabel}
            />
          )
        }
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
  page,
  updating,
  committeeLabel,
}: {
  page: TradeListPage;
  /** Die angezeigte Seite gehört noch zum vorigen Filter oder zur vorigen Seite. */
  updating: boolean;
  committeeLabel: (code: string) => string;
}) {
  const { seite: _, ...filter } = useSearch({ from: "/trades" });
  const navigate = useNavigate({ from: "/trades" });
  const counts = page.zaehler;
  // Nach dem Blättern liegt der Fokus auf der Tabelle, sobald die angesteuerte Seite da ist.
  const table = useRef<HTMLTableElement>(null);
  const focusOnPage = useRef<number | null>(null);
  useEffect(() => {
    if (updating || focusOnPage.current !== page.seite) return;
    focusOnPage.current = null;
    table.current?.focus();
  }, [page.seite, updating]);
  const valueLabel = (key: FacetKey, value: string) => {
    if (key === "kammer") return chamberLabel[value as keyof typeof chamberLabel];
    if (key === "ausschuss") return committeeLabel(value);
    if (key === "typ") return TRADE_TYPE_LABELS[value as TradeType] ?? value;
    if (key === "betrag") return amountKeyLabel(value);
    return value;
  };
  // Ausschüsse nach Namen, damit ein Unterausschuss unter seinem Ausschuss steht.
  const facetValues = (key: FacetKey) =>
    key === "ausschuss"
      ? counts.facets[key].toSorted(([a], [b]) => committeeLabel(a).localeCompare(committeeLabel(b), "en"))
      : counts.facets[key];
  // Jede Änderung ist ein eigener Eintrag in der Historie, damit Zurück den vorigen Zustand herstellt.
  // Ein neuer Filter beginnt auf der ersten Seite.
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
            {plural(page.trades, "Trade", "Trades")}
          </p>
        </div>
        <SaveFilter filter={filter} />
      </div>

      {page.trades > 0 ? (
        <>
          <TradeTable
            ref={table}
            sections={page.gruppen}
            grouping={page.gruppe}
            busy={updating}
            committeeLabel={committeeLabel}
          />
          <Pager
            seite={page.seite}
            seiten={page.seiten}
            onNavigate={(seite) => {
              focusOnPage.current = seite;
            }}
          />
        </>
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

/** Blättern in der Trade-Tabelle; die Seite steht in der URL, die erste fehlt dort. */
function Pager({
  seite,
  seiten,
  onNavigate,
}: {
  seite: number;
  seiten: number;
  /** Blättern in diesem Tab (nicht in einem neuen) auf Seite `seite`. */
  onNavigate: (seite: number) => void;
}) {
  if (seiten < 2) return null;
  const to = (n: number, label: string, rel?: string) => (
    <Link
      from="/trades"
      to="/trades"
      search={(prev: TradeListQuery) => ({ ...prev, seite: n > 1 ? n : undefined })}
      rel={rel}
      onClick={(e) => {
        if (e.button === 0 && !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)) onNavigate(n);
      }}
      className="inline-flex min-h-6 items-center rounded-md border border-control-line bg-surface px-2.5 py-1 text-accent text-sm underline-offset-3 hover:underline"
    >
      {label}
    </Link>
  );
  return (
    <nav aria-label="Seiten der Trade-Tabelle" className="mt-4 flex flex-wrap items-center gap-2">
      {seite > 1 && (
        <>
          {to(1, "Erste Seite")}
          {to(seite - 1, "Vorherige Seite", "prev")}
        </>
      )}
      <span className="px-2 text-ink-muted text-sm">
        Seite {seite} von {seiten}
      </span>
      {seite < seiten && (
        <>
          {to(seite + 1, "Nächste Seite", "next")}
          {to(seiten, "Letzte Seite")}
        </>
      )}
    </nav>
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
