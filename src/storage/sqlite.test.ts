import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { openDatabase } from "./sqlite.ts";

test("eine schreibgeschützt geöffnete Datenbank weist Schreibzugriffe ab", () => {
  const file = join(mkdtempSync(join(tmpdir(), "ct-db-")), "test.sqlite");
  const db = openDatabase(file);
  db.exec("CREATE TABLE t (x INTEGER)");
  db.close();

  const readOnly = openDatabase(file, { readOnly: true });
  expect(() => readOnly.exec("INSERT INTO t VALUES (1)")).toThrow(/readonly/i);
  readOnly.close();
});
