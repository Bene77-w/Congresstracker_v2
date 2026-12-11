// Testhilfen für die Lesekopie; nicht im Produktionscode (dependency-cruiser).
import { FAKE_SOURCES } from "../shared/testing.ts";
import type { ReadCopyContent } from "./read-copy.ts";

/** Inhalt einer leeren Lesekopie mit den heutigen Quellen; `fields` überschreibt einzelne Teile. */
export const readCopyContent = (fields: Partial<ReadCopyContent> = {}): ReadCopyContent => ({
  builtAt: "2026-12-04T06:05:00Z",
  sources: FAKE_SOURCES,
  trades: [],
  members: [],
  committees: [],
  memberships: [],
  problems: [],
  prices: { series: new Map(), changes: [] },
  classifications: new Map(),
  ...fields,
});
