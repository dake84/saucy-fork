/**
 * Runs the integration test: a Convex backend of its own on this machine, with
 * test recipes, both apps built and hosted on it, then Playwright.
 * It needs no account and no key. Arguments go to `playwright test`.
 */
import { spawn, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { linkExternalPackages } from "../packages/backend/linkExternal.mjs";

const e2e = import.meta.dirname;
const root = dirname(e2e);
const work = join(root, ".e2e");
// A copy of the backend: the CLI writes the deployment it uses into
// .env.local, and packages/backend may name a real one there.
const backend = join(work, "backend");
rmSync(backend, { recursive: true, force: true });
mkdirSync(join(work, "home"), { recursive: true });
for (const name of ["convex", "convex.json", "package.json"]) {
  cpSync(join(root, "packages/backend", name), join(backend, name), {
    recursive: true,
  });
}
linkExternalPackages(backend);

const env = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !/^(CONVEX|VITE)_/.test(key)),
);
const convexEnv = {
  ...env,
  // Without the home directory, the CLI knows nothing of a login here.
  HOME: join(work, "home"),
  CONVEX_AGENT_MODE: "anonymous",
  // These win over the .env.local of a developer. The client id is made up:
  // signed out, neither app asks WorkOS for anything.
  VITE_WORKOS_CLIENT_ID: "client_e2e",
  VITE_WORKOS_REDIRECT_URI: "",
  VITE_CONVEX_SITE_URL: "",
};

const require = createRequire(import.meta.url);
const bin = (name, file) =>
  join(dirname(require.resolve(`${name}/package.json`)), file);
const convex = bin("convex", "bin/main.js");
const playwright = bin("@playwright/test", "cli.js");
const hosting = join(
  root,
  "node_modules/@convex-dev/static-hosting/dist/cli/index.js",
);

function run(args, options = {}) {
  const { status } = spawnSync(process.execPath, args, {
    cwd: backend,
    env: convexEnv,
    stdio: "inherit",
    ...options,
  });
  if (status !== 0) throw new Error(`Failed: ${args.join(" ")}`);
}

/** The backend only runs as long as `convex dev` does. */
function startBackend() {
  const dev = spawn(
    process.execPath,
    [convex, "dev", "--typecheck=disable", "--codegen=disable"],
    { cwd: backend, env: convexEnv, detached: true },
  );
  const ready = new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error("The Convex backend did not get ready")),
      180_000,
    );
    const read = (chunk) => {
      process.stdout.write(chunk);
      if (String(chunk).includes("functions ready")) {
        clearTimeout(timeout);
        resolve();
      }
    };
    dev.stdout.on("data", read);
    dev.stderr.on("data", read);
    dev.on("exit", () => {
      clearTimeout(timeout);
      reject(new Error("The Convex backend stopped"));
    });
  });
  const stop = () => {
    // The whole group, with the backend process.
    try {
      process.kill(-dev.pid, "SIGINT");
    } catch {
      // Already gone.
    }
  };
  return { ready, stop };
}

let server;
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server?.stop();
    process.exit(1);
  });
}

try {
  run([playwright, "install", "chromium"], { env });
  run([convex, "init"]);
  run([convex, "env", "set", "WORKOS_CLIENT_ID", "none"]);
  server = startBackend();
  await server.ready;
  for (const [table, file] of [
    ["recipes", "recipes.jsonl"],
    ["tagNames", "tag-names.jsonl"],
  ]) {
    run([
      convex,
      "import",
      "--table",
      table,
      "--replace",
      "--yes",
      join(e2e, file),
    ]);
  }

  // Hosted as in production: the site at /, the kitchen app at /kitchen/.
  for (const app of ["site", "kitchen"]) {
    const dist = join(work, "dist", app);
    run([
      hosting,
      "upload",
      "--component",
      `${app}Hosting`,
      "--dist",
      dist,
      "--build-command",
      `cd "${root}" && npm run build -w @saucy-fork/${app} -- --outDir "${dist}" --emptyOutDir`,
    ]);
  }

  const siteUrl = /^CONVEX_SITE_URL=(\S+)/m.exec(
    readFileSync(join(backend, ".env.local"), "utf8"),
  )?.[1];
  if (!siteUrl) throw new Error("The backend has no site URL");
  run([playwright, "test", ...process.argv.slice(2)], {
    cwd: e2e,
    env: { ...env, E2E_BASE_URL: siteUrl },
  });
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  server?.stop();
}
