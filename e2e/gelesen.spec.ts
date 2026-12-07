import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startDashboard } from "./dashboard.ts";
import { expect, expectNoA11yViolations, test } from "./fixtures.ts";

test("„gelesen“ lässt sich per Tastatur setzen und übersteht einen Neustart des Dashboards", async ({
  page,
}) => {
  const dataRoot = mkdtempSync(join(tmpdir(), "ct-e2e-gelesen-"));
  let dashboard = await startDashboard(dataRoot, 4180);
  const neu = page.getByRole("region", { name: "Neu" });
  try {
    await page.goto(`${dashboard.url}/posteingang/neu`);
    await neu.getByRole("link", { name: /Max Beispiel/ }).press("Enter");
    // Die Anzeige wechselt optimistisch; vor dem Neustart muss der Server gespeichert haben.
    const saved = page.waitForResponse(
      (r) => r.url().includes("/api/gelesen/") && r.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Als gelesen markieren", exact: true }).press("Enter");
    expect((await saved).ok()).toBe(true);
    await expect(page.getByRole("button", { name: "Als ungelesen markieren" })).toBeVisible();
    await expect(neu.getByRole("link", { name: /Max Beispiel/ })).toHaveCount(0);

    await dashboard.stop();
    dashboard = await startDashboard(dataRoot, 4180);

    await page.goto(`${dashboard.url}/posteingang/neu`);
    await expect(neu.getByRole("link", { name: /Erika Muster/ })).toBeVisible();
    await expect(neu.getByRole("link", { name: /Max Beispiel/ })).toHaveCount(0);

    await page.goto(`${dashboard.url}/posteingang/alle`);
    const alle = page.getByRole("region", { name: "Alle Meldungen" });
    await expect(alle.getByRole("link", { name: /Max Beispiel gelesen/ })).toBeVisible();
    await expect(alle.getByRole("link", { name: /Erika Muster ungelesen/ })).toBeVisible();
    await expectNoA11yViolations(page);

    await page.getByRole("button", { name: "Alle als gelesen markieren" }).press("Enter");
    await expect(alle.getByRole("link", { name: /ungelesen/ })).toHaveCount(0);
    await page.goto(`${dashboard.url}/posteingang/neu`);
    await expect(neu.getByText("Keine ungelesenen PTR-Meldungen.")).toBeVisible();
  } finally {
    await dashboard.stop();
  }
});
