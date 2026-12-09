---
name: BAC Wrapped
description: Un año de plata contado como una ruta de bus, rótulo por rótulo. No oficial.
colors:
  ink: "oklch(0.24 0.06 266)"
  cream: "oklch(0.98 0.03 96)"
  paper: "oklch(0.965 0.012 96)"
  bac-red: "oklch(0.579 0.234 23.9)"
  white: "oklch(1 0 none)"
  fluor: "oklch(0.92 0.2 118)"
  tomato: "oklch(0.5 0.2 29)"
  cobalt: "oklch(0.45 0.2 264)"
  mandarin: "oklch(0.78 0.17 62)"
  guava: "oklch(0.73 0.18 358)"
  jade: "oklch(0.45 0.1 176)"
  night: "oklch(0.23 0.06 272)"
  sun: "oklch(0.9 0.17 98)"
  sky: "oklch(0.78 0.12 232)"
  mint: "oklch(0.87 0.1 168)"
  plum: "oklch(0.22 0.08 342)"
  maroon: "oklch(0.36 0.12 20)"
  danger: "oklch(0.52 0.2 27)"
  success: "oklch(0.5 0.13 156)"
typography:
  display:
    fontFamily: "Anybody, 'Arial Narrow', system-ui, sans-serif"
    fontSize: "clamp(3rem, 20cqi, 14rem)"
    fontWeight: 900
    lineHeight: 0.92
    letterSpacing: "-0.02em"
    fontVariation: "'wdth' 50..150, fitted per line"
  headline:
    fontFamily: "Anybody, 'Arial Narrow', system-ui, sans-serif"
    fontSize: "clamp(2rem, 12cqi, 8.5rem)"
    fontWeight: 800
    lineHeight: 0.92
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Anybody, 'Arial Narrow', system-ui, sans-serif"
    fontSize: "clamp(1.5rem, 8cqi, 5.5rem)"
    fontWeight: 800
    lineHeight: 1.12
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "clamp(1rem, 0.951rem + 0.217vw, 1.125rem)"
    fontWeight: 400
    lineHeight: 1.45
    letterSpacing: "0em"
  label:
    fontFamily: "'Overpass Mono', ui-monospace, monospace"
    fontSize: "clamp(0.75rem, 0.726rem + 0.109vw, 0.8125rem)"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "0.04em"
    fontFeature: "'tnum' 1, 'zero' 1"
rounded:
  xs: "0.25rem"
  sm: "0.5rem"
  md: "0.875rem"
  lg: "1.5rem"
  pill: "999px"
spacing:
  3xs: "0.125rem"
  2xs: "0.25rem"
  xs: "0.5rem"
  sm: "0.75rem"
  md: "1rem"
  lg: "clamp(1.25rem, 1.152rem + 0.435vw, 1.5rem)"
  xl: "clamp(1.75rem, 1.457rem + 1.304vw, 2.5rem)"
  2xl: "clamp(2.5rem, 1.913rem + 2.609vw, 4rem)"
  3xl: "clamp(3.5rem, 2.522rem + 4.348vw, 6rem)"
components:
  button-primary:
    backgroundColor: "{colors.fluor}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0.875rem 1.5rem"
    height: "3rem"
  button-primary-hover:
    backgroundColor: "oklch(0.791 0.172 118)"
  button-quiet:
    backgroundColor: "oklch(0.491 0.188 22.3)"
    textColor: "{colors.cream}"
    rounded: "{rounded.pill}"
    padding: "0.875rem 1.5rem"
    height: "3rem"
  placard:
    backgroundColor: "{colors.fluor}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "1rem 1.25rem"
  fare-sticker:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.fluor}"
    rounded: "{rounded.pill}"
    padding: "0.25rem 0.75rem"
  dropzone:
    backgroundColor: "{colors.cream}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "2.5rem 1.5rem"
---

# Design System: BAC Wrapped

## Overview

**Creative North Star: "El rótulo de bus"**

Every Costa Rican reads a bus before it stops: a stack of bright boards behind the windshield, each one a single colour with the names of the stops cut from vinyl and stretched to fill the board edge to edge. A year of money is told the same way. The year is a route, each story is a stop, and each fact arrives as a placard: one drenched colour, one message, letters fitted to the full width of the board. Around the placards runs the livery, the painted stripes of the bus itself, which never stop moving while a story plays.

