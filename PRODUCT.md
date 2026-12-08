# Product

<!-- impeccable:product-schema 1 -->

Source of this record: the owner's written brief (2026-12). No interview round was held; the brief was treated as the owner's answer. Lines marked `[inferred]` are decisions taken where the brief is silent and are open to correction.

## Platform

web

## Users

Customers of BAC Credomatic in Costa Rica who receive monthly statement PDFs by e-mail: credit card statements, bank account statements, or both. They open the site on a phone, in December or January, out of curiosity about their own year, and they expect to send what they find to a WhatsApp group or post it as an Instagram story. `[inferred]` Primary age band 20 to 40, comfortable with SINPE Móvil and with Spotify Wrapped as a format.

They are not doing budgeting or accounting. The job is: "show me my year in money as something fun to watch and worth sharing".

## Product Purpose

BAC Wrapped turns the statement PDFs a person loads in the browser into a year in review, told as animated 9:16 stories with a shareable image per story.

Success: a person loads their statements, watches the stories to the end, laughs or winces at least once at something true about their own habits, and shares at least one image.

## Positioning

- It reads the statements the bank already sends. No bank login, no account linking, no sign-up.
- Every number is computed in the browser from the PDFs. The PDFs never leave the device.
- It answers what the bank does not: how much went to bars, restaurants, delivery, subscriptions, travel, and what the person's own SINPE Móvil memos say about them.
- It is unofficial: a personal project, not a BAC product.

## Operating Context

- Input: one PDF per month per product family, as e-mailed by BAC. Credit card statements (several cards per PDF, about 18 pages) and bank account statements (several accounts per PDF, about 6 pages). Two currencies everywhere, CRC and USD. Statements carry dates, not times of day, and no exchange rate.
- A typical full load is 12 to 24 PDFs for one year. A partial load (one statement type, a few months) still produces a Wrapped; stories whose data is missing are skipped.
- Flow: load PDFs, choose whose purchases count when the statements name more than one cardholder (additional cards), choose whether to use AI, wait through three working phases (reading statements, classifying merchants, writing the story), watch the stories, share.
- Sharing target: 1080×1920 images, one per story, plus a summary image.
- Language: Spanish with Costa Rican voseo ("Subí", "Mirá", "Gastaste", "vos"). Amounts in es-CR format (₡ and $).

## Capabilities and Constraints

- In the browser: PDF parsing, every figure, rendering, share images.
- Through the site's own Worker to OpenRouter, only if the person accepts:
  1. merchant descriptors and their `Lugar` column, to get a clean name, a category, online or in person, and country and city;
  2. an anonymous digest of aggregates plus SINPE Móvil free-text memos, to get copy: a persona, a teaser per story, a nickname per month, three to five teasing observations, a forecast.
- Never sent: holder name, account or card numbers, IBANs, references, the PDFs.
- The AI never supplies a number. Any AI line that cites a figure absent from the digest is discarded.
- Declining AI still yields a full Wrapped from the local merchant dictionary and built-in copy.
- 23 stories in a fixed order (`src/stories/ids.ts`); a story is skipped when its data is null.
- Every story needs a text alternative.
- Deployed as a Cloudflare Worker with static assets. No server-side storage of user data.
- Stack is fixed by the repository: Vite, React, TypeScript, plain CSS, GSAP.
- Undecided: background music. `[inferred]` None in the first release; the player reserves no mute control.
- Undecided: whether a Wrapped can be reopened later. `[inferred]` Not persisted; closing the tab discards it.

## Brand Commitments

- Name: BAC Wrapped. It must never read as an official BAC product: no BAC logo, wordmark or trade dress, and a visible "no oficial" note wherever the name appears next to a share footer. The shell (upload page, working states, favicon, browser theme colour) uses BAC's brand red by the owner's decision (2026-12); the stories do not, and the page footer states that the project has no relation to the bank.
- Voice: second person, voseo, playful, one joke per beat, never scolding. Money is treated as a story about the person, not as a verdict on them.
- The look must not borrow Spotify Wrapped's dark prismatic identity or YouTube Recap's toys and stationery identity. Both are format references only.
- Fonts are self-hosted and open-licence. No remote font or tracker requests.

## Evidence on Hand

- The owner's 24 real statements from 2026 (`demo-data/`, git-ignored) verify the formats. They are private: nothing from them may appear in source, fixtures, docs or share images.
- Format research: YouTube Recap 2026 and Spotify Wrapped 2026 stills and notes (`artifacts/`, git-ignored).
- A synthetic sample Wrapped (`src/sample/wrapped.ts`) is the only demonstration data. It must be labelled as an example wherever a visitor could take it for real.
- No testimonials, user counts, press or benchmarks exist. None may be invented.

## Product Principles

1. The person's own data is the show. Chrome, branding and decoration step back from it.
2. Tease, then reveal, then settle. Never a static dashboard.
3. Honest about the split: what is computed on the device and what, if accepted, is sent, stated once at the moment of choosing.
4. Every story stands alone as an image a person would not be embarrassed to post: amounts are shown only where the story is about them, and never account identifiers.
5. A partial load is a normal load. Missing data removes a story; it never produces an empty or apologetic one.

## Accessibility & Inclusion

- `[inferred]` WCAG 2.2 AA for the upload flow and player chrome.
- Stories pause on hold, navigate by tap and keyboard, and expose their full content as text.
- With `prefers-reduced-motion`, stories render their settled composition with fades only; count-ups show the final figure.
- Meaning never rests on colour alone: categories and ranks carry a label or number.
