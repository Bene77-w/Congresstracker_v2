/**
 * Aufbau der Datenwurzel (Spec #20, Betrieb). Reine Pfadberechnung ohne Node-Module,
 * damit Server, Jobs und Tests dieselbe Ablage verwenden.
 */
export function dataLayout(root: string) {
  const repo = `${root}/daten-repo`;
  return {
    /** Klon des privaten Daten-Repos. */
    dataRepo: repo,
    /** Rohdaten einer Quelle (Glossar), Format und Aufbau bestimmt ihr Adapter. */
    raw: (source: string) => `${repo}/rohdaten/${source}`,
    /** Standard-Sicherungsziel der Nutzerdaten (Einstellung `CT_USER_DATA_BACKUP`). */
    userDataBackup: `${repo}/nutzerdaten/nutzerdaten.sqlite`,
    /** Profil-JSON je BioGuide-ID und Liste der verarbeiteten Quellstände. */
    profiles: `${repo}/profile`,
    /** Lokale Git-Kopie von congress-legislators, die Rohdaten dieser Quelle. */
    legislators: `${root}/congress-legislators`,
    /** Lesekopien und Verweis auf die aktive. */
    readCopy: `${root}/lesekopie`,
    /** Job-Status als JSON-Zeilen. */
    jobStatus: `${root}/job-status/laeufe.jsonl`,
    /** Nutzerdaten (gelesen, gespeicherte Filter); lassen sich nicht neu bauen. */
    userData: `${root}/nutzerdaten/nutzerdaten.sqlite`,
  };
}
