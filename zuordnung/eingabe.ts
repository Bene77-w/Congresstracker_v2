// Format der Eingabedateien für die Zuordnung: eine JSON-Datei je Hauptausschuss, benannt nach seinem
// Code (`HSBA.json`). Erklärung in `EINGABE.md`, ausgefülltes Muster in `eingabe.beispiel.json`.
// Unbekannte Felder werden verworfen, damit ein Modell nur sieht, was hier steht.
import { z } from "zod";

const text = z.string().trim().min(1);
const code = z
  .string()
  .regex(/^\d+:[A-Z]{4}\d{0,2}$/, "Code im Format <Kongress>:<thomas_id>, etwa 120:HSBA20");

const beleg = { inhalt: text, zitat: text, url: z.url(), unternehmen: z.array(text).default([]) };

const vorgang = z.object({
  titel: text,
  schritte: z.array(z.object({ datum: text, schritt: text, inhalt: text, url: z.url() })).min(1),
  stand: text,
  wirkungsweg: text,
  betroffene: text,
  unternehmen: z.array(text).default([]),
  ergaenzungen: z.array(z.object(beleg)).default([]),
});

const ausschuss = z.object({
  code,
  name: text,
  zustaendigkeit: z.object({
    text: text.nullable(),
    herkunft: text,
    url: z.url().nullable(),
    abgleich: text.nullish(),
  }),
  kurzfassung: text.optional(),
  behoerden: z.array(text).default([]),
  vorgaenge: z.array(vorgang),
  weitere_belege: z.array(z.object({ titel: text, ...beleg })).default([]),
  offen: z.string().default(""),
});

export const eingabe = z
  .object({
    stand: z.iso.date(),
    /** Mit Unterausschüssen voll ausgefüllt (nur Kontext), sonst genügen Code und Name. */
    hauptausschuss: z.union([ausschuss, z.strictObject({ code, name: text })]),
    zuzuordnen: z.array(ausschuss).min(1),
    ausgelassen: z.array(z.object({ code, name: text, befund: text })).default([]),
  })
  .superRefine((datei, ctx) => {
    const codes = [...datei.zuzuordnen, ...datei.ausgelassen].map((a) => a.code);
    for (const [i, c] of codes.entries()) {
      if (!c.startsWith(datei.hauptausschuss.code))
        ctx.addIssue({ code: "custom", message: `${c} gehört nicht zu ${datei.hauptausschuss.code}` });
      if (codes.indexOf(c) !== i) ctx.addIssue({ code: "custom", message: `${c} kommt doppelt vor` });
    }
  });

export type Eingabe = z.infer<typeof eingabe>;
