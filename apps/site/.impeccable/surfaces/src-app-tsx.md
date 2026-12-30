---
version: 1
slug: "src-app-tsx"
primary_target: "src/App.tsx"
related_targets: []
---

# Surface Brief — Public Recipe Site (`apps/site`)

- **Mode:** Read (code-led)
- **Target:** `apps/site` (`/` cookbook index + `/recipe/:id` shareable recipe page)
- **Chosen Sketch:** `.impeccable/mocks/decision/r1-bento.html`
- **Audience & Job:** Home cooks and friends browsing/searching a public cookbook or opening shared recipe links to cook and explore forks; secondary visitors trying `/kitchen/` or signing in via WorkOS to rate and comment.
- **Outcome & Proof:** Fast discovery via search/tags, clear cooking readability, first-class fork lineage (`parentId`), real Convex public recipe data, real/AI-watermarked dish photos, and WorkOS-gated ratings & comments. No fabricated ratings, photos, or testimonials.

## Scope & States

- **In scope (full final scope):**
  - Sticky top bar (mascot + wordmark, live search, tag filter pills, yolk `Kitchen Demo →` link to `/kitchen/`).
  - Asymmetric 3-column bento index (`/`): wide 2-column lead tile pairing dish photo with its **Top 3 forks** (`+N more forks →`), plus 1-column tiles with compact inline fork pills (`↳ variant`, `+N more`); collapses to 2 columns on tablet and 1 column on mobile.
  - Shareable recipe page (`/recipe/:id`): back-to-cookbook link, lineage bar (parent link if fork; Top 3 + expandable fork list if original), framed dish photo (chilli/yolk/white/black ground + visible AI watermark when generated), title, servings, tags, rating summary, copy-link button, calm two-column reading layout (ingredients left, numbered steps right with yolk `uses[]` highlights and halftone `timer` badges; stacked on mobile), and WorkOS ratings & comments below (readable without login; owner delete; spam/length limits).
- **Scale & states:** 5–40 recipes, 0–20+ forks per dish (capped at Top 3 inline + `+N more`), long German compound titles, 0-fork vs. many-fork cards, real photo vs. AI-watermarked photo vs. typographic fallback, loading skeletons, empty cookbook, empty search with reset, signed-out vs. signed-in rating/comment states, validation errors, 404/unpublished recipe state.
- **Untouched:** `apps/kitchen`, private Convex tables (`cookings`, `notes`, `messages`, `profile`), and owner recipe authoring/publishing.
- **Decided:** Star ratings attach to an individual version, as the sketch shows them. The recipe page has a yolk "Cook this" button that opens the version in the kitchen app. The header link reads "Kitchen" until the public demo exists.

## Direction contract

- **THESIS:** Saucy Fork's public site is a sharp, lineage-first bento cookbook—not a cluttered recipe blog or a heavy retro tabbed wall—where every dish shows its top cooked forks right on the index and opens into a calm reading sheet.
- **OWN-WORLD:** Inherited and expanded Saucy Fork visual language from `apps/kitchen`: warm uncoated paper ground (`#f4f3f0`), deep ink (`#14110f`), chilli red (`#c81d1f`), egg yolk (`#ffc629`), crisp white printed tiles, `Encode Sans Condensed`, 2.5–3px ink borders, offset ink shadows, yolk stickers/pills, and `sous-chef-hero.webp`.
- **STORY:** A visitor immediately sees real dishes and how they have been forked, filters or searches to a recipe in seconds, cooks cleanly from ingredients and highlighted steps, jumps between original and forked variants, and optionally signs in via WorkOS to rate/comment or tries `/kitchen/`.
- **FIRST VIEWPORT:** Lightweight sticky white top bar (mascot + `SAUCY FORK`, search input, tag pills, yolk `Kitchen Demo →` button) over a 3-column bento grid on `#f4f3f0` paper: a 2-column lead tile pairing its framed dish photo with its title, rating, and Top 3 forks (`+N more forks →`), alongside 1-column dish tiles with inline fork pills.
- **FORM:** Bento & forks (`r1-bento`, list position 3 of 7 on re-roll 1, `seed:a2786de99b0a7058`).
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
