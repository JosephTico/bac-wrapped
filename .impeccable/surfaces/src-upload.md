---
version: 1
slug: "src-upload"
primary_target: "src/upload"
related_targets: []
---

# Upload flow and working states

Scope: `src/upload`. Visitor mode: Operate.

Task: load one or more statement PDFs, choose whether AI is used, start, and wait through three phases (reading statements, classifying merchants, writing the story). Frequency: once or twice a year. Important states: empty, files listed, a file that could not be read, drag-over, AI accepted or declined, each working phase, AI failure (continues with built-in copy), nothing usable loaded.

Constraints: the consent choice states what is sent and what is never sent, once, at the choice. No sign-up, no modal. One primary action per screen.

Composition: one column on a BAC-red board (`--vinyl-bac-red`, the owner's decision), cream lettering, the drop area a cream placard, fluor as the only accent, heading in Anybody, everything else in Overpass. The product name is the page heading, fitted. No BAC logo or wordmark shapes; the footer states the project has no relation to the bank.

Unresolved: none.
