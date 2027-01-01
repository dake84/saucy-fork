---
name: Saucy Fork Kitchen
description: A recipe printed like a noodle packet, with the live conversation stuck onto it.
colors:
  chilli: "#c81d1f"
  yolk: "#ffc629"
  ink: "#14110f"
  soft: "#57504b"
  ground: "#f4f3f0"
  white: "#ffffff"
typography:
  display:
    fontFamily: "Encode Sans Condensed, Arial Narrow, sans-serif"
    fontSize: "3.75rem"
    fontWeight: 800
    lineHeight: 1
  headline:
    fontFamily: "Encode Sans Condensed, Arial Narrow, sans-serif"
    fontSize: "3rem"
    fontWeight: 800
    lineHeight: 1.02
  title:
    fontFamily: "Encode Sans Condensed, Arial Narrow, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
  body:
    fontFamily: "Encode Sans Condensed, Arial Narrow, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 500
    lineHeight: 1.375
  label:
    fontFamily: "Encode Sans Condensed, Arial Narrow, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
  caption:
    fontFamily: "Encode Sans Condensed, Arial Narrow, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 500
    lineHeight: 1.375
  amount:
    fontFamily: "Encode Sans Condensed, Arial Narrow, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 800
    lineHeight: 1.25
  step:
    fontFamily: "Encode Sans Condensed, Arial Narrow, sans-serif"
    fontSize: "2.125rem"
    fontWeight: 700
    lineHeight: 1.2
  timer:
    fontFamily: "Encode Sans Condensed, Arial Narrow, sans-serif"
    fontSize: "2.75rem"
    fontWeight: 800
    lineHeight: 1
  answer:
    fontFamily: "Encode Sans Condensed, Arial Narrow, sans-serif"
    fontSize: "1.625rem"
    fontWeight: 700
    lineHeight: 1.25
rounded:
  sticker: "5px"
  step-number: "8px"
  box: "12px"
spacing:
  timer-gap: "8px"
  control-gap: "12px"
  gutter: "16px"
  block-gap: "20px"
  topic-gap: "24px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.white}"
    rounded: "{rounded.box}"
    height: "72px"
  button-secondary:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.box}"
    height: "72px"
  button-disabled:
    backgroundColor: "{colors.white}"
    textColor: "{colors.soft}"
    rounded: "{rounded.box}"
  microphone-live:
    backgroundColor: "{colors.yolk}"
    textColor: "{colors.ink}"
    rounded: "{rounded.box}"
    height: "72px"
  field:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.box}"
    height: "56px"
    padding: "0 14px"
  tab:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.white}"
    padding: "0.2em 1.4em 0.2em 0.7em"
  amount-cell:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    typography: "{typography.amount}"
    padding: "10px 14px"
  sticker:
    backgroundColor: "{colors.yolk}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sticker}"
    padding: "0.02em 0.3em 0.06em"
  step-box:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    typography: "{typography.step}"
    rounded: "{rounded.box}"
    padding: "44px 16px 16px"
  timer:
    backgroundColor: "{colors.yolk}"
    textColor: "{colors.ink}"
    typography: "{typography.timer}"
    rounded: "{rounded.box}"
  timer-ringing:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.yolk}"
    rounded: "{rounded.box}"
---

# Design System: Saucy Fork Kitchen

## Overview

**Creative North Star: "The Live Noodle Packet"**

The recipe looks like the cooking instructions on a noodle packet: a chilli red field, white boxes with thick black outlines, ruled amounts, one heavy condensed sans. The conversation is live on top of that print. A change lands as a yellow sticker on the words it changes, and the old words stay readable, struck through.

The screen is read from about 1 m away with busy hands. So text is large, controls are tall, and each state has a word or a shape as well as a color.

**Scope.** This file is derived from cook mode, the sign-in screen, the start page, the suggestion and the recipe page. Entries marked _Cook mode only_ are not defaults for other surfaces. The suggestion borrows cook mode's dock, conversation and compact timers. Everything else is shared by the whole kitchen app.

**Key Characteristics:**

- Chilli red header fields, with white boxes overlapping their lower edge
- 3px black outlines and a solid, unblurred offset edge
- Egg-yolk yellow only for what is live
- Dashed is proposed, solid is applied, struck is no longer true
- One condensed family in three weights, with tabular figures

## Colors

A small packet-print palette: one red, one yellow, black, white and a warm off-white.

### Primary

