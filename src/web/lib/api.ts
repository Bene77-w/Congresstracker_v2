import { useQuery } from "@tanstack/react-query";
import type { ApiError, OperationsStatus, PtrFiling } from "../../shared/api.ts";

/** Fehler einer API-Anfrage mit der Meldung des Servers. */
export class ApiRequestError extends Error {}

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(path, { headers: { accept: "application/json" } });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as ApiError | null;
    throw new ApiRequestError(body?.fehler ?? `Anfrage fehlgeschlagen (HTTP ${response.status})`);
  }
  return (await response.json()) as T;
}

export const useOperationsStatus = () =>
  useQuery({
    queryKey: ["status"],
    queryFn: () => getJson<OperationsStatus>("/api/status"),
    refetchInterval: 60_000,
  });

/** Der ganze Bestand; Liste und Lesebereich teilen ihn, neu geladen wird höchstens minütlich. */
export const usePtrFilings = () =>
  useQuery({
    queryKey: ["ptr-meldungen"],
    queryFn: () => getJson<PtrFiling[]>("/api/ptr-meldungen"),
    staleTime: 60_000,
  });
