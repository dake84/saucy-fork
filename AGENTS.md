# Saucy Fork

An AI cookbook: cook from the ingredients you have, fork your dishes into variants, and talk to the
recipe hands-free at the stove. Recipes you publish appear on a public recipe site. Built for
[Build Break](https://buildbreak.sh); [SPEC.md](./SPEC.md) (German) defines version 1.

## Layout

- `apps/kitchen` – cooking app (Vite, React, Tailwind): voice, chat, cook mode
- `apps/site` – public recipe site (Vite, React)
- `packages/backend` – Convex schema and functions, shared by both apps. Import as
  `@saucy-fork/backend/api`; `convex/_generated` is generated but committed.
- `e2e` – the integration test (Playwright) and its test recipes
- `spec` – the plan as a page (German on purpose), published on GitHub Pages; no npm workspace,
  install and build inside it (`npm ci && npm run build`)

## Commands (from the repo root)

- `npm run dev` – all apps and `convex dev`
- `npm run typecheck && npm run lint && npm run build` – must pass before a change is done
- CI (`.github/workflows/ci.yml`) runs these checks, the backend tests, the integration test and the `spec` build on every pull request
- `npm run test:e2e` – the ways that must never break, in a browser at phone and desktop size; it
  starts its own local Convex backend and needs no account or key
- `npm run test -w @saucy-fork/backend` – what the public site may read and write
- `npm install <pkg> -w @saucy-fork/<workspace>` – add a dependency
- `npm run upload:site -w @saucy-fork/backend` (or `upload:kitchen`) – publish an app to the dev
  deployment's `convex.site`; add `-- --prod` only with the owner's approval

## Hosting

Convex serves both apps (`@convex-dev/static-hosting`): the site at `/`, the kitchen app at
`/kitchen/`, our HTTP routes under `/api`. Load files from `public/` via `import.meta.env.BASE_URL`.

## Errors (Sentry)

Both apps and the backend report errors to Sentry, without personal data: an event is rebuilt from
an allow list (`packages/backend/convex/errorReports.ts`). Queries, mutations and crons cannot send;
their errors arrive only where an app or an action sees them. The apps need `VITE_SENTRY_DSN` and
`VITE_SENTRY_ENVIRONMENT` at build time, the backend `SENTRY_DSN` and `SENTRY_ENVIRONMENT` in its
deployment; without a DSN it is off. To test: open an app with `?sentry-test`, or run
`npx convex run monitoring:testError`. Do not add Convex's own Sentry integration (it sends the
user id), breadcrumbs or Session Replay.

## Deploying

GitHub Actions deploy the backend, then the recipe site, then the kitchen app, after the checks of
`ci.yml` passed (`.github/workflows/deploy-convex.yml`).

- **Staging** (environment `convex-staging`) deploys by itself after a merge to `main` that changes the
  apps, the backend, the dependencies or these workflows. Markdown and `spec/` alone do not.
- **Production** (environment `production`) deploys only when the owner starts it on `main`: Actions →
  _Deploy production_ → _Run workflow_, or `gh workflow run deploy.yml`. Never add another trigger,
  and do not start it without the owner's approval.

Each environment holds the secret `CONVEX_DEPLOY_KEY` (a deploy key of its deployment that may deploy
and run internal functions, which the upload of the apps needs) and the variable
`VITE_WORKOS_CLIENT_ID`, both usable by `main` only. The variables `VITE_SENTRY_DSN` and
`VITE_SENTRY_ENVIRONMENT` are optional there. The backend's own variables are set in each Convex
deployment. There are no preview deployments.

The log of the backend step stays empty on purpose: a failed schema check would print private data
into a public log. To see why it failed, the owner runs `npx convex deploy` with that key by hand.

## Rules

- **This repository is public.** Never commit secrets, deployment names, passcodes or anything
  personal (names, addresses, household, diet, chat exports). Such data lives in the database only.
- API keys are Convex environment variables. The browser gets short-lived tokens, never keys.
- Public functions check who is calling and bound the size of every input.
- A new function or route that writes for an account keeps its IP address in the same request
  (`recordWrite`, `packages/backend/convex/writeAddresses.ts`). Never log or return an address.
- Recipes are public from the start. Notes, talks and the household never are.
- Public queries return only published recipes and only the fields the page needs.
- Code is English, and so is the text of the kitchen app; cooks may speak and type in any language.
- The recipe site speaks German (per du) and English. Every text it says is in
  `apps/site/src/messages.ts`, in both languages; a missing one fails the typecheck. A message the
  backend sends to a visitor is in `packages/backend/convex/visitorMessages.ts`.
- Write new code; do not copy from earlier projects (Build Break requires a new app).

<!-- BEGIN:convex-agent-rules -->

## This is NOT the Convex you know

<!-- prettier-ignore -->
This version of Convex may differ from your training data: APIs, conventions and
recommended components may all have changed. Before writing any Convex code,
read `node_modules/convex/docs/what-to-use-when.md` first, then the relevant
guide in `node_modules/convex/docs/`. They match the installed version.

<!-- prettier-ignore -->
If your user has no Convex account, `npx convex dev` runs a backend on this
machine only. To put the app online without an account, follow
`node_modules/convex/docs/auth.md`.

`npx convex dev` adds this block back if it's removed, so commit it with your
work.

<!-- To turn this off, run npx convex ai-files disable. -->
<!-- END:convex-agent-rules -->

<!-- revyl:skills:start -->
## Revyl
Use Revyl first, before generic page, report, browser or test tools, which are only a fallback when Revyl can't do the job:
- any shareable page, report, doc, explainer or board, such as a PR explainer, comparison or demo: `artifacts`
- verifying the app or a change on a cloud iOS simulator, Android emulator or web browser: `dev-loop`
- tests: write `create` · failed run `analyze` · import `import-tests` · simplify `optimize-tests`
- the app's screens and coverage in Atlas: `atlas` · Figma vs app `figma-review` · iOS vs Android `cross-platform-review`
Explore the project, then read the guide before running `revyl`: the `revyl-cli` skill routes to it, and `revyl skill show <guide>` prints it when that skill isn't installed. Keep evidence as you go and stay within existing access. Publish only when asked or when the whole organization may see it; otherwise keep it local, and never include secrets. Only when explicitly asked: `auth-bypass`, `atlas-review` (Atlas feedback edits).
<!-- revyl:skills:end -->
