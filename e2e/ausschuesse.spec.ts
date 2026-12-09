import { expect, expectNoA11yViolations, test } from "./fixtures.ts";

test("„Ausschüsse“ listet alle Ausschüsse nach Kammer mit Unterausschüssen", async ({ page }) => {
  await page.goto("/ausschuesse");
  await expect(page.getByRole("main").getByRole("heading", { level: 2 })).toHaveText([
    "House",
    "Senate",
    "Joint",
  ]);
  const house = page.getByRole("region", { name: "House" });
  await expect(house.getByRole("listitem")).toHaveText([
    /House Committee on Agriculture · 1 Mitglied.*Forestry and Horticulture · 1 Mitglied/s,
    /Forestry and Horticulture/,
  ]);
  await expectNoA11yViolations(page);
});

test("die Ausschuss-Seite zeigt Unterausschüsse, Mitglieder mit Rolle und Zeitraum und deren Trades", async ({
  page,
}) => {
  await page.goto("/ausschuesse");
  await page.getByRole("link", { name: "House Committee on Agriculture" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("House Committee on Agriculture");
  await expect(page).toHaveURL(/\/ausschuesse\/119(:|%3A)HSAG$/);

  await expect(page.getByRole("table", { name: "Aktuelle Mitglieder" }).getByRole("row")).toHaveText([
    /Name/,
    /Erika Muster.*Democrat.*Committee Chair.*„Chairwoman“.*Mehrheit.*1.*15\.11\.2026.*heute/,
  ]);
  await expect(page.getByRole("table", { name: "Frühere Mitgliedschaften" }).getByRole("row")).toHaveText([
    /Name/,
    // Eingetragen am 25. Januar im Übernahme-Stand: Es gilt der Kongressbeginn.
    /Hanna Frueher.*Committee Ranking Member.*Minderheit.*03\.01\.2025.*10\.07\.2025/,
    /Erika Muster.*Committee Member.*03\.01\.2025.*15\.11\.2026/,
  ]);
  const trades = page.getByRole("table", { name: "Trades der Mitglieder während ihrer Mitgliedschaft" });
  await expect(trades.getByRole("row")).toHaveCount(4); // Kopfzeile und Erika Musters drei Trades
  await expectNoA11yViolations(page);

  await page.getByRole("link", { name: "Forestry and Horticulture" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Forestry and Horticulture");
  await expect(page.getByRole("table", { name: "Aktuelle Mitglieder" })).toContainText("Subcommittee Chair");
  await expect(page.getByRole("table", { name: "Frühere Mitgliedschaften" })).toContainText(
    /Subcommittee Chair.*Korrektur.*Vorsitz laut Ausschuss-Website.*01\.06\.2025.*10\.07\.2025/,
  );
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("House Committee on Agriculture");
});

test("das Profil zeigt den Zeitstrahl der Mitgliedschaften mit Rollenwechsel und Korrektur", async ({
  page,
}) => {
  await page.goto("/abgeordnete/X000001");
  const timeline = page.getByRole("region", { name: "Ausschüsse und Rollen seit dem 119. Kongress" });
  await expect(timeline.getByRole("link", { name: /Committee|Forestry/ })).toHaveText([
    "House Committee on Agriculture",
    "Forestry and Horticulture",
  ]);
  await expect(
    timeline.getByText(/15\.11\.2026 bis heute: Committee Chair \(„Chairwoman“\).*Rollenwechsel/),
  ).toBeVisible();
  const corrected = timeline.getByRole("listitem").filter({ hasText: /^01\.06\.2025 bis 10\.07\.2025/ });
  await expect(corrected).toContainText(/Subcommittee Chair.*Korrektur.*Vorsitz laut Ausschuss-Website/);
  await expect(corrected.getByRole("link", { name: /Beleg/ })).toHaveAttribute(
    "href",
    "https://example.org/forestry-vorsitz",
  );
  await expectNoA11yViolations(page);

  await timeline.getByRole("link", { name: "Forestry and Horticulture" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Forestry and Horticulture");
});