The system is daylight, flat and loud. Colour is the surface, not an accent on it. There is no gradient, no blur, no glow and no texture: vinyl on a board is flat, and the life comes from width, weight, scale and movement. The type does what sign cutters do, squeezing a long name narrow and pulling a short word wide so both end at the same edge. The stories are the full expression of this world; the shell (the upload flow and the working states) is the same world at rest: one red board from edge to edge, cream lettering for the headings, cream placards for everything that is read, and fluor for what is chosen and for the one action, built for getting a task done.

It is not Spotify Wrapped's dark ground with prismatic blurred arcs, not YouTube Recap's toys, stationery and speech bubbles, and not a BAC product: the shell wears BAC's red by the owner's decision, with none of the bank's logo, wordmark or trade dress, and the footer says so. It is not a neobrutalist page either: no black outlines, no hard offset shadows, no boxes inside boxes.

**Key Characteristics:**
- One drenched board colour per story, chosen from eight themes.
- Headlines set in Anybody with each line's width axis fitted to the board, 50 to 150.
- Livery stripes keep a fixed footprint at the edges and are always in motion; no band passes behind text or behind the player's chrome.
- Every headline figure is built up before it lands: question, run, hold, impact, echo.
- Stories sit side by side and change like the faces of a box turning: swiped with the finger, or turned by a tap, an arrow or the clock.
- The route line with its stops is the player's progress and nothing else.
- Flat. One contact shadow exists, under a card while it turns.

## Colors

Sixteen cuts of vinyl. A theme picks one as the board, one as the ink, one accent and two livery stripes.

### Primary
- **Rótulo Fluor** (`fluor`): the hi-vis yellow-green of the classic placard. Ground of the cover and summary, and the ink of the night theme. It is the colour the product is remembered by.
- **Tinta** (`ink`): a navy so deep it reads as black next to fluor, but never pure black. Text on every light board, and the ground of dark chips.

### Secondary
- **Tomate** (`tomato`), **Cobalto** (`cobalt`), **Mandarina** (`mandarin`), **Guayaba** (`guava`), **Jade** (`jade`): the other boards. Each owns whole stories as a ground. Cobalt is also the accent of the ticket theme.
- **Último bus** (`night`): the one dark board, kept for night-time and after-hours stories.

### Tertiary
- **Sol** (`sun`), **Cielo** (`sky`), **Menta** (`mint`), **Ciruela** (`plum`), **Marrón** (`maroon`): stripe and second-ink colours. They never become a ground.

### Neutral
- **Rojo BAC** (`bac-red`, `oklch(0.579 0.234 23.9)`, `#E4002B`): the board of the shell, that is the upload page and the working states, and of the favicon and the browser theme colour. It is BAC Credomatic's brand red, used by the owner's decision (2026-12). Source: BAC's own stylesheet on `www.baccredomatic.com`, which declares `--color-PrimaryBackgroundBrand: #e4002b` and `--color-PrimaryIconBrand: #e4002b` (read from the Wayback Machine capture of 2026-12-05, `web.archive.org/web/20261205160325cs_/https://www.baccredomatic.com/sites/default/files/css/css_RBgNRRWoIe7Lx14U9QT3yhaQZjUWysSY5M8TMsiIDAY.css`). It never becomes a story's board.
- **Tiquete** (`paper`): the warm pale ground of the share sheet (`ticket` theme).
- **Crema** (`cream`): text on dark and saturated boards, the shell included, and the surface of the drop area. Used in place of white so type sits in the same light as the board.
- **Blanco** (`white`): surfaces on the ticket theme and one livery stripe on fluor. Never text.
- **Peligro** (`danger`) and **Listo** (`success`): status on pale surfaces only, always with a label or icon. Never red on the red board: a file's error is read on the cream placard of the file list.

### Themes

Set with `data-theme` on the story frame. Each defines `--color-bg`, `--color-fg`, `--color-accent`, `--color-on-accent`, `--color-surface`, `--color-on-surface`, `--color-stripe-a`, `--color-stripe-b`; muted text, hairlines and hover states are derived with `color-mix(in oklch, …)`.

| Theme | Board | Ink | Accent | Stripes | fg/bg contrast |
|---|---|---|---|---|---|
| shell (`:root`) | BAC red | cream | fluor | cream, maroon | 4.6 |
| `ticket` | paper | ink | cobalt | fluor, tomato | 15.0 |
| `fluor` | fluor | ink | cobalt | cobalt, white | 13.5 |
| `tomato` | tomato | cream | sun | sun, maroon | 6.0 |
| `cobalt` | cobalt | cream | fluor | fluor, sky | 7.4 |
| `mandarin` | mandarin | ink | cobalt | ink, cream | 7.8 |
| `guava` | guava | plum | plum | fluor, plum | 6.8 |
| `jade` | jade | cream | mandarin | mandarin, mint | 6.5 |
| `night` | night | fluor | guava | guava, sky | 13.9 |

