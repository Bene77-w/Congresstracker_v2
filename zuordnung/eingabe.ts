// Format der drei Eingabedateien für die Zuordnung, je Kongress eine Datei jeder Art. Erklärung in
// `EINGABE.md`, ausgefüllte Muster in `vorlagen/`. Unbekannte Felder werden verworfen, damit ein
// Modell nur sieht, was hier steht.
import { z } from "zod";

const text = z.string().trim().min(1);
const haupt = z.string().regex(/^[A-Z]{4}$/, "Code eines Hauptausschusses, etwa HSBA");
const unter = z.string().regex(/^[A-Z]{4}\d{2}$/, "Code eines Unterausschusses, etwa HSBA20");

const kopf = { kongress: z.int().min(119).max(999), stand: z.iso.date() };
const amtlich = {
  name: text,
  /** Wortlaut der Zuständigkeit; `null`, wenn es keinen gibt. */
  text: text.nullable(),
  url: z.url().nullable(),
  hinweis: text.optional(),
};

const eindeutig = (codes: string[], ctx: z.RefinementCtx) => {
  for (const [i, code] of codes.entries())
    if (codes.indexOf(code) !== i) ctx.addIssue({ code: "custom", message: `${code} kommt doppelt vor` });
};

export const jurisdiction = z
  .object({
    art: z.literal("jurisdiction"),
    ...kopf,
    ausschuesse: z
      .array(
        z.object({
          code: haupt,
          ...amtlich,
          unterausschuesse: z.array(z.object({ code: unter, ...amtlich })).default([]),
        }),
      )
      .min(1),
  })
  .superRefine(({ ausschuesse }, ctx) => {
    eindeutig(
      ausschuesse.flatMap((a) => [a.code, ...a.unterausschuesse.map((u) => u.code)]),
      ctx,
    );
    for (const a of ausschuesse)
      for (const u of a.unterausschuesse)
        if (!u.code.startsWith(a.code))
          ctx.addIssue({ code: "custom", message: `${u.code} gehört nicht zu ${a.code}` });
  });

export const recherche = z
  .object({
    art: z.literal("recherche"),
    ...kopf,
    ausschuesse: z.array(
      z.object({
        code: z.union([haupt, unter]),
        kurzfassung: text.optional(),
        vorgaenge: z.array(
          z.object({
            titel: text,
            stand: text.optional(),
            wirkung: text,
            belege: z
              .array(z.object({ datum: text, inhalt: text, url: z.url(), zitat: text.optional() }))
              .min(1),
          }),
        ),
        luecken: text.optional(),
      }),
    ),
  })
  .superRefine(({ ausschuesse }, ctx) =>
    eindeutig(
      ausschuesse.map((a) => a.code),
      ctx,
    ),
  );

export const industries = z
  .object({ art: z.literal("industries"), ...kopf, quelle: text, industries: z.array(text).min(1) })
  .superRefine(({ industries }, ctx) => eindeutig(industries, ctx));

export const eingabe = z.discriminatedUnion("art", [jurisdiction, recherche, industries]);

export type Jurisdiction = z.infer<typeof jurisdiction>;
export type Recherche = z.infer<typeof recherche>;
export type Industries = z.infer<typeof industries>;
export type Eingabe = z.infer<typeof eingabe>;

export type Amtlich = Omit<Jurisdiction["ausschuesse"][number], "unterausschuesse">;
/** Ein Ausschuss mit allem, was über ihn vorliegt. */
export type Einheit = Amtlich & Partial<Omit<Recherche["ausschuesse"][number], "code">>;
