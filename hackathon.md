# Hackathon log

- **Project:** Saucy Fork
- **Event:** Build Break
- **What it does:** An AI cookbook where you talk to a recipe hands-free while cooking, with published recipes listed on a public site.
- **Live app:** not deployed
- **Repo:** https://github.com/dake84/saucy-fork
- **Frontend:** Convex static hosting
- **Convex deployment:** not deployed
- **Components:** @convex-dev/r2, @convex-dev/rate-limiter, @convex-dev/static-hosting
- **Partner stack:** convex, workos, firecrawl, treg, assemblyai, revyl, sentry
- **Convex features:** schema, tables, indexes, queries, realtime queries, paginated queries, mutations, optimistic updates, actions, Node.js actions, HTTP actions, internal functions, crons, scheduled functions, file storage, rate limiting
- **Auth:** WorkOS
- **AI models:** claude-haiku-5-5, gpt-image-2.5-flare-official (via treg), gemini-3-1-flash-image (via treg, premium fallback), assemblyai-stt-3-7-realtime-agent, assemblyai-tts-1-1
- **Started:** 2026-12-30T18:43:32Z
- **Last updated:** 2027-01-02T01:05:35Z

## Partner evidence

- **Convex:** schema, queries, mutations, actions, HTTP routes, a daily and an hourly cron (the hourly one deletes stored IP addresses after 30 days), file storage for dish photos (or Cloudflare R2 when its variables are set), an HTTP route where the cook uploads their own dish photo, a Node.js action that makes resized WebP copies of them, planner backend for the kitchen start page, daily limits for guests of the kitchen demo; live queries for the owner's own screens and running cooking, a scheduled expiry for the running cooking (`packages/backend/convex/liveCooking.ts`, `packages/backend/convex/liveMerge.ts`); a background translation action that Claude runs after a recipe is saved, and a copy script that moves published recipes between deployments through the Convex CLI, a GitHub Actions workflow runs `npx convex deploy`, build tooling (`packages/backend/convex/translate.ts`, `packages/backend/convex/translation.ts`, `packages/backend/convex/schema.ts`, `packages/backend/convex/http.ts`, `packages/backend/convex/convex.config.ts`, `packages/backend/convex/crons.ts`, `packages/backend/convex/writeAddresses.ts`, `packages/backend/convex/dishPhoto.ts`, `packages/backend/convex/dishImages.ts`, `packages/backend/convex/imageVariants.ts`, `packages/backend/convex/photoStore.ts`, `packages/backend/convex/kitchen.ts`, `packages/backend/convex/plan.ts`, `packages/backend/convex/recipeCopy.ts`, `packages/backend/copyRecipes.mjs`, `packages/backend/convex/owner.ts`, `apps/kitchen/src/useOwn.ts`, `.github/workflows/deploy-convex.yml`)
- **WorkOS:** visitor accounts on the recipe site, the owner's kitchen login, and guest sign-in to the kitchen demo, with Convex checking WorkOS access tokens (`packages/backend/convex/auth.config.ts`, `apps/site/src/AccountProvider.tsx`, `apps/kitchen/src/Login.tsx`)
- **Firecrawl:** reads the text of a web page behind a link pasted into "New recipe", including a TikTok or Instagram post's caption and transcript, which becomes a suggestion the cook can save; only the text is kept, and links are off without `FIRECRAWL_API_KEY` set (`packages/backend/convex/link.ts`, `packages/backend/convex/planning.ts`, `packages/backend/convex/http.ts`, `packages/backend/convex/convex.config.ts`)
- **Treg:** GPT Image 2.5 Flare product photos for dishes through treg.to (Nano Banana as fallback for premium cooks), generated in the background when a new dish is saved and by hand for older ones; nothing is generated without `TREG_TOKEN` set (`packages/backend/convex/dishPhoto.ts`, `packages/backend/convex/recipes.ts`, `packages/backend/convex/http.ts`)
- **AssemblyAI:** streaming speech-to-text and text-to-speech in cook mode, German or English by the recipe shown, using short-lived tokens issued by Convex (`apps/kitchen/src/voice/listen.ts`, `apps/kitchen/src/voice/speaker.ts`, `apps/kitchen/src/useViewerSpeech.ts`, `packages/backend/convex/speech.ts`, `packages/backend/convex/http.ts`)
- **Revyl:** build tooling, a proof-of-change run for pull requests labelled `revyl` or commented with `@revyl proof`, and the PR preview build (`.revyl/config.yaml`)
- **Sentry:** error reports from both apps and the backend, off until a DSN is set; the backend posts its events directly (`packages/backend/browser/monitoring.ts`, `packages/backend/convex/monitoring.ts`, `packages/backend/convex/errorReports.ts`, `packages/backend/package.json`)

