/**
 * Grenzen zwischen den Modulen (AGENTS.md, Spec #20):
 * - shared hängt von nichts ab und läuft auch im Browser (keine Node-Module),
 * - web nutzt nur shared,
 * - server und jobs nutzen shared und db, aber nicht einander,
 * - db kapselt SQLite und ist die einzige Stelle mit `node:sqlite`.
 */
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "shared-haengt-von-nichts-ab",
      severity: "error",
      from: { path: "^src/shared/" },
      to: { path: "^src/(web|server|jobs|db)/" },
    },
    {
      name: "shared-ohne-node-module",
      comment: "shared wird auch im Browser geladen.",
      severity: "error",
      from: { path: "^src/shared/", pathNot: "\\.test\\.ts$" },
      to: { dependencyTypes: ["core"] },
    },
    {
      name: "web-nur-mit-shared",
      severity: "error",
      from: { path: "^src/web/" },
      to: { path: "^src/(server|jobs|db)/" },
    },
    {
      name: "web-ohne-node-module",
      severity: "error",
      from: { path: "^src/web/", pathNot: "\\.test\\.tsx?$" },
      to: { dependencyTypes: ["core"] },
    },
    {
      name: "server-nicht-von-jobs",
      severity: "error",
      from: { path: "^src/server/" },
      to: { path: "^src/(jobs|web)/" },
    },
    {
      name: "jobs-nicht-von-server",
      severity: "error",
      from: { path: "^src/jobs/" },
      to: { path: "^src/(server|web)/" },
    },
    {
      name: "db-nur-mit-shared",
      severity: "error",
      from: { path: "^src/db/" },
      to: { path: "^src/(web|server|jobs)/" },
    },
    {
      name: "sqlite-nur-in-db",
      comment: "Kein Modul außer src/db spricht SQLite direkt an.",
      severity: "error",
      from: { pathNot: "^src/db/" },
      to: { path: "^(node:)?sqlite$" },
    },
    {
      name: "keine-zyklen",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    {
      name: "keine-unaufgeloesten-importe",
      severity: "error",
      from: {},
      to: { couldNotResolve: true },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.json" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default"],
    },
  },
};
