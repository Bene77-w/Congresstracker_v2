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

test("oben stehen der letzte vollständige Abruf und der laufende Image-Tag", async ({ page }) => {
  await page.goto("/trades");
  await expect(page.getByText("Letzter vollständiger Abruf: 04.12.2026, 07:00")).toBeVisible();
  await expect(page.getByText("Image: lokal")).toBeVisible();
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

  await trades.getByRole("link", { name: "GLBX" }).click();
  await expect(pane.getByRole("heading", { level: 2 })).toHaveText("GLBX · Globex Inc");
  await expect(pane.getByText("Sale (Full)")).toBeVisible();
  // Die Liste bleibt neben dem Lesebereich stehen.
  await expect(page.getByRole("region", { name: "Alle Meldungen" })).toBeVisible();

  await pane.getByRole("button", { name: "← Zurück" }).click();
  await expect(pane.getByRole("heading", { level: 2 })).toHaveText("Erika Muster");

  await page.goForward();
  await expect(pane.getByRole("heading", { level: 2 })).toHaveText("GLBX · Globex Inc");
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL("/posteingang/alle");
});

test("ein Trade im Lesebereich ist per Direktlink erreichbar", async ({ page }) => {
  await page.goto("/posteingang/neu");
  await page.getByRole("link", { name: /Lena Probe/ }).click();
  await page.getByRole("link", { name: "ohne Symbol" }).click();
  const url = page.url();

  const fresh = await page.context().newPage();
  await fresh.goto(url);
  const pane = fresh.getByRole("region", { name: "Lesebereich" });
  await expect(pane.getByRole("heading", { level: 2 })).toHaveText(
    "ohne Symbol · US Treasury Note 4.25% 2030",
  );
  await expect(pane.getByText("Erfundener Kommentar")).toBeVisible();
  await expect(pane.getByRole("button", { name: "← Zurück" })).toBeHidden();
  await pane.getByRole("link", { name: "PTR-Meldung Lena Probe" }).click();
  await expect(pane.getByRole("heading", { level: 2 })).toHaveText("Lena Probe");
});

test("die Liste ist per Tastatur bedienbar", async ({ page }) => {
  await page.goto("/posteingang/neu");
  const card = page.getByRole("link", { name: /Max Beispiel/ });
  await card.focus();
  await page.keyboard.press("Enter");
  const heading = page.getByRole("region", { name: "Lesebereich" }).getByRole("heading", { level: 2 });
  await expect(heading).toBeFocused();

  // Der geklickte Link verschwindet mit dem alten Inhalt; der Fokus geht an den neuen.
  await page.getByRole("link", { name: "INIT", exact: true }).press("Enter");
  await expect(heading).toBeFocused();
  await expect(heading).toContainText("INIT");
  await page.getByRole("button", { name: "← Zurück" }).press("Enter");
  await expect(heading).toHaveText("Max Beispiel");
  await expect(heading).toBeFocused();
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