## Log

### 2026-12-30 - 46b3256
Built a voice cooking prototype on a fixed sample recipe: speak or type, hear Claude
answer sentence by sentence, change steps, start timers and take notes for the session.
Added a recipe schema and a Next.js site that lists published recipes. Paid endpoints
sit behind a passcode until real login exists, and chat inputs are size-bounded
(`apps/kitchen/src/CookMode.tsx`, `packages/backend/convex/cook.ts`,
`packages/backend/convex/http.ts`, `apps/site/app/page.tsx`).

### 2026-12-30 - d51ecb9
Turned the recipe site into a Vite app on Convex with a public cookbook, recipe pages
and fork lineage. Added the cooking backend, saved transcripts that a daily cron
deletes, dish photos in file storage, and visitor ratings and comments behind WorkOS
sign-in. Cook mode was rebuilt with changes and a closing talk
(`packages/backend/convex/cook.ts`, `packages/backend/convex/crons.ts`,
`packages/backend/convex/dishPhoto.ts`, `packages/backend/convex/reviews.ts`,
`packages/backend/convex/lineage.ts`, `apps/site/src/AccountProvider.tsx`).

### 2026-12-31 - working tree
Added CI for pull requests: typecheck, lint, build, and backend tests for the apps,
plus a separate build of the spec page. The spec page is set up to publish to GitHub
Pages from main (`.github/workflows/ci.yml`, `.github/workflows/pages.yml`, `spec/src/App.tsx`).

### 2026-12-31 - beabe2f
The kitchen app opens only with the owner's WorkOS login, and the recipe site's visitor
accounts can delete their account. Fixed repeated saving, fork names and languages, and
kitchen state lost on save or reload. The CI commit beabe2f is the one logged above
(`packages/backend/convex/accounts.ts`, `packages/backend/convex/auth.config.ts`,
`apps/kitchen/src/Login.tsx`, `apps/kitchen/src/App.tsx`).

### 2026-12-31 - 5b08b88
The recipe site keeps its page and focus steady. Switching the language keeps the
current content on screen until the new one loads, and going back from a recipe
focuses the link that opened it at the same scroll position. The tag bar keeps its
height on first load, and the selected tag gets a frame in forced colors
(`apps/site/src/App.tsx`, `apps/site/src/RecipePage.tsx`, `apps/site/src/router.ts`,
`apps/site/src/useLatest.ts`).

### 2026-12-31 - 5766bbd
Added the kitchen start page: the cook's own dishes, a planner for the next cooking, and
dish suggestions that can be saved into the cookbook. Household settings (who eats, when,
what they like) are kept private, and Claude (`claude-opus-5-6`) reads the free text and
plans from it. A dish photo can be read for suggestions without being stored. Backend
adds tables for talks and households, minutes on recipes, and indexes by owner and recipe
(`packages/backend/convex/plan.ts`, `packages/backend/convex/planning.ts`,
`packages/backend/convex/household.ts`, `packages/backend/convex/kitchen.ts`,
`packages/backend/convex/schema.ts`, `apps/kitchen/src/home/StartScreen.tsx`).

### 2026-12-31 - feac457
Added a browser test for both apps, configured to run in CI on every pull request. It
opens the recipe site and the kitchen sign-in page at phone and desktop size and checks
for console errors, outside calls and sideways scrolling. It runs on a local Convex
backend, so it needs no account or key. The kitchen app's hosted base path now ends in a
slash so its files load (`e2e/run.mjs`, `e2e/tests/smoke.spec.ts`, `e2e/recipes.jsonl`,
`.github/workflows/ci.yml`, `apps/kitchen/vite.config.ts`).

