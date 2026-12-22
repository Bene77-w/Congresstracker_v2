import {
  keepPreviousData,
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type {
  ApiError,
  CommitteeDetail,
  CommitteeSummary,
  InboxFolder,
  InboxPage,
  MarkInboxReadRequest,
  MemberDetail,
  MemberSummary,
  OperationsStatus,
  Problem,
  PtrFiling,
  ReadScope,
  SecurityDetail,
  SetReadRequest,
  TradeDetail,
} from "../../shared/api.ts";
import type { PageQuery } from "../../shared/paging.ts";
import type { Part } from "../../shared/sources.ts";
import {
  type CountedTradeListPage,
  type SavedFilter,
  type TradeListPage,
  type TradeListQuery,
  tradeListSearch,
} from "../../shared/trade-filter.ts";

/** Fehler einer API-Anfrage mit der Meldung und dem HTTP-Status des Servers. */
export class ApiRequestError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** Wiederholt fehlgeschlagene Abfragen, aber nicht bei Antworten 4xx: Die ändern sich nicht. */
export const retryQuery = (failures: number, error: Error) =>
  !(error instanceof ApiRequestError && error.status < 500) && failures < 3;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: { accept: "application/json", "content-type": "application/json" },
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as ApiError | null;
    throw new ApiRequestError(
      body?.fehler ?? `Anfrage fehlgeschlagen (HTTP ${response.status})`,
      response.status,
    );
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}

export const useOperationsStatus = () =>
  useQuery({
    queryKey: ["status"],
    queryFn: () => request<OperationsStatus>("/api/status"),
    refetchInterval: 60_000,
  });

/** Anzeigename der Quelle eines Teils laut angezeigter Lesekopie, solange unbekannt „die Quelle“. */
export const useSourceLabel = (part: Part) =>
  useOperationsStatus().data?.sources?.[part].label ?? "die Quelle";

const inboxKey = ["posteingang"];

/**
 * Eine Seite eines Ordners im Posteingang. Beim Blättern bleibt die bisherige Seite stehen, bis die
 * neue da ist, beim Wechsel des Ordners nicht.
 */
export const useInbox = (ordner: InboxFolder, { seite = 1 }: PageQuery) =>
  useQuery({
    queryKey: [...inboxKey, ordner, seite],
    queryFn: () => request<InboxPage>(`/api/ptr-meldungen?ordner=${ordner}&seite=${seite}`),
    placeholderData: (previous, query) => (query?.queryKey[1] === ordner ? previous : undefined),
    staleTime: 60_000,
  });

/** Eine PTR-Meldung mit allen Trades für den Lesebereich. */
export const useFiling = (ptrId: string) =>
  useQuery({
    queryKey: ["ptr-meldungen", ptrId],
    queryFn: () => request<PtrFiling>(`/api/ptr-meldungen/${encodeURIComponent(ptrId)}`),
    staleTime: 60_000,
  });

const tradeListKey = ["trade-liste"];

/**
 * Eine Seite der Trade-Liste; der Server filtert und gruppiert. Beim Wechsel des Filters bleibt die
 * bisherige Seite stehen, bis die neue da ist.
 */
const tradeListOptions = <T>(query: TradeListQuery, counted: boolean) => ({
  queryKey: [...tradeListKey, query, counted],
  queryFn: () => {
    const search = new URLSearchParams(tradeListSearch(query));
    if (counted) search.set("zaehler", "true");
    return request<T>(`/api/trades?${search}`);
  },
  placeholderData: keepPreviousData,
  staleTime: 60_000,
});

/** Seite einer fest gefilterten Trade-Liste (Profil, Ausschuss), ohne Zähler. */
export const useTradeList = (query: TradeListQuery) =>
  useQuery(tradeListOptions<TradeListPage>(query, false));

/** Seite der Trade-Tabelle mit den Zählern der Facetten. */
export const useCountedTradeList = (query: TradeListQuery) =>
  useQuery(tradeListOptions<CountedTradeListPage>(query, true));

/** Alle Mitglieder ab dem 119. Kongress. */
export const useMembers = () =>
  useQuery({
    queryKey: ["abgeordnete"],
    queryFn: () => request<MemberSummary[]>("/api/abgeordnete"),
    staleTime: 60_000,
  });

/** Ein Profil mit Kennzahlen seiner Trades; die Trades selbst liefert {@link useTradeList}. */
export const useMember = (bioguide: string) =>
  useQuery({
    queryKey: ["abgeordnete", bioguide],
    queryFn: () => request<MemberDetail>(`/api/abgeordnete/${encodeURIComponent(bioguide)}`),
    staleTime: 60_000,
  });

/** Alle Ausschüsse mit der Zahl ihrer heutigen Mitglieder. */
export const useCommittees = () =>
  useQuery({
    queryKey: ["ausschuesse"],
    queryFn: () => request<CommitteeSummary[]>("/api/ausschuesse"),
    staleTime: 60_000,
  });

