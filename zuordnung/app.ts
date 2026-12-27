// Lokale Steuerung der Zuordnung: JSON-API und die gebaute Seite.
import { existsSync, readFileSync } from "node:fs";
import { serveStatic } from "@hono/node-server/serve-static";
import { type Context, Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import type { Ablage, Mapping } from "./ablage.ts";
import { MAX_INDUSTRIES } from "./antwort.ts";
import {
  type Aenderung,
  type AusschussKurz,
  type Endergebnis,
  type Ergebnis,
  type Modell,
  modellId,
  modellName,
  PROGRAMME,
  type Programm,
  type Stand,
  setzeFall,
  UMFAENGE,
} from "./api.ts";
import { type Paket, pakete as schneide } from "./auftrag.ts";
import { eingabe } from "./eingabe.ts";
import { laeufe } from "./lauf.ts";
import type { AdapterVerzeichnis } from "./modelle.ts";
import { vergleiche } from "./vergleich.ts";

z.config(z.locales.de());

/** Vorschlag für den Modellvergleich; der Nutzer wählt und ergänzt auf der Seite. */
const STANDARD_MODELLE: Modell[] = [
  { programm: "claude", modell: "claude-opus-5-6", effort: "high" },
  { programm: "claude", modell: "claude-sonnet-5-6", effort: "high" },
  { programm: "codex", modell: "gpt-6-luna", effort: "high" },
  { programm: "jev", modell: "typesafe/jev-1.14", effort: null },
];

const text = z.string().trim().min(1);
const programme = Object.keys(PROGRAMME) as [Programm, ...Programm[]];
const koerper = {
  musterfall: z.strictObject({ muss: z.array(text), darf: z.array(text), fertig: z.boolean() }),
  modelle: z.array(z.strictObject({ programm: z.enum(programme), modell: text, effort: text.nullable() })),
  auswahl: z.strictObject({ modell: text }),
  lauf: z.strictObject({ modelle: z.array(text).min(1), umfang: z.enum(UMFAENGE) }),
  anhalten: z.strictObject({ modelle: z.array(text).min(1) }),
  aenderung: z.strictObject({
    entfernt: z.array(text),
    ergaenzt: z.array(z.strictObject({ industry: text, begruendung: text })),
  }),
  schluessel: z.strictObject({ schluessel: text }),
};

const abbruch = (status: 400 | 404 | 409 | 422, fehler: string, stellen?: string[]) =>
  new HTTPException(status, { res: Response.json({ fehler, ...(stellen && { stellen }) }, { status }) });

export interface AppOptionen {
  ablage: Ablage;
  adapter: AdapterVerzeichnis;
  openrouter: { schluessel: string | null };
  seite: string;
}

export function createApp({ ablage, adapter, openrouter, seite }: AppOptionen) {
  const app = new Hono();
  const steuerung = laeufe(ablage, adapter);

  // Die Seite startet Programme auf diesem Rechner. Andere Websites dürfen sie nicht ansprechen, auch
  // nicht über einen eigenen Hostnamen, der auf 127.0.0.1 zeigt.
  app.use(async (c, next) => {
    const herkunft = c.req.header("origin");
    const { host } = new URL(c.req.url);
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) || (herkunft && new URL(herkunft).host !== host))
      return c.json({ fehler: "Nur von diesem Rechner erreichbar" }, 403);
    await next();
  });
  app.onError((error, c) => {
    if (error instanceof HTTPException) return error.getResponse();
    console.error(error);
    return c.json({ fehler: `Unerwarteter Fehler: ${error.message}` }, 500);
  });

  const kongressAus = (c: Context) => {
    const wert = c.req.param("kongress") ?? "";
    if (!/^\d{3}$/.test(wert)) throw abbruch(404, "Unbekannter Kongress");
    return Number(wert);
  };
  async function lies<T>(c: Context, schema: z.ZodType<T>): Promise<T> {
    const gelesen = schema.safeParse(await c.req.json().catch(() => null));
    if (!gelesen.success) throw abbruch(400, z.prettifyError(gelesen.error));
    return gelesen.data;
  }

  /** Alles zu einem Kongress, was die Endpunkte gemeinsam brauchen. */
  function lade(kongress: number) {
    const jurisdiction = ablage.lies(kongress, "jurisdiction.json");
    const recherche = ablage.lies(kongress, "recherche.json");
    const industries = ablage.lies(kongress, "industries.json");
    const ausschuesse: AusschussKurz[] = (jurisdiction?.ausschuesse ?? []).flatMap<AusschussKurz>((a) =>
      a.unterausschuesse.length
        ? a.unterausschuesse.map((u) => ({ code: u.code, name: u.name, hauptausschuss: a.name }))
        : [{ code: a.code, name: a.name, hauptausschuss: null }],
    );
    const pakete =
      jurisdiction && recherche && industries ? schneide(jurisdiction, recherche, industries) : [];
    const muster = ablage.lies(kongress, "musterloesung.json") ?? [];
    const modelle = ablage.lies(kongress, "modelle.json") ?? STANDARD_MODELLE;
    const auswahl =
      modelle.find((m) => modellId(m) === ablage.lies(kongress, "auswahl.json")?.modell) ?? null;
    return {
      ...{ kongress, jurisdiction, recherche, industries, ausschuesse, pakete, muster, modelle, auswahl },
      musterFertig: muster.length > 0 && muster.every((f) => f.fertig),
      musterPakete: pakete.filter((p) => p.einheiten.some((e) => muster.some((f) => f.code === e.code))),
      paketVon: (code: string) => pakete.find((p) => p.einheiten.some((e) => e.code === code)),
      modell: (id: string) => {
        const modell = modelle.find((m) => modellId(m) === id);
        if (!modell) throw abbruch(404, `Unbekanntes Modell: ${id}`);
        return modell;
      },
    };
  }
  type Geladen = ReturnType<typeof lade>;

  /** Ergebnisse des gewählten Modells mit den Änderungen des Nutzers, soweit vorhanden. */
  function endergebnisse({ kongress, ausschuesse, paketVon, auswahl }: Geladen): Endergebnis[] {
    if (!auswahl) return [];
    const aenderungen = ablage.lies(kongress, "aenderungen.json") ?? {};
    const jePaket = new Map<Paket, Ergebnis[] | null>();
    return ausschuesse.flatMap((ausschuss) => {
      const paket = paketVon(ausschuss.code);
      if (!paket) return [];
      if (!jePaket.has(paket)) jePaket.set(paket, steuerung.ergebnis(kongress, modellId(auswahl), paket));
      const ergebnis = jePaket.get(paket)?.find((e) => e.code === ausschuss.code);
      if (!ergebnis) return [];
      const aenderung = aenderungen[ausschuss.code] ?? null;
      return { ...ergebnis, ...ausschuss, ...wendeAn(ergebnis, aenderung), aenderung };
    });
  }

  function freigabeInhalt(ergebnisse: Endergebnis[], kongress: number): Mapping["ausschuesse"] {
    return ergebnisse.map(({ code, name, zuordnungen, grund }) => ({
      code: `${kongress}:${code}`,
      name,
      zuordnungen,
      grund,
    }));
  }

  function stand(kongress: number): Stand {
    const geladen = lade(kongress);
    const { jurisdiction, recherche, industries, ausschuesse, pakete, muster, auswahl } = geladen;
    const bekannt = new Set(
      jurisdiction?.ausschuesse.flatMap((a) => [a, ...a.unterausschuesse]).map((a) => a.code),
    );
    const recherchiert = new Set(recherche?.ausschuesse.map((a) => a.code));
    const fortschritt = (id: string, teil: Paket[]) => ({
      fertig: teil.filter((p) => steuerung.ergebnis(kongress, id, p)).length,
      gesamt: teil.length,
    });
    const mapping = ablage.lies(kongress, "mapping.json");
    const gewaehlt = auswahl && modellId(auswahl);
    const lauf = gewaehlt ? steuerung.stand(kongress, gewaehlt) : null;
    return {
      kongress,
      jurisdiction: jurisdiction && {
        stand: jurisdiction.stand,
        hauptausschuesse: jurisdiction.ausschuesse.length,
        zuzuordnen: ausschuesse.length,
      },
      recherche: recherche && {
        stand: recherche.stand,
        vorgaenge: recherche.ausschuesse.reduce((n, a) => n + a.vorgaenge.length, 0),
        ohneRecherche: ausschuesse.map((a) => a.code).filter((code) => !recherchiert.has(code)),
        unbekannt: jurisdiction ? [...recherchiert].filter((code) => !bekannt.has(code)) : [],
      },
      industries: industries && {
        stand: industries.stand,
        quelle: industries.quelle,
        namen: industries.industries,
      },
      ausschuesse,
      muster,
      modelle: geladen.modelle.map((m) => {
        const id = modellId(m);
        const { laeuft, meldung } = steuerung.stand(kongress, id);
        return {
          ...m,
          ...{ id, laeuft, meldung },
          muster: fortschritt(id, geladen.musterPakete),
          alle: fortschritt(id, pakete),
        };
      }),
      auswahl: gewaehlt,
      pakete: gewaehlt
        ? pakete.map((p) => {
            const datei = steuerung.lies(kongress, gewaehlt, p);
            const fehler = datei && "fehler" in datei ? datei.fehler : null;
            return {
              ...{ code: p.code, name: p.name, einheiten: p.einheiten.length, fehler },
              stand: lauf?.inArbeit.has(p.code) ? "laeuft" : fehler ? "fehler" : datei ? "fertig" : "offen",
            };
          })
        : [],
      openrouterSchluessel: openrouter.schluessel !== null,
      freigabe: mapping && {
        datum: mapping.freigegeben,
        modell: modellName(mapping.modell),
        geaendert:
          JSON.stringify(mapping.ausschuesse) !==
          JSON.stringify(freigabeInhalt(endergebnisse(geladen), kongress)),
      },
    };
  }

  app.get("/api/kongresse", (c) => c.json(ablage.kongresse()));
  app.get("/api/kongresse/:kongress", (c) => c.json(stand(kongressAus(c))));

  app.post("/api/eingabe", async (c) => {
    const gelesen = eingabe.safeParse(await c.req.json().catch(() => null));
    if (!gelesen.success)
      throw abbruch(
        422,
        "Die Datei passt nicht zum Format",
        gelesen.error.issues.map((i) => `${i.path.join(" › ") || "Datei"}: ${i.message}`),
      );
    const datei = gelesen.data;
    if (datei.art === "jurisdiction") ablage.schreibe(datei.kongress, "jurisdiction.json", datei);
    else if (datei.art === "recherche") ablage.schreibe(datei.kongress, "recherche.json", datei);
    else ablage.schreibe(datei.kongress, "industries.json", datei);
    return c.json({ art: datei.art, kongress: datei.kongress });
  });

  app.get("/api/vorlagen/:art{jurisdiction|recherche|industries}", (c) => {
    const name = `${c.req.param("art")}.json`;
    c.header("content-disposition", `attachment; filename="${name}"`);
    c.header("content-type", "application/json");
    return c.body(readFileSync(new URL(`vorlagen/${name}`, import.meta.url), "utf8"));
  });

  app.get("/api/kongresse/:kongress/ausschuesse/:code", (c) => {
    const paket = lade(kongressAus(c)).paketVon(c.req.param("code"));
    const einheit = paket?.einheiten.find((e) => e.code === c.req.param("code"));
    if (!paket || !einheit) throw abbruch(404, "Unbekannter Ausschuss");
    return c.json({ einheit, kontext: paket.kontext });
  });

  app.put("/api/kongresse/:kongress/muster/:code", async (c) => {
    const kongress = kongressAus(c);
    const code = c.req.param("code");
    const loesung = await lies(c, koerper.musterfall);
    const { ausschuesse, industries, muster } = lade(kongress);
    if (!ausschuesse.some((a) => a.code === code)) throw abbruch(404, `Unbekannter Ausschuss: ${code}`);
    const namen = [...loesung.muss, ...loesung.darf];
    const fremd = namen.find((i) => !industries?.industries.includes(i));
    // Ein offener Fall darf nach einer neuen Liste noch alte Namen tragen, bis alle berichtigt sind.
    if (fremd && loesung.fertig) throw abbruch(400, `Unbekannte Industry: ${fremd}`);
    if (new Set(namen).size !== namen.length) throw abbruch(400, "Eine Industry steht doppelt");
    ablage.schreibe(kongress, "musterloesung.json", setzeFall(muster, { code, ...loesung }));
    return c.body(null, 204);
  });
  app.delete("/api/kongresse/:kongress/muster/:code", (c) => {
    const kongress = kongressAus(c);
    const { muster } = lade(kongress);
    ablage.schreibe(
      kongress,
      "musterloesung.json",
      muster.filter((f) => f.code !== c.req.param("code")),
    );
    return c.body(null, 204);
  });

  app.put("/api/kongresse/:kongress/modelle", async (c) => {
    const kongress = kongressAus(c);
    const modelle = await lies(c, koerper.modelle);
    const ids = modelle.map(modellId);
    if (new Set(ids).size !== ids.length) throw abbruch(400, "Dieses Modell steht schon in der Liste");
    for (const m of lade(kongress).modelle)
      if (!ids.includes(modellId(m))) steuerung.halteAn(kongress, modellId(m));
    ablage.schreibe(kongress, "modelle.json", modelle);
    return c.body(null, 204);
  });

  app.post("/api/kongresse/:kongress/laeufe", async (c) => {
    const kongress = kongressAus(c);
    const { modelle, umfang } = await lies(c, koerper.lauf);
    const { pakete, musterPakete, musterFertig, modell, auswahl } = lade(kongress);
    if (!pakete.length) throw abbruch(409, "Es fehlen Eingabedateien");
    if (!musterFertig) throw abbruch(409, "Erst müssen alle Musterfälle fertig sein");
    if (umfang === "alle" && modelle.some((id) => !auswahl || id !== modellId(auswahl)))
      throw abbruch(409, "Alle Ausschüsse bearbeitet nur das gewählte Modell");
    const gewaehlt = modelle.map(modell);
    for (const m of gewaehlt)
      steuerung.starte(kongress, m, umfang, umfang === "alle" ? pakete : musterPakete);
    return c.body(null, 202);
  });
  app.post("/api/kongresse/:kongress/laeufe/anhalten", async (c) => {
    const kongress = kongressAus(c);
    for (const id of (await lies(c, koerper.anhalten)).modelle) steuerung.halteAn(kongress, id);
    return c.body(null, 202);
  });

  app.get("/api/kongresse/:kongress/vergleich", (c) => {
    const kongress = kongressAus(c);
    const { muster, musterFertig, ausschuesse, modelle, paketVon } = lade(kongress);
    if (!musterFertig) throw abbruch(409, "Antworten bleiben verborgen, bis alle Musterfälle fertig sind");
    const faelle = muster.map((f) => ({
      ...f,
      name: ausschuesse.find((a) => a.code === f.code)?.name ?? f.code,
    }));
    return c.json(
      vergleiche(faelle, modelle.map(modellId), (id, code) => {
        const paket = paketVon(code);
        return (paket && steuerung.ergebnis(kongress, id, paket)?.find((e) => e.code === code)) ?? null;
      }),
    );
  });

  app.put("/api/kongresse/:kongress/auswahl", async (c) => {
    const kongress = kongressAus(c);
    const { modell } = await lies(c, koerper.auswahl);
    lade(kongress).modell(modell);
    ablage.schreibe(kongress, "auswahl.json", { modell });
    return c.body(null, 204);
  });

  app.get("/api/kongresse/:kongress/zuordnungen", (c) => c.json(endergebnisse(lade(kongressAus(c)))));
  app.put("/api/kongresse/:kongress/zuordnungen/:code", async (c) => {
    const kongress = kongressAus(c);
    const code = c.req.param("code");
    const aenderung = await lies(c, koerper.aenderung);
    const geladen = lade(kongress);
    const { auswahl, industries, paketVon } = geladen;
    const paket = paketVon(code);
    const ergebnis =
      auswahl &&
      paket &&
      steuerung.ergebnis(kongress, modellId(auswahl), paket)?.find((e) => e.code === code);
    if (!ergebnis) throw abbruch(404, "Dieser Ausschuss ist noch nicht zugeordnet");
    const fremd = aenderung.ergaenzt.find((e) => !industries?.industries.includes(e.industry));
    if (fremd) throw abbruch(400, `Unbekannte Industry: ${fremd.industry}`);
    const namen = wendeAn(ergebnis, aenderung).zuordnungen.map((z) => z.industry);
    if (new Set(namen).size !== namen.length) throw abbruch(400, "Diese Industry ist schon zugeordnet");
    if (namen.length > MAX_INDUSTRIES)
      throw abbruch(400, `Höchstens ${MAX_INDUSTRIES} Industries je Ausschuss`);
    const { [code]: _, ...uebrige } = ablage.lies(kongress, "aenderungen.json") ?? {};
    const leer = !aenderung.entfernt.length && !aenderung.ergaenzt.length;
    ablage.schreibe(kongress, "aenderungen.json", leer ? uebrige : { ...uebrige, [code]: aenderung });
    return c.body(null, 204);
  });

  app.post("/api/kongresse/:kongress/freigabe", (c) => {
    const kongress = kongressAus(c);
    const geladen = lade(kongress);
    const { auswahl, industries, ausschuesse } = geladen;
    const ergebnisse = endergebnisse(geladen);
    if (!auswahl || !industries || !ausschuesse.length || ergebnisse.length !== ausschuesse.length)
      throw abbruch(409, "Es sind noch nicht alle Ausschüsse zugeordnet");
    // Möglich, wenn nach einer Änderung ein anderes Modell gewählt oder neu zugeordnet wurde.
    const zuViele = ergebnisse.find((e) => e.zuordnungen.length > MAX_INDUSTRIES);
    if (zuViele)
      throw abbruch(409, `${zuViele.name}: höchstens ${MAX_INDUSTRIES} Industries, bitte welche entfernen`);
    ablage.schreibe(kongress, "mapping.json", {
      kongress,
      freigegeben: new Date().toISOString(),
      modell: auswahl,
      quelle: industries.quelle,
      industries: industries.industries,
      ausschuesse: freigabeInhalt(ergebnisse, kongress),
    });
    return c.body(null, 204);
  });

  // Der Schlüssel bleibt nur im Speicher, bis das Programm endet.
  app.put("/api/openrouter-schluessel", async (c) => {
    openrouter.schluessel = (await lies(c, koerper.schluessel)).schluessel;
    return c.body(null, 204);
  });

  app.all("/api/*", (c) => c.json({ fehler: "Unbekannte Adresse" }, 404));
  if (existsSync(seite)) {
    app.use("*", serveStatic({ root: seite }));
    app.get("*", serveStatic({ root: seite, path: "index.html" }));
  }
  return { app, halteAlleAn: steuerung.halteAlleAn };
}

/** Ergebnis des Modells nach den Änderungen des Nutzers. */
function wendeAn(ergebnis: Ergebnis, aenderung: Aenderung | null): Pick<Ergebnis, "zuordnungen" | "grund"> {
  const { zuordnungen: vomModell, grund } = ergebnis;
  if (!aenderung) return { zuordnungen: vomModell, grund };
  const zuordnungen = [
    ...vomModell.filter((z) => !aenderung.entfernt.includes(z.industry)),
    // Ordnet ein neuer Lauf die ergänzte Industry selbst zu, gilt seine Fassung mit Beleg.
    ...aenderung.ergaenzt
      .filter((e) => !vomModell.some((z) => z.industry === e.industry))
      .map((e) => ({ ...e, zitat: null, url: null })),
  ];
  // Der Grund des Modells erklärt sein eigenes Ergebnis und passt nicht mehr, wenn leer zu nicht leer wird.
  if (!vomModell.length === !zuordnungen.length) return { zuordnungen, grund };
  return { zuordnungen, grund: zuordnungen.length ? null : "Vom Nutzer entfernt" };
}
