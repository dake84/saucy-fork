# Hackathon log

- **Project:** Saucy Fork
- **Event:** Build Break
- **What it does:** An AI cookbook where you talk to a recipe hands-free while cooking, with published recipes listed on a public site.
- **Live app:** not deployed
- **Repo:** https://github.com/dake84/saucy-fork
- **Frontend:** not deployed
- **Convex deployment:** not deployed
- **Components:** none
- **Partner stack:** convex, assemblyai
- **Convex features:** schema, tables, indexes, queries, HTTP actions
- **Auth:** none
- **AI models:** claude-opus-5-6, assemblyai-stt-3-7-realtime-agent, assemblyai-tts-1-1
- **Started:** 2026-12-30T18:43:32Z
- **Last updated:** 2026-12-31T00:56:18Z

## Partner evidence

- **Convex:** recipe schema, public recipe query, HTTP actions for chat and speech tokens (`packages/backend/convex/schema.ts`, `packages/backend/convex/recipes.ts`, `packages/backend/convex/http.ts`)
- **AssemblyAI:** streaming speech-to-text and text-to-speech in cook mode, using short-lived tokens issued by Convex (`apps/kitchen/src/voice/listen.ts`, `apps/kitchen/src/voice/speaker.ts`, `packages/backend/convex/http.ts`)

## Log

### 2026-12-30 - 46b3256
Built a voice cooking prototype on a fixed sample recipe: speak or type, hear Claude
answer sentence by sentence, change steps, start timers and take notes for the session.
Added a recipe schema and a Next.js site that lists published recipes. Paid endpoints
sit behind a passcode until real login exists, and chat inputs are size-bounded
(`apps/kitchen/src/CookMode.tsx`, `packages/backend/convex/cook.ts`,
`packages/backend/convex/http.ts`, `apps/site/app/page.tsx`).

### 2026-12-31 - working tree
Added CI for pull requests: typecheck, lint, build, and backend tests for the apps,
plus a separate build of the spec page. The spec page is set up to publish to GitHub
Pages from main (`.github/workflows/ci.yml`, `.github/workflows/pages.yml`, `spec/src/App.tsx`).
