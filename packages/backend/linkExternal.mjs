/**
 * The Convex CLI leaves a package of `node.externalPackages` (convex.json) out
 * of the bundle only if it finds it in `node_modules` right beside package.json.
 * npm puts it in the root's, so without a link there sharp would be bundled
 * without its native binary and no push would work.
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { dirname, join } from "node:path";

const here = import.meta.dirname;

/** Links the external packages beside the `package.json` in `backend`. */
export function linkExternalPackages(backend = here) {
  const config = JSON.parse(readFileSync(join(here, "convex.json"), "utf8"));
  for (const name of config.node.externalPackages) {
    const installed = join(here, "../../node_modules", name);
    if (!existsSync(installed)) throw new Error(`${name} is not installed`);
    const link = join(backend, "node_modules", name);
    if (existsSync(link)) continue;
    // A link that leads nowhere does not exist, but is in the way.
    rmSync(link, { force: true });
    mkdirSync(dirname(link), { recursive: true });
    // A junction needs no special rights on Windows; elsewhere it is a symlink.
    symlinkSync(installed, link, "junction");
  }
}

if (import.meta.main) linkExternalPackages();
