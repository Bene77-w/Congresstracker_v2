import { readConfig } from "../shared/config.ts";

const config = readConfig(process.env);
console.log(`Joblauf für Datenwurzel ${config.dataRoot}: noch keine Schritte.`);