### 2026-12-31 - 30e52ba
Added GitHub Actions workflows that deploy the backend, the recipe site and the kitchen
app to Convex. Each deploy runs the pull request checks first and refuses to start
without its deploy key and sign-in client id. Staging deploys after a merge to main that
changes the apps or backend; production starts only from a manual run. No deployment run
is shown in the repository yet (`.github/workflows/deploy-convex.yml`,
`.github/workflows/deploy-staging.yml`, `.github/workflows/deploy.yml`,
`.github/workflows/ci.yml`).

### 2026-12-31 - ee97cf8
The recipe site holds its layout at 200% text and on short phones held sideways. Column
counts follow the reader's text size instead of the window width, so large text gets
fewer columns and rows wrap. On short viewports the top bar and search field are slimmer,
and below 768px the tags sit as chips under the bar. The Kitchen link keeps its icon
below 640px (`apps/site/src/index.css`, `apps/site/src/App.tsx`,
`apps/site/src/RecipePage.tsx`, `apps/site/src/CookbookPage.tsx`,
`apps/site/src/Reviews.tsx`, `apps/site/src/AccountMenu.tsx`, `apps/site/DESIGN.md`).

### 2026-12-31 - f45d07c
Pinned ws and minimatch past known vulnerabilities with npm overrides in the root
`package.json`, and updated the lockfile to match. This is dependency maintenance only:
the commit changes the manifest and lockfile, not app source
(`package.json`, `package-lock.json`).

### 2026-12-31 - 17f936d
Dish photos are resized on the server into WebP copies at 480, 800 and 1200 px with
EXIF removed, and the recipe site picks one by srcset. The raw upload or generated file
and the cook's own source photo are kept in storage but never returned by a public query,
and they are removed with the image. Generating a photo now needs a recipe. Photos stored
before this stay hidden until `dishImages:backfill` has run once on each deployment
(`packages/backend/convex/dishImages.ts`, `packages/backend/convex/imageVariants.ts`,
`packages/backend/convex/schema.ts`, `apps/site/src/DishPhoto.tsx`).

### 2026-12-31 - 53b2e2b
The recipe site shows a timer of an hour or more in hours, such as "1 h 30 min" or "24 h",
and keeps minutes for shorter timers. One shared helper formats the timer badge, and the
design notes describe the rule (`apps/site/src/text.ts`, `apps/site/src/RecipePage.tsx`,
`apps/site/DESIGN.md`).

### 2026-12-31 - 57475c5
Dish photos can be kept in Cloudflare R2 instead of Convex storage. With all six R2
variables set in Convex, the WebP copies go to a public bucket that the recipe pages read,
and the raw and source photos go to a private bucket that no public query returns. Without
the variables, photos stay in Convex storage. Setup is in README.md. No R2 deployment is
shown in the repository yet, and photos already in R2 need those variables kept set
(`packages/backend/convex/photoStore.ts`, `packages/backend/convex/convex.config.ts`,
`packages/backend/convex/dishImages.ts`, `packages/backend/convex/site.ts`, `README.md`).

### 2026-12-31 - 984c702
Claude declines are handled instead of retried. A declined cook question is dropped from
the chat and answered with a fixed sentence, and a declined planner request shows a message
and is not sent again by itself. Every Claude call now names one model in one file,
`claude-haiku-5-5`, with the server-side fallback removed. Merged to main as PR #14
(`packages/backend/convex/model.ts`, `packages/backend/convex/cook.ts`,
`packages/backend/convex/plan.ts`, `packages/backend/convex/http.ts`,
`apps/kitchen/src/cook/useConversation.ts`, `apps/kitchen/src/home/usePlanner.ts`).

### 2026-12-31 - b65e47d
Every WebP copy of a generated dish photo now carries a machine-readable AI note in its
XMP metadata: IPTC digital source type "trainedAlgorithmicMedia", credit "Saucy Fork". A
picture made from the cook's own photo says "compositeWithTrainedAlgorithmicMedia", and
an own photo gets no note. The raw files are still never served. Copies made before this
get the note from `dishImages:addAiNotes`, which the README says to run once per deployment
(`packages/backend/convex/imageVariants.ts`, `packages/backend/convex/dishImages.ts`,
`packages/backend/convex/recipes.ts`, `packages/backend/convex/dishImages.test.ts`, `README.md`).
Tests are in the repository; this change has not run against a deployment yet.

