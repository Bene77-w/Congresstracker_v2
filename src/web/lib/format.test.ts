import { expect, test } from "vitest";
import { formatDay } from "./format.ts";

test("formatDay zeigt gültige Kalenderdaten deutsch, anderen Text unverändert", () => {
  expect(formatDay("2026-02-28")).toBe("28.02.2026");
  expect(formatDay("2026-02-30")).toBe("2026-02-30");
  expect(formatDay("bald")).toBe("bald");
});
