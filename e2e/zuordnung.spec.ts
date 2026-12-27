import { mkdtempSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serve } from "@hono/node-server";
import { ablage } from "../zuordnung/ablage.ts";
import { createApp } from "../zuordnung/app.ts";
import { Laufstopp } from "../zuordnung/modelle.ts";
import { erfundeneAdapter, erfundenerAdapter, vorlage } from "../zuordnung/testing.ts";
import { test as base, expect, expectNoA11yViolations } from "./fixtures.ts";

const ARTEN = ["jurisdiction", "recherche", "industries"] as const;
const datei = (name: string, inhalt: unknown) => ({
  name: `${name}.json`,
  mimeType: "application/json",
  buffer: Buffer.from(JSON.stringify(inhalt)),
});

/** Eigener Server je Test auf leerem Ordner. Sonnet erreicht beim ersten Versuch das Abo-Limit. */
const test = base.extend<{ adresse: string }>({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright verlangt das leere Muster.
  adresse: async ({}, use) => {
    let limit = true;
    const { app } = createApp({
      ablage: ablage(mkdtempSync(join(tmpdir(), "zuordnung-e2e-"))),
      adapter: erfundeneAdapter({
        claude: async (paket, modell, signal) => {
          if (limit && modell.modell.includes("sonnet") && paket.code === "SSXX") {
            limit = false;
            throw new Laufstopp("Abo-Limit bis 18:30 Uhr");
          }
          return erfundenerAdapter(paket, modell, signal);
        },
      }),
      openrouter: { schluessel: null },
      seite: "dist/zuordnung",
    });
    const server = serve({ fetch: app.fetch, hostname: "127.0.0.1", port: 0 });
    await new Promise((bereit) => server.once("listening", bereit));
    await use(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    server.close();
  },
});

test("Zuordnung: von den Dateien bis zum freigegebenen Mapping", async ({ page, adresse }) => {
  await page.goto(adresse);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Eingabe");
  await expectNoA11yViolations(page);

  // Dateien ablegen, alle drei zusammen.
  const transfer = await page.evaluateHandle(
    (dateien) => {
      const daten = new DataTransfer();
      for (const [name, text] of dateien) daten.items.add(new File([text], name));
      return daten;
    },
    ARTEN.map((art): [string, string] => [`${art}.json`, JSON.stringify(vorlage(art))]),
  );
  await page
    .getByRole("region", { name: "Dateien ablegen" })
    .dispatchEvent("drop", { dataTransfer: transfer });
  await expect(page.getByText("✓ gültig")).toHaveCount(3);
  await expect(page).toHaveURL(/kongress=120/);
  await expectNoA11yViolations(page);

  // Musterlösung: ein Fall mit Industry, einer ohne.
  await page.getByRole("link", { name: "Weiter zur Musterlösung" }).click();
  await page.getByLabel("Fall hinzufügen").selectOption("HSXX01");
  await expect(page.getByRole("heading", { name: /Subcommittee on Ferries/ })).toBeVisible();
  await expect(page.getByText("licensing of inland ferries")).toBeVisible();
  await page.getByLabel("Industry suchen").fill("marine");
  await page.getByRole("button", { name: "Marine Shipping: muss" }).click();
  await expect(page.getByRole("button", { name: "Marine Shipping: muss" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expectNoA11yViolations(page);
  await page.getByRole("button", { name: "Fertig", exact: true }).click();
  await page.getByLabel("Fall hinzufügen").selectOption("SSXX");
  await page.getByRole("button", { name: "Fertig, keine Industry" }).click();
  await page.getByRole("link", { name: "Weiter zum Modellvergleich" }).click();

  // Modellvergleich: Opus löst beide Fälle, Sonnet hält am Limit und holt den Rest nach.
  await page.getByRole("checkbox", { name: "gpt-6-luna (high)" }).uncheck();
  await expect(page.getByRole("checkbox", { name: "typesafe/jev-1.14" })).toBeDisabled();
  await page.getByRole("button", { name: "2 Modelle starten" }).click();
  await expect(page.getByText("Abo-Limit bis 18:30 Uhr")).toBeVisible();
  await expect(page.getByRole("row", { name: /claude-opus-5-6/ }).first()).toContainText("2 von 2");
  await page.getByRole("button", { name: "1 Modell starten" }).click();
  await expect(page.getByRole("row", { name: /claude-sonnet-5-6/ }).first()).toContainText("2 von 2");
  await expectNoA11yViolations(page);
  const abweichung = page.getByRole("checkbox", { name: "Nur Fälle mit Abweichung" });
  await abweichung.click();
  await expect(page.getByRole("link", { name: /Subcommittee on Ferries/ })).toHaveCount(0);
  await page.reload();
  await expect(abweichung).toBeChecked();
  const opus = page.getByRole("radio", { name: "claude-opus-5-6 (high) für die Zuordnung wählen" });
  await opus.click();
  await expect(opus).toBeChecked();
  await page.getByRole("link", { name: "Weiter zur Zuordnung" }).click();

  // Hier hatten die Musterfälle schon alle Hauptausschüsse abgedeckt.
  await expect(page.getByText("2 von 2", { exact: true })).toBeVisible();
  await expectNoA11yViolations(page);
  await page.getByRole("link", { name: "Weiter zur Freigabe" }).click();

  // Freigabe: suchen, ändern, freigeben, zurücknehmen.
  const suche = page.getByLabel("Ausschuss oder Industry suchen");
  await suche.fill("ferries");
  await expect(page).toHaveURL(/suche=ferries/);
  await page.reload();
  await expect(suche).toHaveValue("ferries");
  await suche.fill("");
  await expect(page).toHaveURL(/schritt=freigabe$/);
  await page.getByRole("link", { name: /Subcommittee on Ferries/ }).click();
  await expect(page.getByRole("heading", { level: 2 })).toBeFocused();
  await expectNoA11yViolations(page);
  await page.setViewportSize({ width: 320, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByLabel("Weitere Industry").selectOption("Railroads");
  await page.getByLabel("Begründung").fill("Eisenbahnfähren");
  await page.getByRole("button", { name: "Hinzufügen" }).click();
  await expect(page.getByRole("button", { name: "Railroads entfernen" })).toBeVisible();
  await page.getByRole("button", { name: "Mapping freigeben" }).click();
  await expect(page.getByText(/^Freigegeben am/)).toBeVisible();
  await page.getByRole("button", { name: "Änderungen zurücknehmen" }).click();
  await expect(page.getByRole("button", { name: "Mapping freigeben" })).toBeVisible();

  // Direktlink und Zurück.
  await page.reload();
  await expect(page.getByRole("heading", { level: 2 })).toContainText("Subcommittee on Ferries");
  await page.goBack();
  await expect(page).toHaveURL(/schritt=freigabe$/);
});

test("Zuordnung: Eine fehlerhafte Datei nennt die Stelle, ein gesperrter Schritt den Grund", async ({
  page,
  adresse,
  consoleErrors,
}) => {
  await page.goto(adresse);
  const falsch = vorlage("jurisdiction");
  delete falsch.ausschuesse[0].unterausschuesse[0].name;
  await page.getByLabel("Eingabedateien").setInputFiles([datei("falsch", falsch), datei("kaputt", "x")]);
  await expect(page.getByRole("alert").filter({ hasText: "falsch.json" })).toContainText(
    "ausschuesse › 0 › unterausschuesse › 0 › name",
  );
  await expect(page.getByRole("alert").filter({ hasText: "kaputt.json" })).toBeVisible();
  // Der Browser meldet jede abgelehnte Anfrage selbst in der Konsole.
  expect(consoleErrors.splice(0).every((e) => e.includes("422"))).toBe(true);

  await page.getByLabel("Eingabedateien").setInputFiles(datei("recherche", vorlage("recherche")));
  await expect(page.getByText("✓ gültig")).toHaveCount(1);
  await page.getByRole("link", { name: "Freigabe" }).click();
  await expect(page.getByText("Dafür fehlen noch Eingabedateien.")).toBeVisible();
});
