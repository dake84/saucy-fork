/**
 * Copies the published recipes of one deployment into another:
 * `npm run copy:recipes -w @saucy-fork/backend -- --from <deployment> --to <deployment>`
 * Without `--confirm` it changes nothing and says how much it would change.
 * See convex/recipeCopy.ts for what is copied.
 */
import { execFile } from "node:child_process";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { parseArgs, promisify } from "node:util";

const convexCli = join(
  dirname(createRequire(import.meta.url).resolve("convex/package.json")),
  "bin/main.js",
);

/**
 * Runs a function of a deployment with the Convex CLI and its login.
 *
 * @param {string} deployment
 * @param {string} name
 * @param {Record<string, unknown>} args
 * @returns {Promise<any>}
 */
async function convexRun(deployment, name, args) {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [
      convexCli,
      "run",
      name,
      JSON.stringify(args),
      "--deployment",
      deployment,
      "--typecheck",
      "disable",
      "--codegen",
      "disable",
    ],
    { cwd: import.meta.dirname, maxBuffer: 64 * 1024 * 1024 },
  );
  return stdout.trim() ? JSON.parse(stdout) : null;
}

/**
 * Downloads the published file of a photo and attaches it at the target, the
 * way every photo is stored. It stays in memory.
 *
 * @param {object} options
 * @param {string} options.to
 * @param {string} options.recipeId
 * @param {{ id: string, url: string, isAi: boolean, isEdit: boolean }} options.photo
 * @param {typeof convexRun} options.run
 * @param {typeof fetch} options.fetch
 */
async function copyPhoto({ to, recipeId, photo, run, fetch }) {
  const download = await fetch(photo.url);
  if (!download.ok) throw new Error(`Download failed: ${download.status}`);
  const file = await download.blob();
  const url = await run(to, "recipes:generateImageUploadUrl", {});
  const upload = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": file.type || "image/webp" },
    body: file,
  });
  if (!upload.ok) throw new Error(`Upload failed: ${upload.status}`);
  const { storageId } = await upload.json();
  await run(to, "dishImages:attach", {
    recipeId,
    imageId: storageId,
    isAi: photo.isAi,
    isEdit: photo.isEdit,
    copiedImage: photo.id,
  });
}

/**
 * @param {object} options
 * @param {string} options.from
 * @param {string} options.to
 * @param {boolean} [options.confirm] Write. Without it, only count.
 * @param {typeof convexRun} [options.run]
 * @param {typeof fetch} [options.fetch]
 */
export async function copyRecipes({
  from,
  to,
  confirm = false,
  run = convexRun,
  fetch = globalThis.fetch,
}) {
  const found = [];
  let cursor = null;
  for (;;) {
    const page = await run(from, "recipeCopy:list", { cursor });
    found.push(...page.recipes);
    if (page.isDone) break;
    cursor = page.cursor;
  }
  // Dishes before their versions.
  found.sort((a, b) => Number(!!a.parentOrigin) - Number(!!b.parentOrigin));

  const counts = {
    create: 0,
    update: 0,
    unchanged: 0,
    add: 0,
    replace: 0,
    failed: 0,
  };
  // All are compared before the first is saved, so that a run with and one
  // without confirmation count the same. Saving one recipe can change others,
  // through an entry of the ingredient database they share.
  const planned = [];
  for (const { photo, ...recipe } of found) {
    const copy = photo
      ? {
          ...recipe,
          photo: { id: photo.id, isAi: photo.isAi, isEdit: photo.isEdit },
        }
      : recipe;
    const plan = await run(to, "recipeCopy:compare", { recipe: copy });
    planned.push({ copy, photo, plan });
  }
  for (const { copy, photo, plan } of planned) {
    counts[plan.action]++;
    if (confirm && (plan.action !== "unchanged" || plan.photo)) {
      const { recipeId } = await run(to, "recipeCopy:save", { recipe: copy });
      if (!plan.photo) continue;
      try {
        await copyPhoto({ to, recipeId, photo, run, fetch });
      } catch (error) {
        console.error(`Photo of recipe ${copy.origin} failed`, error);
        counts.failed++;
        continue;
      }
    }
    if (plan.photo) counts[plan.photo]++;
  }
  return counts;
}

/** @param {Awaited<ReturnType<typeof copyRecipes>>} counts */
export function report(counts, confirm = false) {
  const { create, update, unchanged, add, replace, failed } = counts;
  const lines = confirm
    ? [
        `Recipes: ${create} created, ${update} updated, ${unchanged} unchanged.`,
        `Photos: ${add} added, ${replace} replaced, ${failed} failed.`,
      ]
    : [
        `Recipes: ${create} to create, ${update} to update, ${unchanged} unchanged.`,
        `Photos: ${add} to add, ${replace} to replace.`,
        "Nothing was changed. Add --confirm to copy.",
      ];
  return lines.join("\n");
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      from: { type: "string" },
      to: { type: "string" },
      confirm: { type: "boolean", default: false },
    },
  });
  const { from, to, confirm } = values;
  if (!from || !to || from === to) {
    console.error(
      "Usage: copyRecipes.mjs --from <deployment> --to <deployment> [--confirm]\nBoth are needed and must differ.",
    );
    process.exit(1);
  }
  const counts = await copyRecipes({ from, to, confirm });
  console.log(report(counts, confirm));
  if (counts.failed > 0) process.exit(1);
}