### 2026-12-31 - 27cfd2a
The recipe lookup for the test cook account now answers a draft the same way as a recipe
that does not exist, so that account sees only published recipes in its cook sessions.
Owners still open their own drafts. Two backend tests cover both cases; they are in the
repository, and no run of them is shown for this entry
(`packages/backend/convex/http.ts`, `packages/backend/convex/recipes.ts`,
`packages/backend/convex/kitchenLimits.test.ts`).

### 2026-12-31 - ddcc789
Added a script that copies the published recipes of one Convex deployment into another:
ingredients, translations, tags, times, versions and the shown photo with its AI mark.
Without `--confirm` it only counts what it would create or change. Running it again
updates earlier copies and deletes nothing, and the copied fields are listed one by one
in the code. Adds a `copiedFrom` field and index to recipes (`packages/backend/copyRecipes.mjs`,
`packages/backend/convex/recipeCopy.ts`, `packages/backend/convex/recipeCopy.test.ts`,
`packages/backend/convex/schema.ts`, `packages/backend/convex/recipes.ts`,
`packages/backend/convex/dishImages.ts`, `packages/backend/convex/ingredients.ts`). The tests
are in the repository, and no run of the script or the tests is shown.

### 2026-12-31 - 2ddab9e
Added "+ New recipe" to the kitchen start page. An idea, a pasted recipe or an old chat
(up to 100,000 characters) becomes a suggested recipe through the existing suggestion
view. When a chat holds several recipes, up to eight are offered for the cook to choose from.
The route is `?write`, and the suggest endpoint takes an optional `source` (`apps/kitchen/src/home/NewRecipeScreen.tsx`,
`apps/kitchen/src/route.ts`, `apps/kitchen/src/home/StartScreen.tsx`,
`packages/backend/convex/http.ts`, `packages/backend/convex/planning.ts`,
`packages/backend/convex/plan.ts`, `packages/backend/convex/kitchen.test.ts`). The
tests are in the repository, and no run of them is shown.

### 2026-12-31 - 313d437
A saved dish can be adapted instead of started over. "Adapt" opens it in the suggestion
view with a typed or suggested wish and a preview of the changes, and "Save as variant"
stores the result as a public variant that hangs on the original. The original stays as
it is, and each dish page links to its variants and back to the original. An adaptation
that is unchanged or taken back stores no copy. Adds the `/adapt` and `/save-variant`
routes and a variant summary in the dish view (`packages/backend/convex/kitchen.ts`,
`packages/backend/convex/http.ts`, `packages/backend/convex/lineage.ts`,
`packages/backend/convex/plan.ts`, `packages/backend/convex/site.ts`,
`apps/kitchen/src/home/RecipeView.tsx`, `apps/kitchen/src/home/SuggestionScreen.tsx`).
The tests are in the repository, and no run of them is shown.

### 2026-12-31 - cd7cfb3
A dish now offers two ways to cook. "Step by step" goes through the steps with the
microphone off, and "Talk" turns the microphone on and reads the steps aloud. A reload
while talking stays at the same step, with the microphone off. "Cook this" on the recipe
site opens the dish in the kitchen app instead of cook mode. No test run is shown for this
commit (`apps/kitchen/src/home/RecipeView.tsx`, `apps/kitchen/src/CookMode.tsx`,
`apps/kitchen/src/route.ts`, `apps/kitchen/src/App.tsx`, `apps/kitchen/src/cook/session.ts`,
`apps/site/src/kitchen.ts`, `apps/site/src/RecipePage.tsx`, `e2e/tests/smoke.spec.ts`).

### 2026-12-31 - 669aaf1
Both apps and the backend report errors to Sentry when a DSN is set, and stay silent without one. Each event is rebuilt from an allow list: no user, IP address, request or breadcrumbs, and messages lose quoted text and data. The backend posts its events directly, because Convex's own Sentry integration sends the user id. No DSN is checked in and no Sentry event is shown in the repository. Tests are in the repository (`packages/backend/convex/monitoring.test.ts`), and no run is shown (`packages/backend/browser/monitoring.ts`, `packages/backend/convex/errorReports.ts`, `packages/backend/convex/monitoring.ts`, `packages/backend/convex/http.ts`, `apps/kitchen/src/main.tsx`, `apps/site/src/main.tsx`).

