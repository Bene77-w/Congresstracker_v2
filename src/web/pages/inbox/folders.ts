/** Ordner des Posteingangs: „Neu“ und „Alle Meldungen“. */
export const FOLDERS = { neu: "Neu", alle: "Alle Meldungen" } as const;
export type Folder = keyof typeof FOLDERS;
export const isFolder = (value: string): value is Folder => value in FOLDERS;
