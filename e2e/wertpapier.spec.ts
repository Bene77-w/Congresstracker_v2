import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Dashboard, startDashboard } from "./dashboard.ts";
import { expect, expectNoA11yViolations, test } from "./fixtures.ts";

// Eigenes Dashboard auf eigenem Port, unabhängig vom gemeinsamen Testserver; die Tests der Datei
// laufen nacheinander in einem Worker, damit es nur einmal startet.
test.describe.configure({ mode: "default" });
let dashboard: Dashboard;
test.beforeAll(async () => {
  dashboard = await startDashboard(mkdtempSync(join(tmpdir(), "ct-e2e-wertpapier-")), 4185);
});
test.afterAll(async () => {
  await dashboard.stop();
});

test("vom Trade auf die Wertpapier-Seite: Klassifikation, Kurschart mit allen Trades, Liste der Trades, Zurück", async ({
  page,
}) => {
  await page.goto(`${dashboard.url}/posteingang/alle`);
  await page.getByRole("link", { name: /Erika Muster/ }).click();
  await page.getByRole("region", { name: "Lesebereich" }).getByRole("link", { name: "ACME" }).first().click();
  const trade = page.getByRole("region", { name: "Wertpapier", exact: true });
  await expect(trade.getByRole("definition")).toHaveText([
    "Industrials",
    "Erfundene Maschinen",
    "3559",
    "Erfundene Spezialmaschinen",
  ]);
  await trade.getByRole("link", { name: "Wertpapier-Seite von ACME" }).click();

  await expect(page).toHaveURL(`${dashboard.url}/wertpapiere/ACME`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("ACME · Acme Corp");
  const classification = page.getByRole("region", { name: "Klassifikation", exact: true });
  await expect(classification).toContainText("Stand seit 04.12.2026");
  await expect(classification.getByRole("definition")).toHaveText([
    "Industrials",
    "Erfundene Maschinen",
    "3559",
    "Erfundene Spezialmaschinen",
    "nein",
    "nein",
    "nein",
    "ja",
    "0000000001",
    "000000001",
    "US0000000ACM",
    "Aktie", // Wertpapierart laut Trades, einheitlich
  ]);
  await expect(page.getByRole("region", { name: "Änderungen der Klassifikation" })).toContainText(
    "Erster Abruf",
  );
  await expect(page.getByRole("img", { name: /Kursverlauf von ACME und S&P 500/ })).toHaveAccessibleName(
    /bis 03\.12\.2026.*Markiert: Kauf 02\.11\.2026\.$/,
  );
  const trades = page.getByRole("table", { name: "Trades dieses Wertpapiers" });
  await expect(trades.getByRole("row")).toHaveCount(3); // Kopfzeile und zwei identische Lots
  await expectNoA11yViolations(page);

  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("ACME · Acme Corp");
  await expect(page).toHaveURL(/\/trades\/[0-9a-f]{16}$/);
});

test("aus dem Posteingang und per Direktlink; ohne Klassifikation und Kurse je ein Hinweis", async ({
  page,
}) => {
  await page.goto(`${dashboard.url}/posteingang/alle`);
  await page.getByRole("link", { name: /Erika Muster/ }).click();
  await page
    .getByRole("region", { name: "Lesebereich" })
    .getByRole("link", { name: "Globex Inc (Wertpapier-Seite)" })
    .click();
  await expect(page).toHaveURL(`${dashboard.url}/wertpapiere/GLBX`);
  await expect(page.getByText("Für GLBX liefert FMP keine Klassifikation.")).toBeVisible();
  await expect(page.getByText("Für GLBX liefert FMP keine Kurse.")).toBeVisible();

  const fresh = await page.context().newPage();
  await fresh.goto(`${dashboard.url}/wertpapiere/INIT`);
  await expect(fresh.getByRole("heading", { level: 1 })).toHaveText("INIT · Initech Holdings");
  await expect(fresh.getByRole("region", { name: "Klassifikation", exact: true })).toContainText(
    "Technology",
  );
  await expectNoA11yViolations(fresh);
});

test.describe("schmale Ansicht", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("die Wertpapier-Seite scrollt nicht seitlich und bleibt zugänglich", async ({ page }) => {
    await page.goto(`${dashboard.url}/wertpapiere/ACME`);
    await expect(page.getByRole("img", { name: /Kursverlauf von ACME/ })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await expectNoA11yViolations(page);
  });
});
