import * as fs from "node:fs";
import * as path from "node:path";

/** Workstation-only modules (src/local/, not in the repository). None on a clean checkout. */
export function modulesLocaux(): any[] {
  const dossier = path.join(__dirname, "local");
  if (!fs.existsSync(dossier)) return [];
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("./local").MODULES_LOCAUX ?? [];
}