Contrast figures were computed from the token values, not measured on a render.

### Named Rules
**The One Board Rule.** A story has one ground colour from edge to edge. A second board colour may appear only as a placard, a chip or a stripe sitting on it, never as a second region of ground.

**The Cut Vinyl Rule.** Every colour is flat. No gradients, no transparency over imagery, no glow. A tint is made with `color-mix()` against the board, so it stays in the board's light.

**The Neighbour Rule.** Two consecutive stories never share a theme.

## Typography

**Display Font:** Anybody (with Arial Narrow, system-ui)
**Body Font:** Overpass (with system-ui)
**Label/Mono Font:** Overpass Mono (with ui-monospace)

**Character:** Anybody is a sign cutter's face: one design that runs from half width to one and a half, so a stack of lines can all end at the same edge. Overpass comes from highway signage lettering and stays plain and legible at small sizes on saturated grounds. Overpass Mono sets what is data: dates, masked card labels and counts in a column.

### Licences

All three are self-hosted from `public/fonts/` as Latin-subset variable WOFF2. The licence text ships beside each file.

| Family | File | Axes | Source | Licence |
|---|---|---|---|---|
| Anybody | `Anybody-VF.woff2` | `wdth` 50–150, `wght` 100–900 | Etcetera Type Co, github.com/Etcetera-Type-Co/Anybody | SIL Open Font License 1.1 (`Anybody-OFL.txt`) |
| Overpass | `Overpass-VF.woff2` | `wght` 100–900 | Red Hat, github.com/RedHatOfficial/Overpass | SIL Open Font License 1.1 (`Overpass-OFL.txt`) |
| Overpass Mono | `OverpassMono-VF.woff2` | `wght` 300–700 | Red Hat, github.com/RedHatOfficial/Overpass | SIL Open Font License 1.1 (`OverpassMono-OFL.txt`) |

Subset: Basic Latin, Latin-1, `ı Œ œ`, dashes, curly quotes, `• … ‰ ‹ ›`, `₡ € ™ −`, and `← ↑ → ↓` (arrows exist in Overpass only; Anybody has none). Anybody has no italic in this build.

### Hierarchy
- **Display** (900, `--story-text-figure` to `--story-text-mega`, 0.92): the one figure or name a story exists for. Width fitted.
- **Headline** (800, `--story-text-headline`, 0.92): fitted placard lines; the cover and the persona.
- **Title** (800, `--story-text-title` in stories, `--text-2xl` to `--text-3xl` in the upload flow, 1.12): teaser lines, list headings, page headings.
- **Body** (400 and 700, `--story-text-body` and `--story-text-lead` in stories, `--text-base` elsewhere, 1.45): sentences. Measure capped at 62ch outside stories.
- **Label** (Overpass Mono 500, `--story-text-note` or `--text-xs`, tracking 0.04em, tabular figures with slashed zero): dates, ranks, masked labels, units.

### Named Rules
**The Fitted Line Rule.** A display or headline block is a stack of lines that all span the same inline size. Each line gets its own `font-stretch` between 50% and 150% so it reaches the edge; the font size of the block is shared. If a line cannot fit at 50%, it wraps to a new fitted line; it never shrinks below the block's size and never overflows.

**The Sentence Case Rule.** Placard names of merchants, cities and months may be all caps. Sentences are sentence case. Nothing is letter-spaced wider than 0.04em.

**The Figures Rule.** Money and counts use tabular figures. A count-up never changes its width while it runs.

## Layout

Two layouts share one token file.

**Stories** are a 9:16 frame that declares `container-type: size`. Everything inside is sized in container units through the `--story-*` tokens, so a phone, the centred desktop frame and the 1080×1920 poster are the same composition at different scales. The frame has a gutter of 6cqi, a top safe band of 11cqb for the route line and controls and a bottom safe band of 14cqb for the share bar. Content hangs from the left gutter: fitted blocks are flush left and span to the right gutter, or stop short of it where a livery band runs. Centred composition is the exception, used for the count-up. On viewports wider than the frame, the frame sits centred with rounded corners (`--radius-lg`) on a flat near-black surround, `--vinyl-ink` mixed halfway to black: darker than any board, so the surround never competes with the story and never changes with it. Nothing else sits beside the frame.

