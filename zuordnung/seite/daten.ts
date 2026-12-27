import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  Aenderung,
  ApiFehler,
  EingabeAntwort,
  Endergebnis,
  Modell,
  Musterfall,
  Quellen,
  Stand,
  Vergleich,
} from "../api.ts";
import { setzeFall } from "../api.ts";

export class AnfrageFehler extends Error {
  stellen: string[];
  constructor({ fehler, stellen = [] }: ApiFehler) {
    super(fehler);
    this.stellen = stellen;
  }
}

async function frage<T>(pfad: string, method = "GET", body?: string): Promise<T> {
  const antwort = await fetch(pfad, {
    method,
    ...(body !== undefined && { body, headers: { "content-type": "application/json" } }),
  }).catch(() => {
    throw new AnfrageFehler({ fehler: "Das Programm antwortet nicht. Läuft „pnpm zuordnung“ noch?" });
  });
  if (!antwort.ok)
    throw new AnfrageFehler(
      await antwort.json().catch(() => ({ fehler: `Anfrage fehlgeschlagen (HTTP ${antwort.status})` })),
    );
  return (antwort.headers.get("content-type")?.includes("json") ? await antwort.json() : undefined) as T;
}

export const useKongresse = () =>
  useQuery({ queryKey: ["kongresse"], queryFn: () => frage<number[]>("/api/kongresse") });

/** Stand eines Kongresses; während ein Modell läuft, alle zwei Sekunden neu. */
export const useStand = (kongress: number | undefined) =>
  useQuery({
    queryKey: ["kongress", kongress, "stand"],
    queryFn: () => frage<Stand>(`/api/kongresse/${kongress}`),
    enabled: kongress !== undefined,
    refetchInterval: ({ state }) => (state.data?.modelle.some((m) => m.laeuft) ? 2000 : false),
  });

export const useQuellen = (kongress: number, code: string | undefined) =>
  useQuery({
    queryKey: ["kongress", kongress, "quellen", code],
    queryFn: () => frage<Quellen>(`/api/kongresse/${kongress}/ausschuesse/${code}`),
    enabled: code !== undefined,
  });

/** `fortschritt` lädt neu, sobald ein Modell weitere Ausschüsse fertig hat. */
export const useVergleich = (kongress: number, fortschritt: string) =>
  useQuery({
    queryKey: ["kongress", kongress, "vergleich", fortschritt],
    queryFn: () => frage<Vergleich>(`/api/kongresse/${kongress}/vergleich`),
    placeholderData: (vorher) => vorher,
  });

export const useZuordnungen = (kongress: number) =>
  useQuery({
    queryKey: ["kongress", kongress, "zuordnungen"],
    queryFn: () => frage<Endergebnis[]>(`/api/kongresse/${kongress}/zuordnungen`),
  });

function useAenderung<T, R = void>(sende: (wert: T) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: sende,
    // Nacheinander, damit bei schnellen Klicks der letzte Stand gewinnt.
    scope: { id: "schreiben" },
    onSettled: () => queryClient.invalidateQueries(),
  });
}

/** Nimmt den Dateiinhalt unverändert entgegen, geprüft wird auf dem Server. */
export const useEingabe = () =>
  useAenderung((inhalt: string) => frage<EingabeAntwort>("/api/eingabe", "POST", inhalt));

/** Setzt oder entfernt einen Musterfall. Die Anzeige folgt sofort, auch bei schnellen Klicks. */
export function useMusterfall(kongress: number) {
  const queryClient = useQueryClient();
  const mutationKey = ["musterfall"];
  const queryKey = ["kongress", kongress, "stand"];
  return useMutation({
    mutationKey,
    scope: { id: "schreiben" },
    mutationFn: ({ code, loesung }: { code: string; loesung: Omit<Musterfall, "code"> | null }) =>
      loesung
        ? frage<void>(`/api/kongresse/${kongress}/muster/${code}`, "PUT", JSON.stringify(loesung))
        : frage<void>(`/api/kongresse/${kongress}/muster/${code}`, "DELETE"),
    onMutate: async ({ code, loesung }) => {
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<Stand>(
        queryKey,
        (stand) =>
          stand && {
            ...stand,
            muster: loesung
              ? setzeFall(stand.muster, { code, ...loesung })
              : stand.muster.filter((f) => f.code !== code),
          },
      );
    },
    // Erst nach der letzten offenen Änderung neu laden, sonst zeigt die Seite kurz einen alten Stand.
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey }) === 1) return queryClient.invalidateQueries();
    },
  });
}

export const useModelle = (kongress: number) =>
  useAenderung((modelle: Modell[]) =>
    frage<void>(`/api/kongresse/${kongress}/modelle`, "PUT", JSON.stringify(modelle)),
  );
export const useLaufStart = (kongress: number) =>
  useAenderung((lauf: { modelle: string[]; umfang: "muster" | "alle" }) =>
    frage<void>(`/api/kongresse/${kongress}/laeufe`, "POST", JSON.stringify(lauf)),
  );
export const useLaufStopp = (kongress: number) =>
  useAenderung((modelle: string[]) =>
    frage<void>(`/api/kongresse/${kongress}/laeufe/anhalten`, "POST", JSON.stringify({ modelle })),
  );
export const useAuswahl = (kongress: number) =>
  useAenderung((modell: string) =>
    frage<void>(`/api/kongresse/${kongress}/auswahl`, "PUT", JSON.stringify({ modell })),
  );
export const useZuordnungAendern = (kongress: number) =>
  useAenderung(({ code, ...aenderung }: Aenderung & { code: string }) =>
    frage<void>(`/api/kongresse/${kongress}/zuordnungen/${code}`, "PUT", JSON.stringify(aenderung)),
  );
export const useFreigabe = (kongress: number) =>
  useAenderung(() => frage<void>(`/api/kongresse/${kongress}/freigabe`, "POST"));
export const useSchluessel = () =>
  useAenderung((schluessel: string) =>
    frage<void>("/api/openrouter-schluessel", "PUT", JSON.stringify({ schluessel })),
  );
