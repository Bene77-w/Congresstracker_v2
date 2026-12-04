import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  ApiError,
  CommitteeDetail,
  CommitteeSummary,
  MemberDetail,
  MemberSummary,
  OperationsStatus,
  Problem,
  PtrFiling,
  ReadScope,
  SecurityDetail,
  SetReadRequest,
  TradeContext,
  TradeDetail,
} from "../../shared/api.ts";
import type { SavedFilter } from "../../shared/trade-filter.ts";

/** Fehler einer API-Anfrage mit der Meldung des Servers. */
export class ApiRequestError extends Error {}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: { accept: "application/json", "content-type": "application/json" },
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as ApiError | null;
    throw new ApiRequestError(body?.fehler ?? `Anfrage fehlgeschlagen (HTTP ${response.status})`);
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}

export const useOperationsStatus = () =>
  useQuery({
    queryKey: ["status"],
    queryFn: () => request<OperationsStatus>("/api/status"),
    refetchInterval: 60_000,
  });

/** Der ganze Bestand; Liste und Lesebereich teilen ihn, neu geladen wird höchstens minütlich. */
export const usePtrFilings = () =>
  useQuery({
    queryKey: ["ptr-meldungen"],
    queryFn: () => request<PtrFiling[]>("/api/ptr-meldungen"),
    staleTime: 60_000,
  });

/** Kontext je Trade (Ausschüsse und Sektor am Handelsdatum, Rendite) für die Trade-Tabelle. */
export const useTradeContexts = () =>
  useQuery({
    queryKey: ["trade-kontext"],
    queryFn: () => request<TradeContext[]>("/api/trade-kontext"),
    select: (contexts) => new Map(contexts.map((c) => [c.tradeId, c])),
    staleTime: 60_000,
  });

/** Alle Mitglieder ab dem 119. Kongress. */
export const useMembers = () =>
  useQuery({
    queryKey: ["abgeordnete"],
    queryFn: () => request<MemberSummary[]>("/api/abgeordnete"),
    staleTime: 60_000,
  });

/** Ein Profil mit seinen Trades. */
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

/** Ein Ausschuss mit Mitgliedern und Trades. */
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

/** Setzt „gelesen“ sofort in der Anzeige und nimmt es zurück, wenn der Server es ablehnt. */
export function useSetRead(scope: ReadScope) {
  const queryClient = useQueryClient();
  const key = readKey(scope);
  return useMutation({
    // Nacheinander, damit ein schnelles Zurücksetzen nicht vor dem Setzen beim Server ankommt.
    scope: { id: `gelesen:${scope}` },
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
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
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
