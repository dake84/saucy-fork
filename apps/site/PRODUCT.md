# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary users are everyday home cooks and friends browsing or searching a public cookbook to find something to make, or opening a shared recipe link to read ingredients, steps, and cooked variants. Secondary visitors include Build Break viewers or curious cooks who follow a secondary link to the `/kitchen/` hands-free cooking app and public demo, or sign in with a visitor account (WorkOS) to rate and comment on published recipes.

## Product Purpose

`apps/site` is the public recipe website for Saucy Fork—a browsable, searchable cookbook of recipes cooked, refined, and forked by the owner in `apps/kitchen`. Success means a visitor can quickly find a dish, follow a clear shareable recipe page, explore how a dish evolved through its published forked versions, and optionally rate or comment.

## Positioning

Unlike generic static recipe blogs, every recipe says so if nobody has cooked it yet, and carries its lineage: when a dish is cooked with changes, it appears as a linked fork alongside the original recipe rather than an isolated copy.

## Operating Context

- Served at `/` by Convex `@convex-dev/static-hosting` alongside the private/demo cooking app at `/kitchen/`.
- Recipes are created, forked, and published exclusively from `apps/kitchen` by the single owner; `apps/site` is read-only for anonymous visitors.
- On the site, visitor accounts (WorkOS AuthKit) may only rate and comment; in `/kitchen/` they get voice and AI as a demo within daily limits. They have no access to the owner's private data.
- The site speaks German (per du, short and natural) and English, with one language choice for its own words and the recipes; code is in English. Recipes may be written in any language and are shown translated where that exists. Comments and names stay as written. Every text lives in `src/messages.ts`.

## Capabilities and Constraints

- **In scope (full final scope):**
  - Browsable, searchable index of published recipes (`visibility === "public"`).
  - Shareable individual recipe pages with servings, tags, ingredients (`name`, `amount`), steps (`text`, `uses[]`, optional `timer`), and lineage links between originals and published forks (`parentId`).
  - Dish photography: owner-uploaded photo after cooking, or server-generated image (GPT Image 2.5 Flare, `gpt-image-2.5-flare-official`, via treg; for premium cooks Nano Banana, `gemini-3.1-flash-image`, when that fails). The server keeps the raw files and never delivers them; pages get WebP copies in several widths without EXIF; copies of generated pictures carry a machine-readable AI note in XMP (IPTC digital source type, credit "Saucy Fork"). The page lays an "AI image" label over generated pictures, which is the whole visible marking: no watermark is burned into any file.
  - Ratings and comments on recipe pages (readable without login; posting requires WorkOS sign-in; owner can delete comments; spam protection and length limits enforced).
  - Secondary link/entry to `/kitchen/` for visitors who want to try the hands-free cooking demo.
- **Privacy and security constraints:**
  - Public queries return only published recipes and only the fields the page needs—never owner identifiers, drafts, cooking logs (`cookings`), private `notes`, `messages`, or `profile` data.
  - Public repository: never commit secrets, deployment names, passcodes, or personal data.
  - When an account writes something, its IP address is kept for 30 days (and until the account is deleted) to look into abuse. No page or query shows it. The site says so before sign-in, at the sign-in buttons and in the footer while signed out.
- **Decided:**
  - A rating belongs to one version, not to the recipe family. The index ranks the forks of a dish by it.
  - "Cook this" on a recipe page opens that version's dish in the kitchen app (`/kitchen/?read=<id>`), where "Step by step" and "Talk" start cooking.
- **Out of scope for v1 / site:**
  - Inline recipe editing/publishing on `apps/site`, diff/slot views, macro databases, shopping lists, meal planners, and multi-user recipe authoring.

## Brand Commitments

- Name: **Saucy Fork**; tagline: _"Recipes, cooked and forked."_
- Existing brand assets in `apps/site/public/`: `sous-chef-hero.webp` (illustrated chef mascot), `favicon.svg`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `manifest.webmanifest`.
- `SPEC.md` specifies that AI-generated dish photos use fixed-style backgrounds matching the Saucy Fork look (chilli red, egg yolk yellow, white, or black) and that the site visibly marks every generated image as AI.
- Companion app `apps/kitchen` already ships with a shared Saucy Fork identity.

## Evidence on Hand

- Live Convex schema (`packages/backend/convex/schema.ts`) and public queries (`packages/backend/convex/site.ts`, `cookbook` and `recipe`), plus a sample recipe (`packages/backend/convex/sampleRecipe.ts`).
- Existing mascot and icon assets in `apps/site/public/`.
- **Not on hand (do not fabricate):** Real published recipe photography, visitor ratings/reviews, user testimonials, or usage counts.

## Product Principles

- **Cookbook first, app second:** Lead with real, browsable recipes; keep the `/kitchen/` app and demo as a clear but secondary path.
- **Lineage is first-class:** Forks and parent recipes are connected parts of a dish's story, not buried metadata.
- **Strict public/private boundary:** Only published recipe fields and public community feedback cross onto the site; personal cooking data never leaks.
- **Honest provenance:** Real photos and AI-generated dish images are clearly distinguished by the "AI image" ("KI-Bild") label that the page lays over generated ones.
- **Two languages, one choice:** Interface and recipes are German or English together. German runs longer, so layouts are checked in both.