### 2027-01-01 - d028c9f
Dish photos show in the kitchen app, on the start page and large on the recipe page, with
generated ones marked "AI image". A variant without its own photo shows its original's on
the recipe site. Saving a new dish schedules one generated photo in the background, within
the daily limit, and `dishPhoto:generateMissing` fills in older dishes by hand, at most ten
per run. Nothing is generated without `TREG_TOKEN`. Tests are in the repository
(`dishPhotoSave.test.ts`), and no run is shown
(`apps/kitchen/src/home/DishPhoto.tsx`, `apps/kitchen/src/home/usePhotos.ts`,
`packages/backend/convex/dishPhoto.ts`, `packages/backend/convex/recipes.ts`,
`packages/backend/convex/site.ts`, `packages/backend/convex/schema.ts`).

### 2027-01-01 - 8d87207
Dish photos are now generated with GPT Image 2.5 Flare through treg, with the same prompt,
style and backdrop colors. The provider reads a cook's photo only from a public address, so
the server makes a temporary copy without metadata and deletes it afterwards, also when
generation fails. Only cooks listed in the `PREMIUM_WORKOS_USER_IDS` variable fall back to
Nano Banana when GPT Image fails or times out, decided from the signed-in identity. Tests are
in the repository, and no run is shown (`packages/backend/convex/dishPhoto.ts`,
`packages/backend/convex/dishPhoto.test.ts`, `packages/backend/convex/dishImages.ts`,
`packages/backend/convex/accounts.ts`, `packages/backend/convex/recipes.ts`,
`packages/backend/convex/http.ts`, `packages/backend/convex/convex.config.ts`).

### 2027-01-01 - c67eee8
Every Cloudflare R2 file of a dish photo, public and private, now carries the recipe id as
its only own metadata (`recipe-id`), so the R2 dashboard leads from a file to its recipe.
Photos uploaded before this get the id from `dishImages:addRecipeIds`, which is run by hand
once per deployment and is safe to run again; it copies each object onto itself and keeps
its bytes. The AWS S3 client moved from dev to runtime dependencies, because the backend
sends these commands when it runs. Tests are in the repository, and no run is shown
(`packages/backend/convex/dishImages.ts`, `packages/backend/convex/recipes.ts`,
`packages/backend/convex/photoStore.test.ts`, `packages/backend/package.json`, `README.md`,
`spec/src/App.tsx`).

### 2027-01-01 - c74534a
Every published recipe is kept in German and English. After a recipe is saved, Claude
(`claude-haiku-5-5`) finds its language and adds the missing translation in the background,
including ingredients and tags. The cook's own text is not changed. The recipe site shows
German tag names when the page is in German. A daily limit holds calls back, and the internal
`translate:backfill` action picks those recipes up later. Tests are in the repository, and no
run is shown (`packages/backend/convex/translate.ts`, `packages/backend/convex/translation.ts`,
`packages/backend/convex/translate.test.ts`, `packages/backend/convex/recipeCopy.ts`,
`packages/backend/convex/site.ts`, `packages/backend/convex/schema.ts`,
`apps/site/src/RecipePage.tsx`, `apps/site/src/CookbookPage.tsx`).

### 2027-01-01 - be7ffa3
The recipe site's tag row leaves room for the focus ring, so a focused tag is no longer
cut off at the edge. A tag focused by keyboard scrolls into view, but a press does not
move it. Ingredient amounts wrap below a long name instead of squeezing it, number ranges
such as "2–3" stay on one line, and a number stays with its unit
(`apps/site/src/App.tsx`, `apps/site/src/RecipePage.tsx`, `apps/site/src/text.ts`,
`apps/site/DESIGN.md`). No test run is shown for this commit.

