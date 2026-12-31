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
kitchen app always needs a login:

```bash
npx convex env set WORKOS_CLIENT_ID none   # in packages/backend
```

### Accounts

The kitchen app, ratings and comments need [WorkOS AuthKit](https://workos.com/docs/authkit). Anyone can
create an account to rate and comment. Only the owner can use the kitchen app.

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
4. Set `OWNER_WORKOS_USER_ID` (`user_…`) in Convex to your own account. It alone opens the kitchen app,
   and it may delete any comment. Until it is set, the kitchen app is closed.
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

Once photos are in R2, keep the variables set: without them these photos are not shown, and they cannot
be replaced or deleted.

## Host on Convex

```bash
npm run upload:site -w @saucy-fork/backend
npm run upload:kitchen -w @saucy-fork/backend
```

The site is served at `https://<deployment>.convex.site/`, the kitchen app at `/kitchen/`.

GitHub Actions do this for staging after a merge and for production on a click, see
[AGENTS.md](./AGENTS.md#deploying).
