---
version: 1
slug: "src-home-planner-tsx"
primary_target: "src/home/Planner.tsx"
related_targets:
  ["src/App.tsx", "src/home/RecipeView.tsx", "src/home/SettingsScreen.tsx"]
---

# Start page

Mode: Operate. Confirmed by the owner on 2026-12-30.

## Job and audience

One cook in front of the fridge, phone in one hand. They want to land on a dish they will cook, fast.
Done when a dish is open: an own one, or a new recipe.

## Flow

1. **Continue cooking**, only while a cooking is underway. Running timers show and ring here, too.
2. **What's in the kitchen?** One field for text, speech and photos together. A photo is read at once and
   leads on by itself, unless the cook is still typing. Words sent meanwhile wait for it.
3. **Own dishes first:** up to three that fit, with what is there and what is missing.
4. **New ideas:** three in one line each, with wishes to tap, "Other ideas", leftovers, season and meal prep.
   The recipe is written for the chosen one only. Meal prep gives two or three.
5. **Refine** by voice, text or button. Changes stick at once as solid stickers; "Undo" takes the last one back.
   The buttons are the AI's ideas for this dish. Every message is a step on a path that leads back.
6. **Save** puts it on the recipe site and opens it as a normal recipe. The talk stays with it, for the cook only. **Save and cook** opens cook mode.
7. **Cook again:** each dish once, as the version cooked last, with the notes from last time.

## The normal recipe comes first

Every dish opens as a plain recipe: notes, amounts, all steps, timers, "Cooked it". It is enough to cook with.
Cook mode is an extra, offered there and never required.

## Rules

- Nothing is saved before the cook's yes. Unsaved work survives a reload, on this device only.
- The microphone starts on a tap only. The app answers aloud only to what was spoken.
- Photos are not kept. The list, the words and suggestions are saved on this device only, for up to 12 hours. They are
  sent to the AI for each answer, and the page says so.
- Not here: the public demo, chat import, slots, macros, shopping list, week plan.

## Direction contract

- **THESIS:** The start page is the front of the packet: say what is there, and a printed recipe comes out,
  not a chat. Refuses the category default of a chat log or a grid of photo cards.
- **OWN-WORLD:** Cook mode's packet print: chilli field, white outlined boxes under black tabs, ruled rows,
  one heavy condensed sans, solid edge on buttons only. Yolk only for the live microphone, timers and stickers.
- **STORY:** The cook says what they have, sees their own dishes that fit, or a new recipe that takes
  their wishes as stickers, says yes, and has a recipe to cook from.
- **FIRST VIEWPORT:** Chilli field with the question and the switches; the white input box overlaps its
  lower edge with Photo, Talk and Go in one row; the first own dishes with their notes follow in the same view.
  Signature interaction: a wish lands as a sticker on the printed suggestion.
- **FORM:** Order fixed by the owner. seed: none (pinned) "Aufbau von oben nach unten: 1. Continue cooking, 2. Was ist da?, 3. Meine Gerichte zum Nochmal-Kochen". Code-led.
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
