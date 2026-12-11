import { useNavigate, useSearch } from "@tanstack/react-router";
import { type ReactNode, useId, useMemo, useState } from "react";
import { memberName } from "../../../shared/legislators.ts";
import {
  type CountedTradeListPage,
  FACET_KEYS,
  type FacetKey,
  GROUPINGS,
  type Grouping,
  parseTradeFilter,
  selectedValues,
  type TradeFilter,
} from "../../../shared/trade-filter.ts";
import { amountKeyLabel, TRADE_TYPE_LABELS, type TradeType } from "../../../shared/trade-values.ts";
import { Page, QueryState } from "../../components/Page.tsx";
import { Button } from "../../components/ui/button.tsx";
import { newFilterId, useCommittees, useCountedTradeList, useMembers, useSaveFilter } from "../../lib/api.ts";
import { cn } from "../../lib/cn.ts";
import { chamberLabel, plural } from "../../lib/format.ts";
import { TradeList } from "./TradeList.tsx";

/**
 * Alle Trades seit 2025: Der Server filtert, zählt und gruppiert und liefert eine Seite; Filter und
 * Seite stehen in der URL.
 */
export function TradesPage() {
  const query = useSearch({ from: "/trades" });
  const list = useCountedTradeList(query);
  const committees = useCommittees();
  const members = useMembers();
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
  // BioGuide-ID → Name aus dem Profil; geordnet nach Nach- und Vorname, ohne Profil zuletzt.
  const person = useMemo(() => {
    const byId = new Map(members.data?.map((m) => [m.bioguide, m.profile]));
    return {
      label: (id: string) => {
        const profile = byId.get(id);
        return profile ? memberName(profile) : id;
      },
      compare: (a: string, b: string) => {
        const [x, y] = [byId.get(a)?.name, byId.get(b)?.name];
        if (!x || !y) return Number(!x) - Number(!y) || a.localeCompare(b, "en");
        return x.last.localeCompare(y.last, "en") || x.first.localeCompare(y.first, "en");
      },
    };
  }, [members.data]);

  return (
    <Page title="Trades">
      <QueryState
        // Ohne Mitgliederliste stehen in der Facette „Person“ die BioGuide-IDs.
        queries={[list, committees]}
        label="Trades werden geladen"
        render={() =>
          list.data && (
            <TradeExplorer
              page={list.data}
              updating={list.isPlaceholderData}
              committeeLabel={committeeLabel}
              person={person}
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
  person: "Person",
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
  person,
}: {
  page: CountedTradeListPage;
  /** Die angezeigte Seite gehört noch zum vorigen Filter oder zur vorigen Seite. */
  updating: boolean;
  committeeLabel: (code: string) => string;
  person: { label: (id: string) => string; compare: (a: string, b: string) => number };
}) {
  const { seite: _, ...filter } = useSearch({ from: "/trades" });
  const navigate = useNavigate({ from: "/trades" });
  const counts = page.zaehler;
  const valueLabel = (key: FacetKey, value: string) => {
    if (key === "kammer") return chamberLabel[value as keyof typeof chamberLabel];
    if (key === "ausschuss") return committeeLabel(value);
    if (key === "person") return person.label(value);
    if (key === "typ") return TRADE_TYPE_LABELS[value as TradeType] ?? value;
    if (key === "betrag") return amountKeyLabel(value);
    return value;
  };
  // Ausschüsse nach Namen, damit ein Unterausschuss unter seinem Ausschuss steht; Personen nach Nachnamen.
  const order: Partial<Record<FacetKey, (a: string, b: string) => number>> = {
    ausschuss: (a, b) => committeeLabel(a).localeCompare(committeeLabel(b), "en"),
    person: person.compare,
  };
  const facetValues = (key: FacetKey) => {
    const compare = order[key];
    return compare ? counts.facets[key].toSorted(([a], [b]) => compare(a, b)) : counts.facets[key];
  };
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
          <Choices key={key} legend={FACET_LABELS[key]} long={key === "ausschuss" || key === "person"}>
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

      <TradeList
        page={page}
        updating={updating}
        committeeLabel={committeeLabel}
        empty={
          <p>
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
        }
      />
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
