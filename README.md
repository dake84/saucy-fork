# Saucy Fork

Cook from what you have, fork your dishes, talk to your recipes hands-free.
Built for [Build Break](https://buildbreak.sh). See [SPEC.md](./SPEC.md) (German).

| Path               | What                                 |
| ------------------ | ------------------------------------ |
| `apps/kitchen`     | Cooking app (Vite + React)           |
| `apps/site`        | Recipe publishing platform (Next.js) |
| `packages/backend` | Convex schema and functions          |

## Develop

```bash
npm install
npm run dev -w @saucy-fork/backend   # first run: Convex login and setup
```

Then copy the deployment URL from `packages/backend/.env.local` into
`apps/kitchen/.env.local` (`VITE_CONVEX_URL`) and `apps/site/.env.local`
(`NEXT_PUBLIC_CONVEX_URL`), and run `npm run dev`.
