---
name: Saucy Fork Recipe Site
description: The noodle-packet print of the kitchen app, laid out as a public cookbook in which every dish shows its forks.
colors:
  chilli: "#c81d1f"
  yolk: "#ffc629"
  ink: "#14110f"
  soft: "#57504b"
  ground: "#f4f3f0"
  rule: "#dcd7cf"
  white: "#ffffff"
typography:
  display:
    fontFamily: "Encode Sans Condensed, Arial Narrow, sans-serif"
    fontSize: "3rem"
    fontWeight: 800
    lineHeight: 1
  dish-title:
    fontFamily: "Encode Sans Condensed, Arial Narrow, sans-serif"
    fontSize: "4.5rem"
    fontWeight: 800
    lineHeight: 1.02
    letterSpacing: "-0.015em"
  tile-title:
    fontFamily: "Encode Sans Condensed, Arial Narrow, sans-serif"
    fontSize: "1.625rem"
    fontWeight: 800
    lineHeight: 1.06
    letterSpacing: "-0.01em"
  poster:
    fontFamily: "Encode Sans Condensed, Arial Narrow, sans-serif"
    fontSize: "3rem"
    fontWeight: 800
    lineHeight: 1.02
    letterSpacing: "-0.015em"
  wordmark:
    fontFamily: "Encode Sans Condensed, Arial Narrow, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.02em"
  step:
    fontFamily: "Encode Sans Condensed, Arial Narrow, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 500
    lineHeight: 1.45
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
  mark:
    fontFamily: "Encode Sans Condensed, Arial Narrow, sans-serif"
    fontSize: "1rem"
    fontWeight: 800
    lineHeight: 1.25
rounded:
  highlight: "5px"
  mark: "6px"
  row: "8px"
  box: "12px"
  tile: "16px"
spacing:
  pill-gap: "8px"
  control-gap: "12px"
  gutter: "20px"
  tile-gap: "24px"
  gutter-md: "32px"
  gutter-lg: "48px"
components:
  button-cook:
    backgroundColor: "{colors.yolk}"
    textColor: "{colors.ink}"
    rounded: "{rounded.box}"
    height: "56px"
    padding: "0 20px"
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.white}"
    typography: "{typography.label}"
    rounded: "{rounded.box}"
    height: "56px"
    padding: "0 24px"
  button-secondary:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.box}"
    height: "56px"
    padding: "0 16px"
  button-disabled:
    backgroundColor: "{colors.white}"
    textColor: "{colors.soft}"
    rounded: "{rounded.box}"
  kitchen-link:
    backgroundColor: "{colors.yolk}"
    textColor: "{colors.ink}"
    rounded: "{rounded.box}"
    height: "44px"
    padding: "0 14px"
  kitchen-link-hover:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.yolk}"
  field:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    typography: "{typography.caption}"
    rounded: "{rounded.box}"
    padding: "12px 14px"
  tag-filter:
    backgroundColor: "{colors.white}"
    textColor: "{colors.soft}"
    rounded: "{rounded.row}"
    height: "44px"
    padding: "0 14px"
  tag-filter-hover:
    backgroundColor: "{colors.rule}"
    textColor: "{colors.ink}"
  tag-filter-selected:
    backgroundColor: "{colors.chilli}"
    textColor: "{colors.white}"
  tile:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.tile}"
  fork-row:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
    rounded: "{rounded.row}"
    height: "44px"
    padding: "6px 10px"
  fork-row-hover:
    backgroundColor: "{colors.yolk}"
  fork-pill:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
    rounded: "{rounded.row}"
    height: "44px"
    padding: "4px 8px"
  fork-mark:
    backgroundColor: "{colors.yolk}"
    textColor: "{colors.ink}"
    typography: "{typography.mark}"
    rounded: "{rounded.mark}"
    padding: "2px 6px"
  tab:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.white}"
    typography: "{typography.label}"
    padding: "0.2em 1.4em 0.2em 0.7em"
  box:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.box}"
  needed-ingredient:
    backgroundColor: "{colors.yolk}"
    textColor: "{colors.ink}"
    rounded: "{rounded.highlight}"
    padding: "0.02em 0.22em 0.06em"
  timer-badge:
    backgroundColor: "{colors.yolk}"
    textColor: "{colors.ink}"
    rounded: "{rounded.row}"
    padding: "4px 10px"
