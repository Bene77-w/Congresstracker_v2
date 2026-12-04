import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startDashboard } from "./dashboard.ts";
import { expect, expectNoA11yViolations, test } from "./fixtures.ts";

const filters = (page: import("@playwright/test").Page) => page.getByRole("region", { name: "Filter" });
const count = (page: import("@playwright/test").Page) =>
  page.getByRole("status").filter({ hasText: /Trades?$/ });

test("Facetten filtern mit Zählern, der Zustand steht in der URL und Zurück stellt ihn wieder her", async ({
  page,
}) => {
  await page.goto("/trades");
  await expect(count(page)).toHaveText("5 Trades");
  await expectNoA11yViolations(page);

  const kammer = filters(page).getByRole("group", { name: "Kammer" });
  await kammer.getByRole("checkbox", { name: /^House/ }).focus();
  await page.keyboard.press("Space");
  await expect(page).toHaveURL(/kammer=/);
  await expect(count(page)).toHaveText("4 Trades");
  // Die Zähler der übrigen Facetten folgen dem Filter, die eigene Facette nicht.
  await expect(filters(page).getByRole("checkbox", { name: "Republican 0 Trades" })).toBeVisible();
  await expect(kammer.getByRole("checkbox", { name: "Senate 1 Trades" })).toBeVisible();

  await filters(page)
    .getByRole("checkbox", { name: /^Sale \(Full\)/ })
    .check();
  await expect(count(page)).toHaveText("1 Trade");
  await expect(page.getByRole("table", { name: "Trades" }).getByRole("link", { name: "GLBX" })).toBeVisible();

  await page.goBack();
  await expect(count(page)).toHaveText("4 Trades");
  await expect(filters(page).getByRole("checkbox", { name: /^Sale \(Full\)/ })).not.toBeChecked();
  await page.goBack();
  await expect(count(page)).toHaveText("5 Trades");
  await expect(kammer.getByRole("checkbox", { name: /^House/ })).not.toBeChecked();
});

test("ein Direktlink öffnet den Filterzustand, Trades „nicht zugeordnet“ sind filterbar", async ({
  page,
}) => {
  await page.goto(`/trades?partei=${encodeURIComponent('["nicht zugeordnet"]')}`);
  await expect(filters(page).getByRole("checkbox", { name: /^nicht zugeordnet/ })).toBeChecked();
  await expect(count(page)).toHaveText("1 Trade");
  await expect(page.getByRole("table", { name: "Trades" })).toContainText("Lena Probe nicht zugeordnet");

  // Zeitraum nach Meldedatum, Grenze eingeschlossen.
  await page.goto("/trades?von=2026-11-24");
  await expect(page.getByLabel("von")).toHaveValue("2026-11-24");
  await expect(count(page)).toHaveText("4 Trades");
});

test("die Tabelle lässt sich nach Person, Wertpapier und PTR-Meldung gruppieren", async ({ page }) => {
  await page.goto("/trades");
  await page.getByLabel("Gruppierung").selectOption("Person");
  await expect(page).toHaveURL(/gruppe=person/);
  const groups = page.getByRole("table", { name: "Trades" }).getByRole("rowheader");
  await expect(groups).toHaveText([/^Erika Muster3 Trades$/, /^Lena Probe1 Trade$/, /^Max Beispiel1 Trade$/]);

  await page.getByLabel("Gruppierung").selectOption("Wertpapier");
  await expect(groups).toHaveText([/^ACME · Acme Corp2 Trades$/, /^GLBX/, /^US Treasury/, /^INIT/]);
  await expectNoA11yViolations(page);

  await page.goBack();
  await expect(page.getByLabel("Gruppierung")).toHaveValue("person");
  await page.goBack();
  await expect(groups).toHaveCount(0);
});

test("gespeicherte Filter öffnen dieselbe URL, lassen sich umbenennen und löschen und überstehen einen Neustart", async ({
  page,
}) => {
  const dataRoot = mkdtempSync(join(tmpdir(), "ct-e2e-filter-"));
  let dashboard = await startDashboard(dataRoot, 4184);
  const nav = page.getByRole("navigation", { name: "Hauptnavigation" });
  try {
    await page.goto(`${dashboard.url}/trades`);
    await filters(page)
      .getByRole("checkbox", { name: /^Senate/ })
      .check();
    await page.getByLabel("Gruppierung").selectOption("PTR-Meldung");
    const url = page.url();
    await page.getByLabel("Name des Filters").fill("Senat");
    await page.getByLabel("Name des Filters").press("Enter");
    await expect(page.getByText("Gespeichert als „Senat“.")).toBeVisible();
    const saved = nav.getByRole("list", { name: "Gespeicherte Filter" });
    await expect(saved.getByRole("link", { name: "Senat" })).toHaveAttribute("aria-current", "page");

    await dashboard.stop();
    dashboard = await startDashboard(dataRoot, 4184);

    await page.goto(`${dashboard.url}/abgeordnete`);
    await saved.getByRole("link", { name: "Senat" }).click();
    expect(page.url()).toBe(url);
    await expect(count(page)).toHaveText("1 Trade");

    await nav.getByRole("link", { name: "Gespeicherte Filter" }).click();
    await page.getByLabel("Neuer Name für „Senat“").fill("Nur Senat");
    await page.getByRole("button", { name: "Umbenennen" }).press("Enter");
    await expect(saved.getByRole("link", { name: "Nur Senat" })).toBeVisible();
    await expectNoA11yViolations(page);

    await page.getByRole("button", { name: "„Nur Senat“ löschen" }).press("Enter");
    await expect(page.getByText("Noch keine gespeicherten Filter")).toBeVisible();
    await expect(saved).toHaveCount(0);
  } finally {
    await dashboard.stop();
  }
});