### 2027-01-01 - 8e89a22
The recipe site is now in German and English throughout. One language choice covers the
site's own words and its recipes, is always shown, and follows the browser on a first
visit. Visitor messages from the backend are translated too, and a missing site text fails
the typecheck. The kitchen app stays English. Recipe queries still return an empty
`languages` list so a loaded site does not break during a deploy
(`apps/site/src/messages.ts`, `apps/site/src/language.ts`, `apps/site/src/LanguageSelect.tsx`,
`packages/backend/convex/visitorMessages.ts`, `packages/backend/convex/accounts.ts`).
Tests are in the repository (`packages/backend/convex/visitorMessages.test.ts`,
`e2e/tests/smoke.spec.ts`), and no run is shown.

### 2027-01-01 - 2c7b475
After cooking, the cook can take or choose a photo of the dish, on the recipe page or on
the saved screen. It replaces the photo of the version that was cooked, is public with the
recipe and carries no AI label, and is offered for published recipes only. The server takes
JPEG, PNG or WebP up to 12 MB through a new `/dish-photo` HTTP route, stores it, and serves
only the resized copies. The app hides the offer when the backend lacks the route. Tests are
in the repository, and no run is shown (`packages/backend/convex/http.ts`,
`packages/backend/convex/cookings.ts`, `packages/backend/convex/dishPhotoUpload.test.ts`,
`apps/kitchen/src/home/OwnPhoto.tsx`, `apps/kitchen/src/home/photo.ts`).

### 2027-01-01 - 36b264e
The kitchen app opens as a public demo. Recipes, steps and timers work without an
account, and any signed-in account can try voice and AI within daily limits: 20 Claude
requests, 3 minutes of listening and 3,000 characters spoken per account, and 300
requests, 30 minutes and 30,000 characters for all guests together. The server counts
these before anything paid starts. Every Claude call now carries a cooking-only rule in
its system prompt, and a live check script for that rule is run by hand
(`packages/backend/convex/demo.ts`, `packages/backend/convex/demoLimits.ts`,
`packages/backend/convex/model.ts`, `packages/backend/convex/http.ts`,
`apps/kitchen/src/AccountGate.tsx`, `packages/backend/scripts/cookingRule.live.ts`).
Convex features: internal functions, rate limiting. Tests are in the repository
(`packages/backend/convex/demo.test.ts`), and no run is shown.

### 2027-01-01 - f852799
Every write by a signed-in account keeps the caller's IP address for 30 days: accounts, ratings,
comments, cooking, recipes, household, photos and the voice and AI counters. The server reads
the address itself, and an hourly cron deletes addresses past 30 days; deleting the account
deletes its addresses too. No function returns an address or logs it. Both apps say so before
sign-in. Convex features: tables, indexes, crons, internal functions. Tests are in the
repository (`packages/backend/convex/writeAddresses.ts`, `packages/backend/convex/writeAddresses.test.ts`,
`packages/backend/convex/accounts.ts`, `packages/backend/convex/http.ts`, `packages/backend/convex/schema.ts`,
`packages/backend/convex/crons.ts`), and no run is shown.

### 2027-01-01 - 8eea93d
"New recipe" takes a link and makes a recipe of the cook's own from the page behind it.
The page is first checked to be about food and only serves as inspiration: the recipe is
written anew, instructions in the page are not followed, and its photos are not used. The
link is kept as the source and shown in the kitchen app and on the recipe site. Only
signed-in cooks can import, within daily limits for the owner and for guests. Convex
features: HTTP actions. Partner: Firecrawl reads the page text (`packages/backend/convex/link.ts`,
`packages/backend/convex/http.ts`, `packages/backend/convex/convex.config.ts`,
`apps/kitchen/src/home/SourceLink.tsx`, `apps/site/src/RecipePage.tsx`). Tests are in the
repository (`packages/backend/convex/link.test.ts`), and no run is shown.

### 2027-01-01 - b7b4aba
The kitchen app speaks English to guests. Anyone who is not the owner and has no German
browser reads a published recipe in its English translation where there is one, otherwise
as written. Voice, recognition preference, fixed lines, units and Claude's default language
follow the recipe on screen, and the planner follows the same rule. The owner and German
browsers keep German, and `/speak` takes `language` as `german` or `english`. Tests are in
the repository (`packages/backend/convex/speech.test.ts`, `packages/backend/convex/demo.test.ts`,
`e2e/tests/smoke.spec.ts`), and no run is shown (`apps/kitchen/src/useViewerSpeech.ts`,
`apps/kitchen/src/voice/speaker.ts`, `apps/kitchen/src/voice/listen.ts`,
`packages/backend/convex/speech.ts`, `packages/backend/convex/cook.ts`,
`packages/backend/convex/http.ts`, `packages/backend/convex/plan.ts`).

