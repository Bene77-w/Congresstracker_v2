import { Link } from "@tanstack/react-router";
import { useId, useState } from "react";
import type { SavedFilter } from "../../../shared/trade-filter.ts";
import { EmptyState, Page, QueryState } from "../../components/Page.tsx";
import { Button } from "../../components/ui/button.tsx";
import { useDeleteFilter, useSavedFilters, useSaveFilter } from "../../lib/api.ts";

/** Gespeicherte Filter öffnen, umbenennen und löschen. */
export function SavedFiltersPage() {
  const filters = useSavedFilters();
  return (
    <Page title="Gespeicherte Filter">
      <QueryState
        queries={[filters]}
        label="Gespeicherte Filter werden geladen"
        render={() =>
          filters.data?.length ? (
            <ul className="grid max-w-3xl gap-3">
              {filters.data.map((filter) => (
                <FilterItem key={filter.id} filter={filter} />
              ))}
            </ul>
          ) : (
            <EmptyState title="Noch keine gespeicherten Filter">
              Filter der{" "}
              <Link to="/trades" className="text-accent underline underline-offset-3">
                Trade-Tabelle
              </Link>{" "}
              lassen sich unter einem Namen speichern und erscheinen dann hier und in der Navigation.
            </EmptyState>
          )
        }
      />
    </Page>
  );
}

function FilterItem({ filter }: { filter: SavedFilter }) {
  const save = useSaveFilter();
  const remove = useDeleteFilter();
  const [name, setName] = useState(filter.name);
  const inputId = useId();
  const error = save.error ?? remove.error;
  return (
    <li className="rounded-lg border border-line bg-surface px-5 py-4 shadow-card">
      <Link
        to="/trades"
        search={filter.filter}
        className="font-semibold text-accent text-lg underline underline-offset-3"
      >
        {filter.name}
      </Link>
      <form
        className="mt-2 flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate({ ...filter, name });
        }}
      >
        <div className="grid gap-1">
          <label htmlFor={inputId} className="font-semibold text-ink-subtle text-sm">
            Neuer Name für „{filter.name}“
          </label>
          <input
            id={inputId}
            required
            maxLength={100}
            className="rounded-md border border-control-line bg-surface px-2.5 py-1 text-sm"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <Button type="submit" disabled={save.isPending}>
          Umbenennen
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={remove.isPending}
          onClick={() => remove.mutate(filter.id)}
        >
          „{filter.name}“ löschen
        </Button>
      </form>
      {error && (
        <p role="alert" className="mt-2 text-danger text-sm">
          Nicht gespeichert: {error.message}
        </p>
      )}
    </li>
  );
}
