# Product

<!-- impeccable:product-schema 1 -->

Scope: the cooking app (`apps/kitchen`). The public recipe site (`apps/site`) is a separate surface.

## Platform

web

## Users

One cook: the owner of the app. In addition a public demo lets visitors and Build Break judges read and
cook recipes without an account, and use voice and AI with one of their own. Others who want the app
for themselves run their own copy of the code.
The app is used mainly on a phone next to the stove, often with busy or dirty hands. A session often
starts with a photo of the ingredients that are at hand.

## Product Purpose

Turn what is in the kitchen into a dish, cook it while talking to the app, and keep what was learned.
Success: a cook gets from an ingredient photo to a saved note for next time, and can cook through a
recipe without touching the phone.

## Positioning

Your own dishes are the starting point: the app looks for a match among them first, forks them into
variants, and remembers what to change next time. In a plain AI chat that is lost in the history.

## Operating Context

- Flow: ingredient photo and words together, directions to choose from (own dishes and new ideas), the
  recipe of the chosen one, refine it, cook from the page or in cook mode, closing talk (note, leftovers).
- At the stove the app is heard more than read: "next step", "how was that with the noodles again?",
  "how could we refine this?".
- Kitchen noise, the app's own voice reaching the microphone, and a screen that must stay awake.
- Recipes often exist only in old AI chats and get pasted in, or on other sites, given as a link.

## Capabilities and Constraints

- Voice and typed chat, image upload, cook mode with steps and timers, saving and forking recipes,
  publishing to the recipe site.
- The owner's kitchen (notes, talks, settings, drafts) is for the owner only. Every other account is a guest of
  the demo: what they save stays in their browser. Without an account the recipes, steps and timers work.
- UI text is English; cooks speak and type in any language, German tested first.
- Speech and model calls cost money per use. A guest gets 3 minutes of voice, 20 AI requests and 3 link
  imports a day, all guests together 30 minutes, 300 and 30. The demo works with the sample recipe and the published ones, and never
  shows or changes the owner's private data. It keeps no transcripts and makes no dish photos.
- The recipe site is public.
- When an account saves something or uses voice or AI, its IP address is kept for 30 days (and until the account is deleted) to look into abuse. No screen shows it. The app says so where it asks to sign in.
- A link to a recipe page, or to a TikTok or Instagram post whose caption or transcript holds ingredients and preparation, becomes a recipe written anew, without its photos, and keeps the link as its source (Firecrawl). A post without them makes none: the app asks for the text.
- A new dish gets a generated photo in the background once it is saved; saving and cooking never wait for it. The start page shows it next to the dish, the recipe page large, marked "AI image". A variant without its own photo shows its original's. Suggestions and directions have none: every picture costs money. A dish without a photo just has none, no placeholder.
- Recipes are public as soon as they are saved, also before anyone cooked them. Changed ones appear with the original.
- The cook describes their kitchen in one free text. The AI gets it with every question about a dish and shows what it understood; a recipe never mentions it. Wishes to tap are written by the AI for that recipe, from this text and the ingredients. No fixed ones.
- Ratings and comments by visitors with an account (WorkOS) are planned for the finale, not version 1.
- Terms: recipe, fork or version (a copy linked to its original), note, cook mode, draft, public.
- Required by Build Break: Convex and partner services, public repository, live URL.

## Brand Commitments

- Name: Saucy Fork.
- Assistant voice for version 1: a terse sous-chef. Short and precise, no stories, reasons only on request.
  Other tones become a setting later.

## Evidence on Hand

One sample recipe (`packages/backend/convex/sampleRecipe.ts`). No users, testimonials or
usage numbers exist yet. Dish photos are the owner's own or generated and marked as AI images (on the page, and in the metadata of the served files). Do not
invent users, testimonials or numbers.

## Product Principles

1. Usable without hands: whatever matters while cooking works by voice. Cook mode is an extra, though:
   the plain recipe page is enough to cook from.
2. Brief by default: one next action, explanations when asked.
3. Build on the cook's own dishes before generating new ones.
4. Nothing changes a saved recipe without the cook's yes.
5. Recipes are shared, people are not: household, notes and talks stay private, and a dish names its cook
   only if the cook turned that on.