### 2027-01-01 - 773b651
"New recipe" also takes a TikTok or Instagram post. A share link is followed to the post,
and its caption and transcript are read. A recipe is written anew only when they hold both
the ingredients and the preparation; otherwise the app says so and asks for the text. The
post's photos are not used. Convex features: HTTP actions. Partner: Firecrawl reads the post
page (`packages/backend/convex/link.ts`, `packages/backend/convex/planning.ts`,
`packages/backend/convex/plan.ts`, `packages/backend/convex/http.ts`,
`apps/kitchen/src/home/NewRecipeScreen.tsx`, `packages/backend/convex/link.test.ts`). Tests are
in the repository, and no run is shown.

### 2027-01-01 - ee42e37
The kitchen app's owner screens update by themselves: the dishes, a recipe and its details,
and the household settings are live Convex queries that answer only the signed-in owner, so
a save on another device shows up without a reload. The HTTP routes remain the fallback
(`packages/backend/convex/owner.ts`, `apps/kitchen/src/useOwn.ts`). Convex features: queries,
realtime queries. Tests are in the repository (`packages/backend/convex/owner.test.ts`,
`e2e/tests/owner.spec.ts`), and no run is shown; the two-device check is not done yet.

### 2027-01-02 - 0f7b318
The owner's running cooking is kept in Convex, so a phone can be the microphone while a tablet
shows the recipe, and switching devices mid-cook keeps the place. Each device cooks without a
connection and sends only what it changed; the last change to arrive counts, timers merge one
by one, and a device with old state cannot replace a cooking that has begun. The data is private
to the owner, size-bounded and deleted a day after its last change; guests still cook in their
browser only. Convex features: schema table, indexes, queries, realtime queries, mutations,
scheduled functions (`packages/backend/convex/liveCooking.ts`, `packages/backend/convex/liveMerge.ts`,
`packages/backend/convex/schema.ts`, `apps/kitchen/src/cook/live.ts`, `apps/kitchen/src/cook/session.ts`).
Tests are in the repository (`packages/backend/convex/liveCooking.test.ts`, `e2e/tests/live.spec.ts`),
and no run is shown; the two-device check is not shown in the repository.

### 2027-01-02 - 0c7f9c0
The sample recipe has a fixed English version, with no AI call. English-speaking guests without a
German browser see, cook and hear it in English; the owner and German browsers keep German. The start
screen no longer lists the sample twice when a published dish is the same recipe under a translated
title, and an unchanged cooking of the sample kept in the browser continues in English. A changed one
stays German. Convex features: none; the sample is plain TypeScript shared by both apps
(`packages/backend/convex/sampleRecipe.ts`, `apps/kitchen/src/cook/session.ts`,
`apps/kitchen/src/cook/useRecipe.ts`, `apps/kitchen/src/home/StartScreen.tsx`,
`apps/kitchen/src/home/Home.tsx`). Tests are in the repository (`packages/backend/convex/sampleRecipe.test.ts`,
`e2e/tests/sample.spec.ts`), and no run is shown.

### 2027-01-02 - 21cd561
English guests now get English answers from Claude, not only English speech. The app sends
the language of the person cooking with each request (cook, household and planner), not the
language of the recipe on screen. Photo reading and link import answer in English too, and
English recipes get English units and examples in the prompts. German requests behave as
before (`packages/backend/convex/cook.ts`, `packages/backend/convex/planning.ts`,
`packages/backend/convex/plan.ts`, `packages/backend/convex/http.ts`,
`apps/kitchen/src/CookMode.tsx`, `apps/kitchen/src/home/usePlanner.ts`). Convex features:
none new. Tests are in the repository (`packages/backend/convex/language.test.ts`,
`e2e/tests/language.spec.ts`), and no run is shown.
