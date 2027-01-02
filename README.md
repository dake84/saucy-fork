# Saucy Fork

Cook from what you have, fork your dishes, talk to your recipes hands-free.
Built for [Build Break](https://buildbreak.sh). See [SPEC.md](./SPEC.md) (German).

| Path               | What                              |
| ------------------ | --------------------------------- |
| `apps/kitchen`     | Cooking app (Vite + React)        |
| `apps/site`        | Public recipe site (Vite + React) |
| `packages/backend` | Convex schema and functions       |
| `e2e`              | Integration test (Playwright)     |

## Develop

```bash
npm install
npm run dev -w @saucy-fork/backend   # first run: Convex login and setup
```

Then copy from `packages/backend/.env.local`:

- `apps/site/.env.local`: `VITE_CONVEX_URL`
- `apps/kitchen/.env.local`: `VITE_CONVEX_URL`, and `VITE_CONVEX_SITE_URL` with `/api` appended

and run `npm run dev`.

The backend needs `WORKOS_CLIENT_ID`. Set it to `none` to run the recipe site without accounts. The
kitchen app needs a WorkOS client id, even to read recipes without signing in:

```bash
npx convex env set WORKOS_CLIENT_ID none   # in packages/backend
```

### Accounts

The kitchen app, ratings and comments need [WorkOS AuthKit](https://workos.com/docs/authkit). Anyone can
create an account to rate and comment. In the kitchen app, everyone can read and cook recipes. With an
account, others try voice and AI as a demo within daily limits (`packages/backend/convex/demoLimits.ts`);
what they save stays in their browser. Only the owner's notes, settings and running cooking are stored on the server, and
only the owner saves to the recipe site.

1. In WorkOS, add the redirect URI `<site>/callback`, the sign-out URI `<site>` and the site's origin
   (CORS), each for `http://localhost:3000` and the hosted site. Set the Initiate login URI to the
   hosted site's `/login`; invitations and password resets start there.
   For the kitchen app, add the redirect URIs `http://localhost:5173/` and `<site>/kitchen/`, and the
   origin `http://localhost:5173`.
2. Set `WORKOS_CLIENT_ID` in Convex, and the same value as `VITE_WORKOS_CLIENT_ID` in
   `apps/site/.env.local` and `apps/kitchen/.env.local`.
   Set `WORKOS_ISSUER` in Convex to the `issuer` shown at
   `https://api.workos.com/user_management/<client id>/.well-known/openid-configuration`.
3. Set `WORKOS_API_KEY` in Convex, or visitors cannot delete their accounts. Use a key of the same
   WorkOS environment with only the `users:write` scope.
4. Set `OWNER_WORKOS_USER_ID` (`user_…`) in Convex to your own account. It alone has the kitchen, and it may
   delete any comment. Every other account is a guest of the demo.
   Optional: `PREMIUM_WORKOS_USER_IDS` (comma-separated) names the accounts that get a dish photo from
   Nano Banana when GPT Image fails.
5. Brand the sign-in page with the images in `apps/site/branding` (light and dark) and the colors in
   `apps/site/DESIGN.md`.

### Photos on Cloudflare R2

Optional. Without it, dish photos are served from Convex storage and count against its data egress.

1. In Cloudflare R2, create two buckets per environment. Allow public access to one only (the
   "Public Development URL", `r2.dev`, or a custom domain). It gets the WebP copies the pages show.
   The other stays private and gets the raw photos.
2. Create an R2 API token with "Object Read & Write", limited to these two buckets.
3. Set all six in Convex (with only some of them set, adding a photo fails):

   | Variable               | Value                                                      |
   | ---------------------- | ---------------------------------------------------------- |
   | `R2_ENDPOINT`          | the S3 API address of the Cloudflare account               |
   | `R2_ACCESS_KEY_ID`     | from the API token                                         |
   | `R2_SECRET_ACCESS_KEY` | from the API token                                         |
   | `R2_PUBLIC_BUCKET`     | name of the public bucket                                  |
   | `R2_PRIVATE_BUCKET`    | name of the private bucket                                 |
   | `R2_PUBLIC_URL`        | address the public bucket is served from, changeable later |

4. Move the photos that are already in Convex, once. It is safe to run again, for example if it
   reports failed ones:

   ```bash
   npx convex run dishImages:migrateToR2   # in packages/backend
   ```

Generated photos carry a machine-readable AI note in each WebP copy. Copies made before that get it
with `npx convex run dishImages:addAiNotes` (in `packages/backend`, safe to run again), with or without R2.

Every file in R2 carries the id of its recipe as the metadata `recipe-id`, shown in the Cloudflare
dashboard. Files uploaded before that get it with `npx convex run dishImages:addRecipeIds`
(in `packages/backend`, safe to run again).

Once photos are in R2, keep the variables set: without them these photos are not shown, and they cannot
be replaced or deleted.

## Copy recipes to another deployment

Copies the published recipes of one deployment into another, for example from staging into
production: ingredients, translations, tags, times, source links, versions and the shown photo with its AI mark.
Drafts, notes, talks, cookings, household, accounts, ratings, comments, raw photos and the cook's own
source photos stay where they are.

Both deployments need a backend that has `recipeCopy.ts`, and your Convex login needs access to
both. Name the source and the target; there is no default:

```bash
npm run copy:recipes -w @saucy-fork/backend -- --from <deployment> --to <deployment>
```

This only says how many recipes and photos it would create or change. Add `--confirm` to copy. A
deployment is whatever `npx convex run --deployment` accepts.

It is safe to run again: a recipe copied before is updated, and nothing is deleted. So a recipe that
was unpublished or deleted at the source stays at the target, one you unpublished at the target stays
unpublished, and one you deleted there is created again. A photo you replaced at the target is kept.
Changes made to the text of a copy at the target are overwritten.

## Host on Convex

```bash
npm run upload:site -w @saucy-fork/backend
npm run upload:kitchen -w @saucy-fork/backend
```

The site is served at `https://<deployment>.convex.site/`, the kitchen app at `/kitchen/`.

GitHub Actions do this for staging after a merge and for production on a click, see
[AGENTS.md](./AGENTS.md#deploying).