/** Ein Ausschuss mit Unterausschüssen und Mitgliedern; die Trades liefert {@link useTradeList}. */
export const useCommittee = (code: string) =>
  useQuery({
    queryKey: ["ausschuesse", code],
    queryFn: () => request<CommitteeDetail>(`/api/ausschuesse/${encodeURIComponent(code)}`),
    staleTime: 60_000,
  });

/** Trade-Seite: Trade, übrige Trades der PTR-Meldung, Kurse und Rendite. */
export const useTrade = (tradeId: string) =>
  useQuery({
    queryKey: ["trades", tradeId],
    queryFn: () => request<TradeDetail>(`/api/trades/${encodeURIComponent(tradeId)}`),
    staleTime: 60_000,
  });

/** Wertpapier-Seite: Klassifikationsverlauf, Kurse seit 2025 und alle Trades. */
export const useSecurity = (symbol: string) =>
  useQuery({
    queryKey: ["wertpapiere", symbol],
    queryFn: () => request<SecurityDetail>(`/api/wertpapiere/${encodeURIComponent(symbol)}`),
    staleTime: 60_000,
  });

/** Alle Meldungen, neueste zuerst; minütlich aktualisiert wie der Betriebsstatus. */
export const useProblems = () =>
  useQuery({
    queryKey: ["meldungen"],
    queryFn: () => request<Problem[]>("/api/meldungen"),
    refetchInterval: 60_000,
  });

const readKey = (scope: ReadScope) => ["gelesen", scope];

/** IDs eines Bereichs, die der Nutzer als gelesen markiert hat. */
export const useReadIds = (scope: ReadScope) =>
  useQuery({
    queryKey: readKey(scope),
    queryFn: () => request<string[]>(`/api/gelesen/${scope}`),
    select: (ids) => new Set(ids),
  });

/** Lädt nach einer Änderung neu, was vom Gelesen-Status des Bereichs abhängt. */
function invalidateRead(queryClient: QueryClient, scope: ReadScope) {
  queryClient.invalidateQueries({ queryKey: readKey(scope) });
  // Der Posteingang und „Neu“ in der Trade-Tabelle hängen am Gelesen-Status der PTR-Meldungen.
  if (scope === "ptr") {
    queryClient.invalidateQueries({ queryKey: inboxKey });
    queryClient.invalidateQueries({ queryKey: tradeListKey });
  }
}

/** Nacheinander, damit ein schnelles Zurücksetzen nicht vor dem Setzen beim Server ankommt. */
const readMutationScope = (scope: ReadScope) => ({ id: `gelesen:${scope}` });

/** Markiert alle PTR-Meldungen als gelesen, auch die auf anderen Seiten. */
export function useMarkInboxRead() {
  const queryClient = useQueryClient();
  return useMutation({
    scope: readMutationScope("ptr"),
    mutationFn: (change: MarkInboxReadRequest) =>
      request<void>("/api/ptr-meldungen/gelesen", { method: "POST", body: JSON.stringify(change) }),
    onSettled: () => invalidateRead(queryClient, "ptr"),
  });
}

/** Setzt „gelesen“ sofort in der Anzeige und nimmt es zurück, wenn der Server es ablehnt. */
export function useSetRead(scope: ReadScope) {
  const queryClient = useQueryClient();
  const key = readKey(scope);
  return useMutation({
    scope: readMutationScope(scope),
    mutationFn: (change: SetReadRequest) =>
      request<void>(`/api/gelesen/${scope}`, { method: "POST", body: JSON.stringify(change) }),
    onMutate: async ({ ids, gelesen }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<string[]>(key);
      queryClient.setQueryData<string[]>(key, (old = []) =>
        gelesen ? [...new Set([...old, ...ids])] : old.filter((id) => !ids.includes(id)),
      );
      return { previous };
    },
    onError: (_error, _change, context) => queryClient.setQueryData(key, context?.previous),
    onSettled: () => invalidateRead(queryClient, scope),
  });
}

const filterKey = ["filter"];

/** Gespeicherte Filter der Trade-Tabelle, nach Namen geordnet. */
export const useSavedFilters = () =>
  useQuery({ queryKey: filterKey, queryFn: () => request<SavedFilter[]>("/api/filter") });

/** Neue ID für einen gespeicherten Filter (16 Hex-Zeichen, auch ohne sicheren Kontext verfügbar). */
export const newFilterId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");

/** Legt einen Filter an oder benennt ihn um (`PUT` mit dem ganzen Filter). */
export function useSaveFilter() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: SavedFilter) =>
      request<void>(`/api/filter/${id}`, { method: "PUT", body: JSON.stringify(body) }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: filterKey }),
  });
}

export function useDeleteFilter() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => request<void>(`/api/filter/${id}`, { method: "DELETE" }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: filterKey }),
  });
}