- **Chilli** (#c81d1f): header fields, full-screen moments (sign-in, saved), the live microphone's outline and icon, warnings, failed saves, and native controls through `accent-color`. White on chilli has a contrast of 5.7:1.

### Secondary

- **Egg Yolk** (#ffc629): stickers, change counts, timers, the live microphone and the cook's progress. Text on yolk is ink (12:1). Yolk text on chilli reaches only 3.7:1, so it needs to be large: the step count is 20px bold.

### Neutral

- **Ink** (#14110f): text, outlines, solid edges, rules, tabs, number boxes, primary buttons.
- **Soft Ink** (#57504b): struck words, placeholders, disabled buttons, hints.
- **Ground** (#f4f3f0): the page and the dock.
- **White** (#ffffff): boxes, fields, secondary buttons, text on chilli and ink.

### Named Rules

**The Live Yellow Rule.** Yolk marks what is live: stickers, change counts, timers, the active microphone and how far the cook is. It is not decoration. The only other use is the text selection highlight.

**The Two Signals Rule.** Color never carries a state alone. Each microphone state has its own word, and an icon or moving dots; a problem has a warning icon and a sentence.

## Typography

**Display and Body Font:** Encode Sans Condensed (fallback Arial Narrow, sans-serif), self-hosted in weights 500, 700 and 800, Latin and Latin Extended. It fits long ingredient names at large sizes. Figures are tabular everywhere, so timers do not jitter.

### Hierarchy

System-wide:

- **Display** (800, 3.75rem, 1): the short line that is the whole message, such as the app name and "Cooked.". "Saved." uses 4.5rem.
- **Headline** (800, 3rem, 1.02, at most 16ch): the recipe title on a chilli field; 4.5rem from 640px, 3rem again in `short`.
- **Title** (700, 1.5rem): topic tabs, large buttons, questions.
- **Body** (500, 1.25rem, 1.375): running text and fields.
- **Label** (700, 1.25rem): ingredient names, small buttons, the table tab, lead-ins such as "Next:".
- **Caption** (500, 1.125rem, 1.375): the hint under the start button. The change count uses the same size in 700.
- **Amount** (800, 1.875rem, 1.25): quantities under their ingredient name.

_Cook mode only_, sized for 1 m:

- **Step** (700, 2.125rem, 1.2): three sizes on a phone, 2.125, 1.8125 and 1.5rem. Text over 120 characters drops one size and over 230 two. A sticker over 14 characters keeps it off the largest size, and an open conversation drops one more. From 640px the sizes are 3, 2.5 and 1.875rem; in `short`, 2.25, 1.875 and 1.625rem.
- **Timer** (800, 2.75rem, 1): the next timer to finish. It drops to 1.5rem while a conversation is open and in `low`; further timers always use 1.5rem.
- **Answer** (700, 1.625rem, 1.25): the sous-chef's words, 1.375rem while a change is proposed (1.25rem in `short`).

### Named Rules

**The One Metre Rule.** In cook mode and on the recipe page the step text never goes below 1.5rem. Across the app no text is smaller than 1.125rem.

**The One Family Rule.** Hierarchy comes from size and weight (500, 700, 800), not from a second typeface.

## Layout

The phone in portrait is the base: one column with 16px side gutters. The sign-in and saved screens use 24px.

- **Header overlap:** content starts on the chilli field and crosses its lower edge onto the ground (pulled up 40px on the ingredients screen, 36px on the closing screen and the start page).
- **Rhythm:** 8px between timers, 12px between controls, 20px between blocks of a step, 24px between topics.
- **Width:** recipe content stops at 1024px, reading and form content at 768px, the sign-in screen at 384px.
- **Safe areas:** top and bottom padding respects the device insets.
- **Touch:** main buttons are 72px high, fields 56px, icon buttons 48 to 52px. "Start over" is the smallest target at 44px.
- **Offset edge:** rows that hold a solid edge get 4px extra at the right, and at the bottom where needed, so the edge is not clipped.

**The Edge Cue Rule.** When content continues below, a black pill with a down arrow appears. It sits on the edge between regions, in space kept free for it, and never covers text. It scrolls 70% of the visible height.

_Cook mode only_

- The screen is exactly one viewport high: header, scrolling recipe, dock. The dock has a 3px ink rule at its top and holds timers, conversation, typing field and buttons. The buttons stay in place while the recipe scrolls.
- From 768px the step box and its amounts stand side by side, 3 to 2.
- `short` (height up to 500px, width from 600px) is a phone lying on its side. The dock becomes a 21rem column on the right with its rule on the left, the buttons move to its top at 64px, and the step stays in one column. The scroll cue turns upright on the dividing line.
- `low` (height up to 740px, width up to 639px) is a small phone. Gaps shrink and the timer gets smaller. If room is tight, the step text drops to 1.5rem and the table's tab is visually hidden, so the amounts stay in sight.

## Elevation & Depth

Flat, with no soft shadows at rest. Depth is a solid ink edge offset down and right, like a misregistered printing plate. It belongs to the packet print and is not a general card style.

### Shadow Vocabulary

- **Printed edge** (`4px 4px 0` ink): `printed` for the step box and timers, `printed-button` for buttons.
- **Pressed edge** (`1px 1px 0` ink): a button while pressed; it moves 3px down and right at the same time.
- **Live edge** (`4px 4px 0` chilli): the live microphone. Setting `--edge` recolors outline and offset together.
- **Sticker lift** (`0 10px 14px` ink at 35%): only the first moment of the sticker press, gone when it lands.

### Named Rules

**The Earned Edge Rule.** The solid edge is for the step box, timers and buttons. Tables, topic boxes, fields and the conversation have the outline only.

### Motion

Movement explains a change of state. Everything uses one curve, `--ease-settle` (`cubic-bezier(0.16, 1, 0.3, 1)`), unless noted.

- **Button press**, system-wide: 120ms.
- **Sticker**: a proposal drops in within 260ms. When accepted it is lifted to 1.16, pushed to 0.96 and rests, 380ms; the push down has its own faster curve. This is the signature motion.
- **Conversation**, _cook mode only_: opens to the height of its content in 360ms and recedes in 200ms.
- **Step change**, _cook mode only_: the step slides 24px in from the side it comes from, 240ms.
- **Waiting dots**: fade in turn, 1.2s, ease-in-out.
- **Ringing timer**, _cook mode only_: swaps ink and yolk in hard steps, 1.2s.

With `prefers-reduced-motion` the sticker, conversation, step, dots and button transition stop, and scrolling jumps. A ringing timer still alternates, but over 4s, because it must be noticed.

## Shapes

- **Boxes** have a 12px radius and a 3px outline. Rules inside a box are 2px.
- **Tabs** are black with a slanted right end and sit on the top left corner of the box they name. That corner is square, so tab and box join without a notch. It is rounded only where the tab is hidden (`low`, when room is tight).
- **Number boxes** are black with an 8px radius (6px when small).
- **Stickers** have a 5px radius and are tilted by -1.6 or 1.2 degrees. Text over 20 characters runs with the line and is not tilted.
- **Icons** are line icons on a 24px grid, 2.4px stroke, round caps, in the current text color, usually 28px. They are drawn in `src/cook/icons.tsx`.
- **Timer dots** are a 6px halftone grid in darker orange on yolk. _Cook mode only._

**The Sticker State Rule.** Dashed is proposed, solid is applied, struck is no longer true. The connecting microphone also has a dashed outline: not settled yet.

## Components

### Buttons

Printed blocks that are pushed into the page. All use `printed-button`: 3px outline, 12px radius, solid edge, weight 700.

- **Primary:** ink with white text. One per button row: Start talking, Next, Yes, Save, Enter.
- **Secondary:** white with ink text: Back, No, Send, Note, Ask.
- **Pressed:** moves 3px and the edge closes to 1px.
- **Focus:** 3px ink outline, 3px away; white inside `.on-chilli`.
- **Disabled:** white, soft ink text and outline, no edge.
- **Hover:** no hover style is defined.
- **In a box:** "Start timer" has the outline without the edge, 52px high.
- **Text button:** bold ink with a 2px underline.

### Inputs / Fields

White, 3px ink outline, 12px radius, 56px high, 20px text, soft ink placeholder, no solid edge. The usual form is a field with a secondary button beside it. Radio buttons are native, 24px, in chilli.

### Ruled Table

Ingredient amounts under a black tab: two columns with 2px ink rules, name in Label, quantity in Amount. An odd last cell takes the full row.

### Topic Box

A white outlined box under a tab, 16px padding. Kept items are bold rows with a 2px rule below and a remove button.

### Stickers

The signature component. A sticker sits exactly on the words or amounts that change, directly after the struck original.

- **Proposed:** a 2px dashed ink outline inside the sticker.
- **Applied:** plain yolk.
- **Solid at once:** on a suggestion nothing is saved yet, so a wish is applied right away and "Undo" takes the last one back. The page then scrolls to what changed.
- **Step taken out or added:** the old step stays, struck, with a "taken out" sticker; a step without a counterpart starts with a "new" sticker.
- **Added ingredient:** the whole cell content is a sticker, with "+" before the name.
- **Removed ingredient:** the name is struck, with a "take out" sticker while proposed.
- **Change count:** a small upright yolk label, "1 change".

### Dish Rows

Dishes in a box under a tab, divided by 2px rules. The whole row is the button: name in Title, then what helps to choose, with bold lead-ins ("You have:", "Missing:", "Your note:"). At least 64px high; the row turns to ground on hover and press.

### Dish Photos

A 3px ink outline, no edge. Large on the recipe page, above everything else, 4:3 on a phone and 16:9 from there up. In a dish row a square thumbnail with a 2px outline to the right of the words. A generated one carries "AI image", white on ink, bottom left. Without a photo there is no frame and no placeholder. The cook's own photo carries no label. It is offered in a topic box "Your photo", below the photo on the recipe page and on the saved screen: one line that says it becomes public, then two white printed buttons, take a photo and choose a picture.

### Switch

Two choices in one 3px outline, 48px high, Caption size in 700. The chosen one is printed black. Never yolk: a setting is not live.

### Stepper and Toggle

A stepper is a number between minus and plus in the switch's outline. A toggle is one word in it, printed black while it is on.

### Path

One 48px chip per message, in one row that scrolls sideways, with a chevron between them. The current one is filled: black on the ground, white on chilli. The others lead back. Attempts that branched off follow in a second row after "Also tried:", with a dashed outline.

### Back Link

White chevron and label at the top of a chilli field, 48px high, always named after where it leads.

### Problem Note

White box with a chilli outline, a warning icon, a short bold message, and a way to act or dismiss.

When the sous-chef declines a request, nothing went wrong: the same box takes an ink outline, no icon, and only the way to dismiss it.

### Step Box

_Cook mode only._ White, with the printed edge. The black step number overlaps the top left, "read aloud" is at the top right, and the step text fills the rest. An optional timer button follows.

### Progress Bar

_Cook mode only._ One 12px segment per step: yolk up to the current step, a white outline (70%) after it. A small tilted sticker marks each step with a change.

### Dock Buttons

_Cook mode only._ Back, microphone, Next, with the microphone slightly wider. A proposal turns the outer two into No and Yes in the same places.

- **Microphone, live** (listening, thinking, speaking): yolk, chilli edge, chilli icon or dots.
- **Microphone, not live** (off, connecting, no mic): white. Connecting is dashed; "No mic" has a chilli warning icon.
- **Microphone, off, before cooking** (start page, suggestion): "Talk" with the plain icon, an invitation. In cook mode it says "Mic off", because there it matters that nobody listens.

### Timers

_Cook mode only._ Yolk slabs with the printed edge, next to finish first. The first is large and takes a full row; while a conversation is open it shrinks and shares rows like the rest. The others stand two to a row; an odd last one gets a full row. A finished timer always takes a full row, shows a bell, "done" and "Stop", and flashes until stopped.

### Conversation

_Cook mode only._ A white outlined box that opens above the dock buttons (below them in `short`). It shows the current exchange only: the cook's words in Body, the answer in Answer. For a proposal it also lists what changes in other steps, with a link to each.

## Do's and Don'ts

### Do:

- **Do** place a change on the words or amounts it affects, and keep the old value readable and struck.
- **Do** use dashed for proposed and solid for applied, in every surface that shows changes.
- **Do** give each state a word, icon or shape besides its color.
- **Do** put `.on-chilli` on a chilli area with controls, so the focus outline is white.
- **Do** recolor outline and solid edge together through `--edge`.
- **Do** keep text at 1.125rem or larger, and step text in cook mode at 1.5rem or larger.
- **Do** give every new animation a reduced-motion version.

### Don't:

- **Don't** use yolk for anything that is not live, such as section backgrounds or ordinary buttons.
- **Don't** put the solid edge on tables, topic boxes, fields or the conversation.
- **Don't** let the scroll cue cover text.
- **Don't** add soft shadows to resting elements.
- **Don't** set yolk text on chilli below 20px bold.
- **Don't** carry the cook mode type sizes, dock or `low` and `short` layouts to other surfaces by default.