---

# Design System: Saucy Fork Recipe Site

## Overview

**Creative North Star: "The Printed Cookbook of Forks"**

The site is printed on the same press as the kitchen app: chilli red fields, white boxes with thick black outlines, black tabs with a slanted end, one heavy condensed sans. The kitchen prints one packet to be read at the stove. The site lays many of them out side by side, and each one shows how the dish has been forked.

There are two kinds of page. The cookbook is dense: a bento grid of outlined tiles. The recipe is calm: a red header with the photo, then ingredients and steps in plain boxes.

**Shared with the kitchen app** (see `../kitchen/DESIGN.md`): the palette apart from Rule, the font and its three weights, tabular figures, the `--ease-settle` curve, the tab, the 3px outline with a 12px radius, the 4px solid edge on buttons, black number boxes, the halftone on timers, the focus outline, and the icon style. The site has its own copies of these tokens and classes in `src/index.css`; nothing keeps the two files in step.

**Added or different on the site:**

- Yolk is a wider accent here. In the kitchen it marks only what is live.
- Bento tiles with a 16px radius and a 5px solid edge, which also lift on hover
- An ingredient poster where a dish has no photo
- Fork rows, fork pills and the "Top n" mark
- Title sizes that follow the longest word, and soft hyphens in very long compounds
- Hover styles; the kitchen defines none
- Smaller text, down to 1rem; the kitchen stops at 1.125rem
- A transition that grows a tile into its page

The kitchen's stickers, dock, large cook mode type and `--edge` recoloring are not used here.

**Key Characteristics:**

- 3px ink outlines around everything that is a unit: tiles, boxes, fields, buttons
- Forks are visible on the index, not only on the recipe page
- Ingredient names as large print instead of a placeholder picture
- A dense index and a calm reading page
- One condensed family in three weights, for words of any language

## Colors

The packet-print palette of the kitchen, plus one warm grey for quiet dividers.

### Primary

