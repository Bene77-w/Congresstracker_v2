import type { ReadScope } from "../../shared/api.ts";
import { useReadIds, useSetRead } from "../lib/api.ts";
import { cn } from "../lib/cn.ts";
import { Button } from "./ui/button.tsx";

/** Setzt oder entfernt „gelesen“ für den geöffneten Eintrag. */
export function ReadToggle({ scope, id }: { scope: ReadScope; id: string }) {
  const read = useReadIds(scope);
  const setRead = useSetRead(scope);
  if (!read.data) return null;
  const isRead = read.data.has(id);
  return (
    <p className="mt-4 flex flex-wrap items-center gap-3">
      <Button size="sm" onClick={() => setRead.mutate({ ids: [id], gelesen: !isRead })}>
        {isRead ? "Als ungelesen markieren" : "Als gelesen markieren"}
      </Button>
      <span role="status" className="text-ink-subtle text-sm">
        {isRead ? "Gelesen" : "Ungelesen"}
      </span>
      {setRead.isError && (
        <span role="alert" className="text-danger text-sm">
          Nicht gespeichert: {setRead.error.message}
        </span>
      )}
    </p>
  );
}

/** Anzahl der Einträge einer Liste und „Alle als gelesen markieren“. */
export function ListSummary({
  count,
  unread,
  showUnread,
  noun,
  onMarkAll,
  markAll,
}: {
  count: number;
  /** Anzahl der ungelesenen. */
  unread: number;
  /** Die ungelesenen eigens nennen (wenn die Liste auch gelesene zeigt). */
  showUnread: boolean;
  noun: [one: string, many: string];
  onMarkAll: () => void;
  /** Zustand der Anfrage von `onMarkAll`. */
  markAll: { isPending: boolean; error: Error | null };
}) {
  return (
    <>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
        <p className="text-ink-subtle text-sm">
          {count} {count === 1 ? noun[0] : noun[1]}
          {showUnread && `, davon ${unread} ungelesen`}
        </p>
        <Button size="sm" disabled={unread === 0 || markAll.isPending} onClick={onMarkAll}>
          Alle als gelesen markieren
        </Button>
      </div>
      {markAll.error && (
        <p role="alert" className="mt-2 text-danger text-sm">
          Gelesen-Status nicht gespeichert: {markAll.error.message}
        </p>
      )}
    </>
  );
}

/**
 * Punkt und Text für den Gelesen-Status in einer Liste. Steht im DOM hinter dem Namen (Screenreader
 * lesen „Name ungelesen“), der Punkt erscheint per `order` davor; das Elternelement ist ein Flex-Container.
 */
export function ReadMarker({ isRead }: { isRead: boolean }) {
  return (
    <>
      <span
        aria-hidden="true"
        className={cn("-order-1 size-2 shrink-0 self-center rounded-full", !isRead && "bg-accent")}
      />
      <span className="sr-only">{isRead ? "gelesen" : "ungelesen"}</span>
    </>
  );
}
