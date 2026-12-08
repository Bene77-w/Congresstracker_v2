// Vertrag der Kurs-Schnittstelle am FMP-Adapter: Die Methoden hängen nicht voneinander ab. Der Job ruft
// immer erst `replay` und dann `fetchChanges` auf; dass `fetchChanges` auch ohne vorheriges Abspielen
// richtig nachlädt, ist nur hier prüfbar (Decision.md, #49).
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { createProblemLog } from "../../entry-check.ts";
import { createFakeFmp, createTestClock } from "../../testing.ts";
import { fmpSource } from "./index.ts";

test("die Tickerwechsel kommen einmal mit limit, auch ohne vorheriges Abspielen der Rohdaten", async () => {
  const dataRoot = mkdtempSync(join(tmpdir(), "ct-fmp-kurse-"));
  const clock = createTestClock("2026-12-04T06:00:00Z");
  const fmp = createFakeFmp({
    "symbol-change": () => [{ date: "2026-06-01", companyName: "Newco", oldSymbol: "OLD", newSymbol: "NEW" }],
  });
  const prices = () => fmpSource(() => fmp).open({ dataRoot, clock }).kurse;

  const first = await prices()?.fetchChanges("2026-12-04T06-00-00.000Z-taeglich", createProblemLog());
  expect(first?.flatMap((d) => d.wechsel)).toEqual([{ alt: "OLD", neu: "NEW", datum: "2026-06-01" }]);
  expect(fmp.calls).toEqual(["symbol-change?limit=2000"]);

  fmp.calls.length = 0;
  clock.set("2026-12-05T06:00:00Z");
  await prices()?.fetchChanges("2026-12-05T06-00-00.000Z-taeglich", createProblemLog());
  expect(fmp.calls).toEqual(["symbol-change?"]);
});
