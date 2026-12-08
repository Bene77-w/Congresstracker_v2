import { expect, expectNoA11yViolations, test } from "./fixtures.ts";

test("die Trade-Seite aus dem Lesebereich zeigt Kurschart, Rendite gegen ^GSPC und die weiteren Trades", async ({
  page,
}) => {
  await page.goto("/posteingang/alle");
  await page.getByRole("link", { name: /Erika Muster/ }).click();
  await page.getByRole("region", { name: "Lesebereich" }).getByRole("link", { name: "ACME" }).first().click();

  await expect(page).toHaveURL(/\/trades\/[0-9a-f]{16}$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("ACME · Acme Corp");
  await expect(page.getByRole("link", { name: /Meldung als PDF/ })).toHaveAttribute(
    "href",
    "https://example.org/house/ptr/9001.pdf",
  );
  await expect(page.getByRole("img", { name: /Kursverlauf von ACME und S&P 500/ })).toHaveAccessibleName(
    /Markiert: Handelsdatum 02\.11\.2026, Meldedatum 01\.12\.2026/,
  );

  const returns = page.getByRole("table", { name: /Rendite ab Schlusskurs vom 02\.11\.2026/ });
  await expect(returns.getByRole("row")).toHaveText([
    /Zeitraum.*ACME.*S&P 500.*Differenz/,
    /30 Tage.*bis 02\.12\.2026.*\+10,0\s%.*\+5,0\s%.*\+5,0\sPp\./,
    /90 Tage.*noch nicht erreicht/,
    /180 Tage.*noch nicht erreicht/,
    /Bis zum letzten Kurs.*bis 03\.12\.2026.*\+10,0\s%.*\+5,0\s%.*\+5,0\sPp\./,
  ]);
  // Am Handelstag 2026-11-02 war Erika Muster einfaches Mitglied in Agriculture (Vorsitz erst ab dem
  // 2026-11-15) und Vorsitzende des Unterausschusses.
  await expect(
    page.getByRole("region", { name: "Ausschüsse und Rollen am Handelsdatum" }).getByRole("listitem"),
  ).toHaveText([
    "House Committee on Agriculture · Committee Member, Mehrheit, Rang 2",
    "Forestry and Horticulture · Subcommittee Chair („Chairwoman“), Mehrheit, Rang 1",
  ]);
  const others = page.getByRole("table", { name: "Weitere Trades dieser PTR-Meldung" });
  await expect(others.getByRole("row")).toHaveCount(3); // Kopfzeile, das zweite Lot, der Verkauf
  // Alle Felder: einheitliche Werte, darunter der Originaltext der Quelle.
  const fields = page.getByRole("region", { name: "Alle Felder" });
  await expect(fields.getByRole("definition")).toContainText([
    "ACME",
    "Acme Corp",
    "Aktielaut Quelle: Stock",
    "Kauflaut Quelle: Purchase",
    /^1\.001\s\$ – 15\.000\s\$laut Quelle: \$1,001 - \$15,000$/,
    "ohne Angabelaut Quelle: leer",
  ]);
  await expect(fields).toContainText("Kapitalertrag über 200 $nein");
  await expectNoA11yViolations(page);

  await page.getByRole("link", { name: "Erika Muster" }).click();
  await expect(page).toHaveURL("/abgeordnete/X000001");
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("ACME · Acme Corp");
});

test("per Direktlink: ohne Symbol und bei Anleihen ein Hinweis statt eines Charts", async ({ page }) => {
  await page.goto("/posteingang/alle");
  await page.getByRole("link", { name: /Lena Probe/ }).click();
  await page.getByRole("link", { name: "ohne Symbol" }).click();
  const url = page.url();

  const fresh = await page.context().newPage();
  await fresh.goto(url);
  await expect(fresh.getByRole("heading", { level: 1 })).toHaveText(
    "ohne Symbol · US Treasury Note 4.25% 2030",
  );
  await expect(fresh.getByText("Trade ohne Symbol: Es gibt keine Kurse.")).toBeVisible();
  await expect(fresh.getByRole("img", { name: /Kursverlauf/ })).toHaveCount(0);
  await expect(fresh.getByText("Erfundener Kommentar")).toBeVisible();
  await expect(fresh.getByText("nicht zugeordnet")).toBeVisible();
  await expect(
    fresh.getByText("Ohne zugeordnetes Profil sind keine Mitgliedschaften bekannt."),
  ).toBeVisible();
  await expectNoA11yViolations(fresh);

  await fresh.getByRole("link", { name: "PTR-Meldung im Posteingang" }).click();
  await expect(
    fresh.getByRole("region", { name: "Lesebereich" }).getByRole("heading", { level: 2 }),
  ).toHaveText("Lena Probe");
});

test("liefert FMP keine Kurse, steht ein Hinweis statt des Charts", async ({ page }) => {
  await page.goto("/posteingang/alle");
  await page.getByRole("link", { name: /Erika Muster/ }).click();
  await page.getByRole("link", { name: "GLBX", exact: true }).click();
  await expect(page.getByText("Für GLBX liefert FMP keine Kurse.")).toBeVisible();
});

test.describe("schmale Ansicht", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("die Trade-Seite scrollt nicht seitlich und bleibt zugänglich", async ({ page }) => {
    await page.goto("/posteingang/alle");
    await page.getByRole("link", { name: /Max Beispiel/ }).click();
    await page.getByRole("link", { name: "INIT", exact: true }).click();
    await expect(page.getByRole("img", { name: /Kursverlauf von INIT/ })).toBeVisible();
    await expect(
      page
        .getByRole("table", { name: /Rendite/ })
        .getByRole("row")
        .nth(1),
    ).toContainText("-10,0 %");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await expectNoA11yViolations(page);
  });
});
