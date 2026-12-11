import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dataLayout } from "../src/shared/paths.ts";
import { openUserData } from "../src/storage/user-data.ts";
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

  // Typ und Betrag zeigen die einheitlichen Werte, nicht die Schreibweise der Quelle.
  await expect(filters(page).getByRole("group", { name: "Typ" }).locator("label")).toHaveText([
    "Kauf 3 Trades",
    "Verkauf 1 Trades",
  ]);
  await expect(filters(page).getByRole("group", { name: "Betrag" }).locator("label")).toHaveText([
    /^1\.001\s\$ – 15\.000\s\$ 3 Trades$/,
    /^15\.001\s\$ – 50\.000\s\$ 1 Trades$/,
    /^50\.001\s\$ – 100\.000\s\$ 0 Trades$/,
  ]);
  await filters(page)
    .getByRole("checkbox", { name: /^Verkauf/ })
    .check();
  await expect(count(page)).toHaveText("1 Trade");
  await expect(page.getByRole("table", { name: "Trades" }).getByRole("link", { name: "GLBX" })).toBeVisible();

  await page.goBack();
  await expect(count(page)).toHaveText("4 Trades");
  await expect(filters(page).getByRole("checkbox", { name: /^Verkauf/ })).not.toBeChecked();
  await page.goBack();
  await expect(count(page)).toHaveText("5 Trades");
  await expect(kammer.getByRole("checkbox", { name: /^House/ })).not.toBeChecked();
});