- **Chilli** (#c81d1f): the recipe header, the footer, the selected tag filter, stars and ratings on white, "more forks" links, error messages, one of the four poster grounds. White on chilli has a contrast of 5.7:1.

### Secondary

- **Egg Yolk** (#ffc629): the way into the kitchen ("Kitchen" and "Cook this"), fork marks, what a fork changed, ingredients a step needs, timers, the hover of fork links, a poster ground, and the text selection. Text on yolk is ink (12:1).

### Neutral

- **Ink** (#14110f): text, outlines, solid edges, tabs, step numbers, primary buttons, the "AI image" label.
- **Soft Ink** (#57504b): facts under a tile title, unselected tags, amounts below a step, dates, placeholders, disabled buttons.
- **Ground** (#f4f3f0): the page, fork rows and pills, unselected tags.
- **Rule** (#dcd7cf), _site only_: 2px dividers inside tiles, between steps and between comments, the hover of tags, and loading skeletons.
- **White** (#ffffff): top bar, tiles, boxes, fields, secondary buttons, text on chilli and ink.

### Poster Grounds

The area behind a photo or poster takes one of four pairs in a fixed cycle: yolk with ink text, chilli with white, ink with yolk, white with ink. The position in the full, unfiltered cookbook decides, so a dish keeps its color while the list is filtered. On the recipe page chilli becomes yolk, because it would vanish in the red header.

### Named Rules

**The Yolk Leads On Rule.** On the site yolk marks forks, what a step needs, and the way into the kitchen. Quiet facts, filters and ordinary buttons do not get it.

**The Two Rules Rule.** Ink lines (2px) divide cells of data: ingredients and fork cells. Rule-colored lines (2px) separate passages of reading: steps, comments, and the foot of a tile.

## Typography

**Display and Body Font:** Encode Sans Condensed (fallback Arial Narrow, sans-serif), self-hosted in weights 500, 700 and 800, Latin and Latin Extended. Body weight is 500 and figures are tabular, as in the kitchen.

### Hierarchy

- **Dish title** (800, 1.75 to 4.5rem, 1.02, -0.015em): the recipe title on chilli. The upper limit is 3.25rem for titles over 60 characters.
- **Display** (800, 3rem, 1): the heading of empty, missing and error states. "No dish matches" uses 2.25rem below 640px. The footer line uses 2.25rem, and 3.75rem from 768px.
- **Poster** (800, at most 3rem, 1.02, -0.015em, uppercase): ingredient names. The limit is 4rem in a wide tile from 704px and 4.75rem on the recipe page from 1024px.
- **Tile title** (800, 1.25 to 1.625rem, 1.06, -0.01em): at most 1.875rem in a wide tile, 2.25rem from 1024px.
- **Wordmark** (800, 1.5rem, 1, -0.02em, uppercase): 1.625rem from 640px.
- **Step** (500, 1.5rem, 1.45, at most 60ch): 1.375rem below 640px. Marked ingredients are 700.
- **Body** (500, 1.25rem, 1.375): paragraphs, comments (at most 65ch), ingredient names (1.25).
- **Label** (700, 1.25rem): tabs, buttons, recipe facts. Amounts are 800; "Cook this" is 800 at 1.5rem.
- **Caption** (500, 1.125rem, 1.375): hints, dates, amounts below a step. Tile facts, tag filters, fork rows and field labels use the size in 700.
- **Mark** (800, 1rem, 1.25): "Top n". Fork pills and "AI image" use the size in 700.
- **Rating figure** (800, 3.75rem, 1): the average in the reviews box.

### Titles in any language

- **Size by longest word.** `longestWord()` in `src/text.ts` counts the longest piece between spaces and hyphens and passes it as `--longest`. The title sits in a size container, and the font size is `clamp(1.75rem, 168cqi / var(--longest), min(var(--largest), 13.4cqi))` on the recipe page and `clamp(1.25rem, 172cqi / var(--longest), var(--largest))` on a tile. So the title shrinks before a word has to break.
- **Poster lines** are sized one by one, `min(var(--cap), 158cqi / var(--length))`, and never wrap.
- **Soft hyphens.** Words of 25 letters or more get soft hyphens from `breakable()`, placed before the consonants that start a syllable, for browsers without a hyphenation dictionary.
- **The `words` utility** allows automatic hyphenation from 13 letters, with at least 5 before and 4 after the break, and breaks anywhere as a last resort.
- **Language.** `lang` is the recipe's `language`. Where a recipe has none yet, `guessLanguage()` sets it to German or English, or leaves it empty. The document's `lang` is the site's language. A tile is not marked as a whole: its title, ingredients and fork names carry the recipe's `lang`, and the site's words the document's.
- **Headings** are balanced (`text-wrap: balance`). Amounts keep number and unit on one line.

### Named Rules

**The One Rem Rule.** No text is smaller than 1rem, and that size is only for short bold marks, pills and the image label. Everything else starts at 1.125rem.

**The One Family Rule.** Hierarchy comes from size and weight (500, 700, 800), not from a second typeface.

## Layout

- **Gutters:** 20px, 32px from 768px, 48px from 1024px.
- **Large text:** the widths at which columns and the bar change are measured in the reader's text size (container queries on `page`, in `rem`, 16px at normal size), so at 200% text the narrow layouts apply and rows wrap. Below 18rem of page width the bar is not sticky. Gutters and type sizes still follow the viewport. Side padding grows with the text only as far as a phone has room for it.
- **Width:** the cookbook stops at 90rem, the recipe page at 76rem. Bar and footer follow the page they belong to. Empty and missing states stop at 42rem, the load error at 36rem.
- **Touch:** controls are at least 44px high; printed buttons are 52 or 56px. Links inside a sentence are the exception.
- **Main area:** at least one viewport high, so the footer stays out of sight while a page loads.
- **Jumps:** 6rem of scroll padding keeps a target clear of the sticky bar.
- **Print:** bars, footer, buttons, forks and reviews are left out (`no-print`). Title, photo or poster, ingredients and steps remain.

### Bento grid

- One column, two from 44rem, three from 66rem, with a 24px gap and dense packing.
- The lead dish, the one with the most forks, comes first. The others keep the order of the query.
- A **wide tile** spans two columns. The first dish shown always gets one. Others get one if they have a full top three, as long as a narrow tile can sit beside each. A dish that is alone spans all three.
- A narrow tile has its photo on top (12rem). From 44rem a wide tile has it on the left, 2 to 3, and is at least 22.5rem high. In one column a wide tile is stacked like the others and keeps its fork rows.

### Recipe page

- **Header overlap:** the photo crosses the lower edge of the red header by 40px, 48px from 768px. This is the header overlap of the kitchen. The photo column is 17rem from 768px and 27rem from 1024px; on a phone the photo is 15rem high, below the buttons.
- Without a photo the poster is left out below 768px, because the ingredients follow right away.
- **Order:** forks, then ingredients and steps, then reviews.
- From 1024px ingredients (21rem) stand beside the steps. A list of up to 12 stays in view while the steps scroll.
- Gaps are 48px between sections, 56px from 1024px.

## Elevation & Depth

Flat, with no soft shadows. Depth is the solid ink edge of the kitchen, offset down and right. On the site it also tells the lead from the rest: only wide tiles have it at rest.

### Shadow Vocabulary

- **Printed edge** (`4px 4px 0` ink): buttons. 3px on hover, 1px while pressed.
- **Lead edge** (`5px 5px 0` ink): wide tiles and the photo frame on the recipe page. The hover edge of a narrow tile has the same size.
- **Lifted lead** (`7px 7px 0` ink): a wide tile on hover.
- **Pressed tile** (`1px 1px 0` ink): any tile while pressed.

### Named Rules

**The Earned Edge Rule.** The solid edge is for printed buttons, wide tiles, hovered tiles and the recipe photo. Boxes, fields, narrow tiles at rest, timers and the "Kitchen" link have the outline only.

### Motion

Movement uses `--ease-settle` (`cubic-bezier(0.16, 1, 0.3, 1)`), except the skeleton.

- **Buttons sink, tiles rise.** A button moves 1px down and right on hover and 3px when pressed (120ms). A tile moves 2px up and left on hover, on devices that can hover, and 2px down and right when pressed (160ms). A press on a fork inside a tile does not press the tile.
- **Tile to page:** the photo and the title of the opened dish grow from the tile into the recipe header (420ms) while the rest cross-fades (200ms). It uses the View Transition API with the names `dish-photo` and `dish-title`. The tile gets its names only when it is opened, by its title or its "more forks" link, and the browser's back button plays the same movement in reverse. Without the API the page changes at once.
- **Skeleton:** fades to 45% and back, 1.4s, ease-in-out.

With `prefers-reduced-motion` the page transition is skipped, the skeleton stands still, and tiles and buttons change position without a transition.

## Shapes

- **Tiles** have a 16px radius and a 3px outline. Photo and text are divided by a 3px ink line.
- **Boxes, fields, buttons and the photo frame** have a 12px radius and a 3px outline.
- **Rows, tags, pills, step numbers and timers** have an 8px radius. Pills and timers have a 2px outline; rows and tags have none.
- **Marks** ("Top n", fork icon, "AI image") have a 6px radius, **needed ingredients** 5px. Nothing is tilted.
- **Tabs** are the kitchen's: black, slanted at the right, on a box whose top left corner is square.
- **Halftone:** the 6px dot grid in darker orange on yolk, for timers only.
- **Icons** are drawn in `src/icons.tsx` like those in the kitchen: 24px grid, 2.4px stroke, round caps, current text color. The filled star is the only filled icon. Sizes run from 16px in a pill to 48px beside the rating, most often 18 to 24px. The fork icon, two branches that join into one stem, stands for lineage everywhere.
- **The mascot** is a round illustration: 44px in the bar, 128 or 176px in the footer, 200px in the empty cookbook.

## Components

### Buttons

Printed blocks, as in the kitchen. All use `printed-button`: 3px outline, 12px radius, solid edge, weight 700.

- **Cook this:** yolk with ink text, 1.5rem, 800, with the pan icon. The main action of a recipe page.
- **Primary:** ink with white text: "Post comment", "See all dishes", "Load it again".
- **Secondary:** white with ink text: "Copy link", "Show all dishes", "Sign in to rate or comment".
- **Hover and pressed:** see Motion.
- **Focus:** 3px ink outline, 3px away; white inside `.on-chilli`.
- **Disabled:** soft ink text and outline, no edge, white ground.
- **Result in place:** "Copy link" becomes "Link copied" with a check for 2.5s, or says to copy from the address bar.
- **Text link** (`text-link`): 700 with a 2px underline, 3px on hover. Also used for small actions such as "Show all", "Delete" and "Sign out".

### Top Bar

White with a 3px ink line below, sticky. On a viewport up to 480px high (a phone held sideways) the bar and the search field are slimmer.

- **Cookbook:** mascot and wordmark, search, language, "New recipe", "Kitchen", "Sign in" or the account button. From 1024px in one row. Below that the first row scrolls away and the search row stays. The tags are never in the bar: they are white chips on the ground color below it, scroll sideways and leave with the page.
- **Recipe:** mascot and wordmark (hidden below 768px), "All dishes" with a back arrow, language, "New recipe" (from 640px, except between 768px and 832px, where it would break the bar), "Kitchen", "Sign in" or the account button. At least 68px high, 56px on short viewports.
- **New recipe:** only when signed in. White on ink, no edge, opens the kitchen app where a recipe is written. Below 1200px only its plus is visible.
- **Account button:** the person icon, without the name, which the menu shows. The chevron from 928px.
- **On phones** (below 640px) "Kitchen" shows only its pan, the language shows its code ("EN") and sits beside the search in the cookbook. Signed in, the cookbook's wordmark gives way below 416px. Below 352px the wordmark and "All dishes" give way to the mascot and the arrow.
- **Language:** a white, ink-outlined control with a globe, always shown: Deutsch or English, for the site and the recipes.
- **Words.** Names in quotes on this page are the English ones; `src/messages.ts` holds both languages.
- **Account link:** plain bold text at the far right. Absent while accounts are not configured.
- **Kitchen link:** yolk with the outline but no edge, 44px, inverted to yolk on ink on hover. Below 640px only its icon is visible.

### Search and Tag Filters

- **Search:** a 48px field (44px on short viewports) with the search icon inside at the left and a clear button at the right. It filters while typing.
- **Tags:** "All" and up to five tags, the most used first. A tag chosen elsewhere takes the first place. Selected is white on chilli; the others are soft ink on white, on the ground color below the bar.
- A line above the grid says how many dishes are left, with "Show all".

### Tile

An outlined packet with the photo or poster, the title, a line of facts and the forks.

- **Facts:** rating with count in chilli, servings, up to two tags in soft ink.
- **Foot:** pinned to the bottom under a rule-colored line: fork rows (wide, up to three), fork pills (narrow, up to two) or "No forks yet". If there are more, a chilli link says "n more forks" and opens the recipe at its full fork list.
- **Click area:** the title link covers the whole tile. Fork links lie above it.
- **Focus:** the title link outlines the whole tile, 5px away.

### Ingredient Poster

The site's signature. Where a dish has no photo, its first ingredients stand at the bottom left of a colored ground in uppercase packet print, each line as large as its length allows.

- A tile shows three lines, a wide tile up to five from 704px, the recipe page up to five.
- A fork starts with the ingredients that it added or changed.
- It is decoration for the eye and hidden from screen readers.

### Dish Photo

Fills its frame (`object-cover`). A generated picture always carries the label "AI image": white on ink, 1rem bold, 10px from the lower left corner. The label is the whole visible marking; no file carries a watermark, only a machine-readable AI note in its metadata.

The picture comes as WebP in several widths (`srcset`); each place states in `sizes` how wide it shows it. The first photo of a page loads with high priority, the first three tiles load eagerly, all others when they come near.

### Forks

- **Fork mark:** a small yolk label at the start of each fork. "Top 1" to "Top 3" for the first three, but only if rated; otherwise the fork icon. "Other versions" on a fork's page always uses the icon, because that list leaves out the current version and so has no true ranks.
- **Fork row** (wide tile): mark, name and rating on ground, 6px apart, yolk on hover.
- **Fork pill** (narrow tile): fork icon and name on ground with a 2px outline, yolk on hover.
- **Fork table** (recipe page): cells with 2px ink lines under a "Forks (n)" or "Other versions (n)" tab. One to three columns from 1024px, one below. With more than three versions a full-width button opens the rest.
- **Name of a fork:** its own title, or, if that is the same as the dish's, what it changed: "With ...", "without ...", "... instead of ...".
- **Lineage in the header:** a fork icon with "Forked from" and a link to the original, and the changes in ink on a yolk label.

### Boxes with Tabs

- **Ingredients:** name at the left, amount in 800 at the right, divided by 2px ink lines; an amount too long to stand beside the name goes below it. The tab says for how many servings. The kitchen puts amounts below the names in two columns instead.
- **Steps:** a 40px ink number box, the text, then the amounts it needs in soft ink. Divided by rule-colored lines.
- **Needed ingredient:** yolk behind the words, flat. In the kitchen a tilted yolk label means a change; here it is only something to read.
- **Timer badge:** stopwatch icon, duration (from an hour on as "1 h 30 min" or "24 h") and label on halftone yolk with a 2px outline. It is information, not a control.

### Fields

White, 3px ink outline, 12px radius, 1.125rem text, soft ink placeholder, no edge. The label stands above in Label weight at 1.125rem. The comment field is at least 112px high and shows the characters left from 100 downwards.

### Ratings and Reviews

- **Rating summary:** filled star, average with one decimal, and the count in brackets where there is room. It takes the color of its surroundings. Without ratings nothing is shown, never a zero.
- **Reviews box:** a 48px star, the large average and the number of ratings.
- **Rate:** five 36px chilli stars, outlined or filled, which are radio buttons underneath. They fill up to the pointer.
- **Comments:** name in bold, date in soft ink, text in Body. Deleting asks once, in place.
- **Problem:** a chilli warning icon with a bold chilli sentence. No box, unlike the kitchen's problem note.

### Page States

- **Loading:** outlined tiles or boxes with rule-colored bars (6px radius); on chilli the bars are 30% white. A recipe opened from the cookbook shows its header at once and loads only the body.
- **Empty, no match, missing:** centered heading in Display, one sentence, and a button where there is a way on.

### Footer

Chilli with the mascot, the tagline and one sentence with a link to the kitchen.

## Do's and Don'ts

### Do:

- **Do** show a dish's forks wherever the dish is listed, with the fork icon or a "Top n" mark.
- **Do** use the ingredient poster when there is no photo.
- **Do** label every generated picture "AI image".
- **Do** size titles by their longest word, and test them with long compounds and hyphenated names.
- **Do** set `lang` on recipe text, and the site's `lang` on its own words inside it.
- **Do** put `.on-chilli` on a chilli area with controls, so the focus outline is white.
- **Do** keep text at 1.125rem or larger; 1rem only for bold marks, pills and the image label.
- **Do** give every new animation a reduced-motion version.
- **Do** change a shared token in the kitchen and here at the same time.

### Don't:

- **Don't** put the solid edge on boxes, fields or narrow tiles at rest.
- **Don't** add soft shadows.
- **Don't** show "Top n" for a version without ratings, or a rating of zero.
- **Don't** use a chilli poster on the red recipe header.
- **Don't** tilt or dash yolk labels; in the kitchen that means a change to the recipe.
- **Don't** bring the kitchen's cook mode type sizes or dock to the site.
