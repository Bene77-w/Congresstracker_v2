import { expect, expectNoA11yViolations, test } from "./fixtures.ts";

test("„Abgeordnete“ listet alle Mitglieder ab dem 119. Kongress, auch ausgeschiedene ohne Trades", async ({
  page,
}) => {
  await page.goto("/abgeordnete");
  const rows = page.getByRole("table").getByRole("row");
  await expect(rows).toHaveText([
    /Name/,
    /Max Beispiel.*Republican.*Senate.*NY.*im Amt.*1/,
    /Hanna Frueher.*Republican.*House.*TX-4.*ausgeschieden.*0/,
    /Erika Muster.*Democrat.*House.*CA-1.*im Amt.*3/,
  ]);
  await expectNoA11yViolations(page);
});

test("ein Profil ist per Direktlink erreichbar, mit Trades, Links und Zurück", async ({ page }) => {
  await page.goto("/abgeordnete");
  await page.getByRole("link", { name: "Erika Muster" }).click();
  await expect(page).toHaveURL("/abgeordnete/X000001");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Erika Muster");
  await expect(page.getByRole("link", { name: /congress\.gov/ })).toHaveAttribute(
    "href",
    "https://www.congress.gov/member/erika-muster/X000001",
  );
  const trades = page.getByRole("table", { name: "Trades" });
  await expect(trades.getByRole("row")).toHaveCount(4);
  await expect(page.getByRole("table", { name: "Sektor-Aufteilung" }).getByRole("row")).toHaveText([
    /Sektor am Handelsdatum.*Trades.*Anteil/,
    /^Industrials2\s*67\s%$/,
    /^ohne Angabe1\s*33\s%$/,
  ]);
  await expectNoA11yViolations(page);

  await expect(trades.getByRole("link", { name: "Globex Inc (Wertpapier-Seite)" })).toHaveAttribute(
    "href",
    "/wertpapiere/GLBX",
  );
  await trades.getByRole("link", { name: "GLBX" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("GLBX · Globex Inc");
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Erika Muster");

  await page.goto("/abgeordnete/Y000002");
  await expect(page.getByText("Erfundene Führungsrolle")).toBeVisible();
});

test("vom Profil führt „weiter filtern“ zu den Trades der Person, gelesene eingeschlossen", async ({
  page,
}) => {
  await page.goto("/abgeordnete/X000001");
  await page.getByRole("link", { name: "Unter „Trades“ weiter filtern" }).click();
  await expect(page).toHaveURL(/\/trades\?status=alle&person=/);
  await expect(page.getByRole("group", { name: "Person" }).getByLabel(/Erika Muster/)).toBeChecked();
  await expect(page.getByRole("table", { name: "Trades" }).getByRole("row")).toHaveCount(4);
  await expectNoA11yViolations(page);
});

test("im Posteingang führt eine PTR-Meldung zum Profil, ohne Profil steht „nicht zugeordnet“", async ({
  page,
}) => {
  await page.goto("/posteingang/alle");
  await expect(page.getByRole("link", { name: /Lena Probe/ })).toContainText("nicht zugeordnet");
  await expect(page.getByRole("link", { name: /Erika Muster/ })).not.toContainText("nicht zugeordnet");

  await page.getByRole("link", { name: /Max Beispiel/ }).click();
  await page.getByRole("link", { name: "Profil von Max Beispiel" }).click();
  await expect(page).toHaveURL("/abgeordnete/Y000002");
  await page.goBack();
  await expect(
    page.getByRole("region", { name: "Lesebereich" }).getByRole("heading", { level: 2 }),
  ).toHaveText("Max Beispiel");
});