test("ein Direktlink öffnet den Filterzustand, Trades „nicht zugeordnet“ sind filterbar", async ({
  page,
}) => {
  await page.goto(`/trades?partei=${encodeURIComponent('["nicht zugeordnet"]')}`);
  const unassigned = (facet: string) =>
    filters(page)
      .getByRole("group", { name: facet })
      .getByRole("checkbox", { name: /^nicht zugeordnet/ });
  await expect(unassigned("Partei")).toBeChecked();
  await expect(count(page)).toHaveText("1 Trade");
  // Auch als Person wählbar: Die Facette zählt zum Parteifilter.
  await expect(unassigned("Person")).not.toBeChecked();
  await expect(filters(page).getByRole("group", { name: "Person" })).toContainText("nicht zugeordnet 1");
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

test("Sektor und Ausschuss am Handelsdatum filtern und gruppieren, die Rendite steht je Trade", async ({
  page,
}) => {
  await page.goto("/trades");
  const ausschuss = filters(page).getByRole("group", { name: "Ausschuss am Handelsdatum" });
  await expect(ausschuss.locator("label")).toHaveText([
    "House Committee on Agriculture 3 Trades",
    "House Committee on Agriculture – Forestry and Horticulture 3 Trades",
    "Joint Economic Committee 1 Trades",
    "Senate Committee on Banking, Housing, and Urban Affairs 1 Trades",
  ]);
  const sektor = filters(page).getByRole("group", { name: "Sektor am Handelsdatum" });
  await expect(sektor.locator("label")).toHaveText([
    "Industrials 2 Trades",
    "Technology 1 Trades",
    "ohne Angabe 2 Trades",
  ]);

  await ausschuss.getByRole("checkbox", { name: /^Joint Economic Committee/ }).check();
  await expect(page).toHaveURL(/ausschuss=.*119%3AJSEC/);
  await expect(count(page)).toHaveText("1 Trade");
  await expect(sektor.getByRole("checkbox", { name: "Technology 1 Trades" })).toBeVisible();
  const table = page.getByRole("table", { name: "Trades" });
  await expect(table.getByRole("row").nth(1)).toContainText("INIT");
  await expect(table.getByRole("row").nth(1)).toContainText(/-10,0\s%S&P 500 \+5,0\s%$/);

  await page.goBack();
  await sektor.getByRole("checkbox", { name: /^Industrials/ }).check();
  await expect(count(page)).toHaveText("2 Trades");
  await expect(table.getByRole("row").nth(1)).toContainText(/ACME.*\+10,0\s%S&P 500 \+5,0\s%$/);
  await page.goto("/trades?sektor=%5B%22ohne%20Angabe%22%5D");
  await expect(count(page)).toHaveText("2 Trades");
  // Ohne Kurse (GLBX) und bei Anleihen bleibt die Zelle leer.
  for (const row of await table.getByRole("row").all()) await expect(row).not.toContainText("S&P 500");

  await page.goto("/trades?gruppe=ausschuss");
  await expect(page.getByLabel("Gruppierung")).toHaveValue("ausschuss");
  await expect(table.getByRole("rowheader")).toHaveText([
    /^House Committee on Agriculture3 Trades$/,
    /^House Committee on Agriculture – Forestry and Horticulture3 Trades$/,
    /^Joint Economic Committee1 Trade$/,
    /^Senate Committee on Banking, Housing, and Urban Affairs1 Trade$/,
    /^ohne Ausschuss am Handelsdatum1 Trade$/,
  ]);
  await expectNoA11yViolations(page);

  await page.getByLabel("Gruppierung").selectOption("Sektor");
  await expect(table.getByRole("rowheader")).toHaveText([
    /^Industrials2 Trades$/,
    /^Technology1 Trade$/,
    /^ohne Angabe2 Trades$/,
  ]);
});

test("die Tabelle blättert seitenweise, die Seite steht in der URL, ein neuer Filter beginnt auf Seite 1", async ({
  page,
}) => {
  // 5 Trades der Testdaten und 250 weitere: drei Seiten zu höchstens 100 Trades.
  const dashboard = await startDashboard(mkdtempSync(join(tmpdir(), "ct-e2e-menge-")), 4186, {
    E2E_MENGE: "250",
  });
  try {
    await page.goto(`${dashboard.url}/trades`);
    await expect(count(page)).toHaveText("255 Trades");
    const table = page.getByRole("table", { name: "Trades" });
    const rows = table.locator("tbody tr");
    await expect(rows).toHaveCount(100);
    const pager = page.getByRole("navigation", { name: "Seiten der Trade-Tabelle" });
    await expect(pager).toContainText("Seite 1 von 3");
    await expectNoA11yViolations(page);

    await pager.getByRole("link", { name: "Nächste Seite" }).click();
    await expect(page).toHaveURL(/[?&]seite=2/);
    await expect(pager).toContainText("Seite 2 von 3");
    await expect(table).toBeFocused();
    await pager.getByRole("link", { name: "Letzte Seite" }).click();
    await expect(rows).toHaveCount(55);
    await page.goBack();
    await expect(pager).toContainText("Seite 2 von 3");

    // Gruppen über die Seitengrenze nennen die Zahl aller ihrer Trades.
    await page.getByLabel("Gruppierung").selectOption("Person");
    await expect(page).not.toHaveURL(/seite=/);
    await expect(table.getByRole("rowheader").first()).toHaveText(/^Erika Muster253 Trades$/);

    await filters(page)
      .getByRole("group", { name: "Kammer" })
      .getByRole("checkbox", { name: /^Senate/ })
      .check();
    await expect(count(page)).toHaveText("1 Trade");
    await expect(pager).toHaveCount(0);

    // Das Profil blättert ebenso, per Direktlink und mit Zurück.
    await page.goto(`${dashboard.url}/abgeordnete/X000001?seite=2`);
    const profileTrades = page.getByRole("table", { name: "Trades" });
    await expect(pager).toContainText("Seite 2 von 3");
    await pager.getByRole("link", { name: "Nächste Seite" }).click();
    await expect(page).toHaveURL(/\/abgeordnete\/X000001\?seite=3$/);
    await expect(profileTrades.locator("tbody tr")).toHaveCount(53);
    await expect(profileTrades).toBeFocused();
    await page.goBack();
    await expect(pager).toContainText("Seite 2 von 3");
  } finally {
    await dashboard.stop();
  }
});

test("ein gespeicherter Filter mit altem Wert trifft die Trades mit dem einheitlichen Wert", async ({
  page,
}) => {
  const dataRoot = mkdtempSync(join(tmpdir(), "ct-e2e-altfilter-"));
  // Gespeichert vor den einheitlichen Werten: FMP-Schreibweise für Typ und Betrag.
  openUserData(dataLayout(dataRoot).userData).write(
    "e2e",
    "filter",
    ["00000000000000aa"],
    JSON.stringify({
      name: "Alte Verkäufe",
      filter: { typ: ["Sale (Full)"], betrag: ["$15,001 - $50,000"] },
    }),
  );
  const dashboard = await startDashboard(dataRoot, 4187);
  try {
    await page.goto(`${dashboard.url}/trades`);
    await page
      .getByRole("navigation", { name: "Hauptnavigation" })
      .getByRole("link", { name: "Alte Verkäufe" })
      .click();
    await expect(count(page)).toHaveText("1 Trade");
    await expect(filters(page).getByRole("checkbox", { name: /^Verkauf/ })).toBeChecked();
    await expect(filters(page).getByRole("checkbox", { name: /^15\.001/ })).toBeChecked();
    await expect(
      page.getByRole("table", { name: "Trades" }).getByRole("link", { name: "GLBX" }),
    ).toBeVisible();
    await expectNoA11yViolations(page);
  } finally {
    await dashboard.stop();
  }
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
      .getByRole("group", { name: "Kammer" })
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
