import { expect, expectNoA11yViolations, test } from "./fixtures.ts";

const pages = [
  { link: "Neu", path: "/posteingang/neu" },
  { link: "Alle Meldungen", path: "/posteingang/alle" },
  { link: "Meldungen", path: "/meldungen" },
  { link: "Trades", path: "/trades" },
  { link: "Gespeicherte Filter", path: "/filter" },
  { link: "Abgeordnete", path: "/abgeordnete" },
  { link: "Ausschüsse", path: "/ausschuesse" },
];

test("die Wurzel leitet auf den Posteingang", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL("/posteingang/neu");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Neu");
});

for (const { link, path } of pages) {
  test(`Seite „${link}“ ist per Direktlink erreichbar und barrierefrei`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(link);
    await expect(page).toHaveTitle(`${link} · Congresstracker`);
    const nav = page.getByRole("navigation", { name: "Hauptnavigation" });
    await expect(nav.getByRole("link", { name: link, exact: true })).toHaveAttribute("aria-current", "page");
    await expectNoA11yViolations(page);
  });
}

test("beim ersten Laden bleibt der Fokus oben, auch wenn die Seite erst lädt", async ({ page }) => {
  await page.goto("/abgeordnete/X000001");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Erika Muster");
  await expect(page.getByRole("heading", { level: 1 })).not.toBeFocused();
});

test("Navigation per Klick und Zurück stellt die vorige Seite wieder her", async ({ page }) => {
  await page.goto("/abgeordnete");
  const nav = page.getByRole("navigation", { name: "Hauptnavigation" });
  await nav.getByRole("link", { name: "Trades" }).click();
  await expect(page).toHaveURL("/trades");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Trades");

  await page.goBack();
  await expect(page).toHaveURL("/abgeordnete");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Abgeordnete");
});

test("unbekannte Seiten zeigen einen Hinweis statt eines leeren Bildschirms", async ({ page }) => {
  await page.goto("/gibt-es-nicht");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Seite nicht gefunden");
});

test("die Navigation ist per Tastatur bedienbar", async ({ page }) => {
  await page.goto("/posteingang/neu");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Zum Inhalt springen" })).toBeFocused();

  const ausschuesse = page
    .getByRole("navigation", { name: "Hauptnavigation" })
    .getByRole("link", { name: "Ausschüsse" });
  for (let i = 0; i < 20 && !(await ausschuesse.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press("Tab");
  }
  await expect(ausschuesse).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/ausschuesse");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
});

test.describe("schmale Ansicht", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("die Navigation klappt über ein Menü auf und wieder zu", async ({ page }) => {
    await page.goto("/posteingang/neu");
    const nav = page.getByRole("navigation", { name: "Hauptnavigation" });
    const menu = page.getByRole("button", { name: "Menü" });
    await expect(nav).toBeHidden();
    await expect(menu).toHaveAttribute("aria-expanded", "false");

    await menu.click();
    await expect(menu).toHaveAttribute("aria-expanded", "true");
    await nav.getByRole("link", { name: "Abgeordnete" }).click();

    await expect(page).toHaveURL("/abgeordnete");
    await expect(nav).toBeHidden();
    await expectNoA11yViolations(page);
  });

  test("der Inhalt scrollt nicht seitlich (Reflow)", async ({ page }) => {
    await page.goto("/trades");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
