import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startDashboard } from "./dashboard.ts";
import { expect, expectNoA11yViolations, test } from "./fixtures.ts";

test("der Posteingang zeigt die PTR-Meldungen nach Meldetag gruppiert", async ({ page }) => {
  await page.goto("/posteingang/neu");
  const list = page.getByRole("region", { name: "Neu" });
  const days = list.getByRole("heading", { level: 2 });
  await expect(days).toHaveText([
    "Gemeldet am 01.12.2026",
    "Gemeldet am 24.11.2026",
    "Gemeldet am 20.11.2026",
  ]);
  await expect(list.getByRole("region", { name: "Gemeldet am 01.12.2026" }).getByRole("link")).toContainText([
    "Erika Muster",
  ]);
});

test("oben stehen der letzte vollständige Abruf, die Quellen je Teil und der laufende Image-Tag", async ({
  page,
}) => {
  await page.goto("/trades");
  await expect(page.getByText("Letzter vollständiger Abruf: 04.12.2026, 07:00")).toBeVisible();
  await expect(page.getByText("Image: lokal")).toBeVisible();
  await expect(
    page.getByText("Quellen: FMP (Trades, Kurse, Sektor), congress-legislators (Kongress)"),
  ).toBeVisible();
});

test("eine PTR-Meldung öffnet sich im Lesebereich, Links darin mit Zurück", async ({ page }) => {
  await page.goto("/posteingang/alle");
  await page.getByRole("link", { name: /Erika Muster/ }).click();

  const pane = page.getByRole("region", { name: "Lesebereich" });
  await expect(pane.getByRole("heading", { level: 2, name: "Erika Muster" })).toBeFocused();
  await expect(page).toHaveURL(/\/posteingang\/alle\/[0-9a-f]{16}$/);
  const trades = pane.getByRole("table", { name: "Trades dieser PTR-Meldung" });
  await expect(trades.getByRole("row")).toHaveCount(4); // Kopfzeile, zwei identische Lots, ein Verkauf
  await expect(pane.getByRole("link", { name: /Meldung als PDF/ })).toHaveAttribute(
    "href",
    "https://example.org/house/ptr/9001.pdf",
  );
  await expectNoA11yViolations(page);

  // Ein Trade öffnet seine eigene Seite; Zurück führt in den Lesebereich.
  await trades.getByRole("link", { name: "GLBX" }).click();
  await expect(page).toHaveURL(/\/trades\/[0-9a-f]{16}$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("GLBX · Globex Inc");
  await expect(page.getByRole("region", { name: "Alle Felder" })).toContainText(
    "TypVerkauflaut Quelle: Sale (Full)",
  );

  await page.goBack();
  await expect(pane.getByRole("heading", { level: 2 })).toHaveText("Erika Muster");
  await page.goForward();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("GLBX · Globex Inc");
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL("/posteingang/alle");
});

test("die Liste ist per Tastatur bedienbar", async ({ page }) => {
  await page.goto("/posteingang/neu");
  const card = page.getByRole("link", { name: /Max Beispiel/ });
  await card.focus();
  await page.keyboard.press("Enter");
  const heading = page.getByRole("region", { name: "Lesebereich" }).getByRole("heading", { level: 2 });
  await expect(heading).toBeFocused();

  await page.getByRole("link", { name: "INIT", exact: true }).press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("INIT · Initech Holdings");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
});

test("der Posteingang blättert seitenweise, „Alle als gelesen markieren“ gilt für alle Seiten", async ({
  page,
}) => {
  // 3 PTR-Meldungen der Testdaten und 120 weitere: zwei Seiten zu höchstens 100.
  const dashboard = await startDashboard(mkdtempSync(join(tmpdir(), "ct-e2e-inbox-")), 4188, {
    E2E_MENGE: "1200",
  });
  try {
    await page.goto(`${dashboard.url}/posteingang/alle`);
    const alle = page.getByRole("region", { name: "Alle Meldungen" });
    const cards = alle.getByRole("listitem");
    await expect(alle.getByText("123 PTR-Meldungen, davon 123 ungelesen")).toBeVisible();
    await expect(cards).toHaveCount(100);
    const pager = page.getByRole("navigation", { name: "Seiten des Posteingangs" });
    await pager.getByRole("link", { name: "Nächste Seite" }).click();
    await expect(page).toHaveURL(/\/posteingang\/alle\?seite=2$/);
    await expect(cards).toHaveCount(23);
    const list = alle.getByRole("region", { name: "PTR-Meldungen" });
    await expect(list).toBeFocused();
    await expect(alle.getByRole("heading", { level: 2 }).first()).toBeInViewport();
    await expect(pager.locator("[aria-current]")).toHaveCount(0);
    // Nur die Liste scrollt, nicht das Dokument.
    expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true);

    // Eine geöffnete Meldung behält die Seite, Blättern behält die geöffnete Meldung.
    await alle.getByRole("link", { name: /Max Beispiel/ }).click();
    await expect(page).toHaveURL(/\/posteingang\/alle\/[0-9a-f]{16}\?seite=2$/);
    await expect(cards).toHaveCount(23);
    await expectNoA11yViolations(page);
    await pager.getByRole("link", { name: "Erste Seite" }).click();
    await expect(page).toHaveURL(/\/posteingang\/alle\/[0-9a-f]{16}$/);
    await expect(cards).toHaveCount(100);
    await expect(
      page.getByRole("region", { name: "Lesebereich" }).getByRole("heading", { level: 2 }),
    ).toHaveText("Max Beispiel");
    await page.goBack();
    await expect(cards).toHaveCount(23);

    await page.getByRole("button", { name: "Alle als gelesen markieren" }).click();
    await expect(alle.getByText("123 PTR-Meldungen, davon 0 ungelesen")).toBeVisible();
    await page.goto(`${dashboard.url}/posteingang/neu?seite=2`);
    await expect(page.getByText("Keine ungelesenen PTR-Meldungen.")).toBeVisible();
  } finally {
    await dashboard.stop();
  }
});

test.describe("schmale Ansicht", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("Liste und Lesebereich stehen nacheinander", async ({ page }) => {
    await page.goto("/posteingang/neu");
    await expect(page.getByRole("region", { name: "Lesebereich" })).toBeHidden();
    await page.getByRole("link", { name: /Max Beispiel/ }).click();

    await expect(page.getByRole("region", { name: "Neu" })).toBeHidden();
    const pane = page.getByRole("region", { name: "Lesebereich" });
    await expect(pane.getByRole("heading", { level: 2 })).toHaveText("Max Beispiel");
    await expectNoA11yViolations(page);

    await pane.getByRole("link", { name: "← Zur Liste" }).press("Enter");
    await expect(page.getByRole("region", { name: "Neu" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Neu" })).toBeFocused();
  });
});