**The upload flow** is a single column, at most 68rem wide with a text measure of 62ch, on the UI scale (`--text-*`, `--space-*`). It is one screen: heading, drop area with the timetable of what was loaded as its stub, the cardholder choice when the statements name more than one, consent choice, start button, in that reading order. Anything to read at body size sits on a cream placard (the drop area and its stub, each option); only the heading, the legends, the lead, the buttons and the footer are lettered straight onto the red, because small cream type on the red was hard to read (owner's review, 2026-12). Spacing separates the groups: `--space-2xl` between groups, `--space-sm` inside.

Breakpoints are not used. Fluid `clamp()` tokens and container units cover every width.

## Elevation & Depth

Flat. Depth is stacking order and overlap: a placard that sits in front covers the one behind, the way boards overlap in a windshield. The board in front is the newest and carries the strongest contrast; boards behind it lose contrast by mixing toward the ground.

### Shadow Vocabulary
- **Contact** (`--shadow-contact`): under a merchant card only while it is lifted or turning.
- **Lift** (`--shadow-lift`): under the drop area while a file is dragged over it, and under the share sheet.

### Named Rules
**The No Resting Shadow Rule.** Nothing casts a shadow at rest.

## Shapes

Boards are rectangles with a small soft corner (`--story-radius-board`, about 12px on a phone); they are never circles or blobs. Controls are pills. Stickers, the only round shape, are small filled circles or pills that carry one figure or unit. Two small holes near the top corners mark a placard that can be turned over. Livery stripes are the only curves: bands of constant width that run in parallel, two or three together, along a straight diagonal or one long arc, entering and leaving through the frame edge. Lines are 1px hairlines, 2px rules and a 3px route line; there are no outlines around boards.

## Components

### Buttons
Plain, large and obvious.
- **Shape:** pill, 3rem tall, Overpass 700 at `--text-base`.
- **Primary:** `--color-accent` ground with `--color-on-accent` text: in the shell, a fluor pill with ink text. One per screen.
- **Quiet:** its ground taken one step darker (the red mixed 40% toward `maroon`) with `--color-fg` text; on the cream placard, ink at 10%.
- **Hover / Focus / Press:** in the shell, hover takes the accent 14% toward black on its own hue (toward the ink, fluor would pass through green), only on fine pointers; press takes it 26% and scales to 0.97 in 80ms; focus is a 3px outline in `--color-focus` offset 3px (cream on the red, ink on the cream placard). A disabled primary is only its outline, 2px dashed cream with a cream label, so it stays readable.

### Placard
The unit of every story.
- **Shape:** rectangle, `--story-radius-board`, padding 4cqi.
- **Colour:** `--color-surface` with `--color-on-surface`, or any vinyl board colour with its paired ink when several placards are ranked together.
- **Type:** fitted Anybody lines, optionally one label line in Overpass Mono.
- **Motion:** drops into place from above over `--duration-beat` with `--ease-detent`; ranked placards arrive `--stagger-row` apart.

### Fare sticker
A pill or circle, ink on board or board on ink, holding one amount, rank or unit in Anybody 800. Never holds a sentence.

### Route line
The player's progress. A 3px line across the top with one stop per story: passed stops are solid, the current leg fills as the story plays, later stops are `--color-route-track`. It takes its colour from the story's ink and is never used as decoration inside a story.

### Livery
The background art. A set of three parallel bands (thick, medium, pinstripe) in `--color-stripe-a` and `--color-stripe-b`, drawn as SVG strokes along one of five patterns: `sweep`, `arc`, `speed`, `chevron`, `rail`. Each pattern has a fixed footprint at the edge of the frame and never leaves it.
- **Clear of text:** no band passes behind text set on the ground. Text stays out of the footprint with a 1.5cqi margin, or sits on a board.
- **Clear of the chrome:** no band passes behind the route line, the wordmark, the close button, the pause pill or the share bar. There the livery gives way, never the chrome.
- **Draw-in:** bands draw along their path over `--duration-stripe`, thick band first.
- **Travel:** short cuts in the board colour run along every band for as long as the story plays, each band at its own speed and neighbours in opposite directions. The bands themselves do not slide.
- **Kick:** at an impact the bands swell and the cuts surge ahead over `--duration-reveal`, inside the footprint's margin.

### Drop area
A cream placard on the red board, with a 2px dashed border in its own ink at 45% and `--radius-lg`. Everything on it is set in ink, the line that says the PDFs stay on the device included. Dragging a file over it turns the placard fluor with a solid ink border and adds the lift shadow. It is also a button that opens the file picker.

### File row
What was loaded is a timetable that hangs from the drop area as its stub: the same cream and the same dashed border, under the placard's dashed lower edge, with no gap between them. The months are columns and the two kinds of statement are rows, so the rows' names are the legend. Each cell holds one mark in the placard's ink: a solid square for loaded, half a square for some of the cards or accounts of that kind, a hollow square for expected and not loaded, a point for nothing expected. A month is its whole column; the open one is cut from fluor, and its statements open under the table, each with its file name and a remove button. Months of another year follow after a hairline, under their own month, with one line that says whether they count. The year is a mono label at the table's corner. There is no count; `Leyendo 2 de 3…` shows only while files are read. Under the table only what needs attention is a line, split by hairlines in the placard's ink: a file being read with AI, a file that could not be used (the reason in `--color-danger` with an icon), a statement that may be incomplete.

### Choice
One cream placard per option, side by side: two across on a phone, more where there is room. The option's name is set in Anybody beside a drawn mark (an ink ring, filled when chosen); the chosen placard is cut from the accent, fluor with ink text. Text is kept to one short line; what leaves the device and what stays are stickers under a labelled icon (`Se envía`: filled ink stickers; `No se envía`: outlined ones), not sentences. Under forced colours the native controls come back and every placard takes a border. No toggle. The cardholder choice uses the same placards with checkboxes: one per cardholder, all chosen at first, the name as the label and one line of detail under it.

### Motion grammar
- **Turn:** stories change by turning like two faces of a box hinged on their shared edge, the face turning away darkened a little. The native horizontal scroll drives it, so it follows the finger and a programmatic smooth scroll plays the same turn; at rest no story carries a transform. The top band stays still; the share bar turns with its story. Under reduced motion the change is instant with a 150 ms fade.
- **Drop:** placards and fitted lines arrive from above with one small overshoot (`--ease-detent`).
- **Stretch:** a fitted line animates its width axis from 50% to its fitted value as it lands.
- **Count:** figures count with `--ease-count`; reaction words land with `--ease-snap`.
- **Build-up:** a headline figure is never shown at its final value at once. Its slot arrives empty with the word that says what is counted (question); it rolls or counts for at least 2.2 s, slowing, digits locking one by one from the last to the first (run); it hangs one step short for about half a second (hold); it lands with a punch, a livery kick and a nudge of the frame (impact); nothing new arrives for half a second, then the supporting lines (echo).
- **Turn:** cards rotate on their vertical axis in `--duration-flip`.
- **Travel:** cuts run along the livery bands continuously; after a story settles it is the only motion.
- With `prefers-reduced-motion`, every story shows its settled composition, changes are 150ms fades, counts show the final figure with no impact, livery is solid and still.

## Do's and Don'ts

### Do:
- **Do** give each story one board colour edge to edge and pick it from the eight themes.
- **Do** fit every display line to the block's width with `font-stretch` between 50% and 150%.
- **Do** keep every livery band clear of text: move the text out of the footprint or set it on a board.
- **Do** keep every livery band out from behind the route line, the wordmark, the close button, the pause pill and the share bar.
- **Do** give every headline figure its build-up before the supporting lines appear.
- **Do** write colours as `oklch()` tokens and derive tints with `color-mix(in oklch, …)`.
- **Do** size everything inside a story with the `--story-*` tokens so the share poster is the same composition.
- **Do** label "no oficial" wherever the product name appears on a share image.

### Don't:
- **Don't** use gradients, blur, glow, glass or grain.
- **Don't** use black outlines or hard offset shadows; this is not a neobrutalist system.
- **Don't** use BAC's logo, lion mark, wordmark shapes or any other bank trade dress. The shell's red is BAC's by the owner's decision; nothing else of the bank's is used, and the red never becomes a story's board.
- **Don't** mix a tint of cream or ink across the red in `oklch`: the hue travels through orange or green. Tint with transparency, or take the red darker toward `maroon`.
- **Don't** put the dark `night` theme on more than two stories in a run.
- **Don't** put a small label above a heading. The heading says it.
- **Don't** use emoji or Unicode symbols as icons; icons are authored SVG at one 2px stroke.
- **Don't** request a remote font.
