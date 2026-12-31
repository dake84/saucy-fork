---
version: 1
slug: "src-cookmode-tsx"
primary_target: "src/CookMode.tsx"
related_targets: []
---

# Cook Mode

Mode: Operate. Confirmed by the owner on 2026-12-30.

## Job and audience

One cook, phone propped up about 1 m away, busy hands. From laying out ingredients to the closing talk
without touching the phone after the start. Heard first, glanced at second.

## Direction

- **Idea:** the recipe is printed, the conversation is live. Most dishes are cooked exactly as written;
  a change made while talking lands in the recipe itself, not in a chat log.
- **Look:** cooking instructions on a noodle packet. Chilli red, white, black, egg-yolk yellow, heavy
  condensed sans, numbered step box, ruled amount cells, yellow timer slab.
- **Signature move:** changes are yellow stickers on the printed text, with the old words struck through.
- **References:** `.impeccable/mocks/decision/model-pick.png` (look),
  `.impeccable/mocks/live-recipe/proposal.png` and `applied.png` (changes).
- **Known risk:** the look alone is close to other food apps. The live recipe has to carry the difference.

## Flow

1. **Ingredients:** all amounts and the start chosen at the dish: "Start step by step" (microphone off,
   no step read aloud) or "Start talking" (that tap also unlocks sound and microphone). Without a
   choice, "Step by step" and "Talk" are both offered.
2. **Steps, cook silent:** the recipe owns the screen: step number, step text (largest), amounts for this
   step, timers, next step, last answer in one line. Bottom bar: Back, microphone, Next.
3. **Steps, cook speaking:** the current exchange rises from the bottom, large; the current step stays
   visible above it. It recedes afterwards. No history.
4. **Change:** proposed stickers are dashed and sit where they apply; effects on later steps are named.
   "Ja" or a button makes them solid, "Nein" removes them. The app never suggests changes unasked.
5. **Closing talk:** what to change next time (private note), what to do with leftovers (cooked food and
   raw ingredients). A leftover idea can be saved as a new recipe, which is public at once. There is
   no publish question; notes and what was said stay private.

## Versions

- Cooking works on a copy for this session; the original is never altered.
- Cooked with changes: saved as a new public version linked to its original (a fork).
- Cooked as written: recorded as cooked, no new version.

## Behaviour and states

- A finished timer rings, is announced, and stays until dismissed by voice or tap. Several timers stack,
  next to finish first. Running timers stay visible in every state, also while a change is proposed.
- The screen stays on for the whole of cook mode, not only while listening.
- Microphone: off, connecting, listening, thinking, speaking, error; never told apart by colour alone.
- Without microphone permission everything works by button. Typing sits behind a small keyboard button.
- Long step texts scroll; the bottom bar stays put. Amounts stay large.
- Steps without an ingredient mapping hide the amounts block. Reduced motion is respected.

## Differences from the images

- Dish photo only on the ingredients and closing screens; without a photo, a red header with a large title.
- No ingredient pictograms, no "COOK MODE" stamp, no "Serviervorschlag" caption.
- The sous-chef's answer is visible while a change is proposed.

## Scope

- Version 1 changes amounts, ingredients, times and step texts. Adding or removing steps comes later.
- Needs a step-to-ingredient mapping, a session copy of the recipe, and a tool for Claude to propose changes.
- Runs on the sample recipe until real recipes can be saved.
- Not here: planning several dishes from large amounts (meal prep, belongs to the chat), interleaved
  cooking of several dishes, recipe editing, the public site.

## Direction contract

- **THESIS:** The recipe is a printed packet and the conversation is live on it: a change lands as a
  sticker on the words it changes. Refuses the category default of a photo card with a chat log beside it.
- **OWN-WORLD:** Chilli red header field, white step box with a black outline and a solid printed edge,
  black number tab, ruled amount cells, egg-yolk yellow for whatever is live (timers, microphone,
  stickers, how far the cook is) and for nothing else. One heavy condensed sans.
- **STORY:** The cook reads the step and its amounts from 1 m away, hears the sous-chef, sees a proposed
  change where it applies, and says yes or no. At the end the version is theirs and public, like every recipe.
- **FIRST VIEWPORT:** Red header with title, step count and progress; the step box overlaps its lower edge
  and holds the largest text on the screen; amounts below; timers and Back / microphone / Next docked at
  the bottom. Signature interaction: dashed stickers press down solid on "Ja".
- **FORM:** Noodle packet instructions, candidate 1, seed:da82b2bb4e47bc03. Code-led.
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
