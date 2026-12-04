import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startDashboard } from "./dashboard.ts";
import { expect, expectNoA11yViolations, test } from "./fixtures.ts";

test("„Meldungen“ zeigt Probleme der Lieferung wie der Posteingang, gelesen heißt erledigt", async ({
  page,
}) => {
  const dashboard = await startDashboard(mkdtempSync(join(tmpdir(), "ct-e2e-meldungen-")), 4182);
  try {
    await page.goto(`${dashboard.url}/meldungen`);
    const ungelesen = page.getByRole("region", { name: /Ungelesen/ });
    await expect(ungelesen.getByRole("link")).toHaveText([
      /Neues Feld „erfundenesFeld“ von senate-latest/, // später abgerufen, steht oben
      /Nicht zugeordnet: Lena Probe/, // Trade ohne Profil
      /Fehlerhafte Zeile von house-latest/,
    ]);
    await expectNoA11yViolations(page);

    await ungelesen.getByRole("link", { name: /Fehlerhafte Zeile/ }).press("Enter");
    const pane = page.getByRole("region", { name: "Lesebereich" });
    await expect(pane.getByRole("heading", { level: 2 })).toBeFocused();
    await expect(pane.getByText("disclosureDate:")).toBeVisible();
    await pane.getByRole("button", { name: "Als gelesen markieren" }).press("Enter");

    await expect(
      page
        .getByRole("region", { name: /Erledigt/ })
        .getByRole("link", { name: /Fehlerhafte Zeile.* gelesen/ }),
    ).toBeVisible();
    await page.reload();
    await expect(ungelesen.getByRole("link")).toHaveCount(2);
  } finally {
    await dashboard.stop();
  }
});

test("nach 168 Stunden ohne vollständigen Abruf ist die Anzeige auf jeder Seite rot, mit Meldung", async ({
  page,
}) => {
  const dashboard = await startDashboard(mkdtempSync(join(tmpdir(), "ct-e2e-rot-")), 4183, {
    E2E_NOW: "2026-12-11T08:00:00Z",
  });
  try {
    await page.goto(`${dashboard.url}/trades`);
    await expect(page.getByText("– älter als 168 Stunden")).toBeVisible();
    await page.goto(`${dashboard.url}/meldungen`);
    await expect(page.getByText("– älter als 168 Stunden")).toBeVisible();
    await expect(page.getByRole("link", { name: /älter als 168 Stunden ungelesen/ })).toBeVisible();
    await expectNoA11yViolations(page);
  } finally {
    await dashboard.stop();
  }
});
