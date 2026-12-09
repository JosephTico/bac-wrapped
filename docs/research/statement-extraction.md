# Reading statements from unsupported banks with AI: experiment and recommendation

Two rounds, both run on 8 December 2026 against the 59 statement PDFs in `demo-data/`. Round two tests the pathway the product now runs and searches for a better combination under a price limit. Round one, kept below as history, chose the route and the first models. The harness is in `scripts/compat-lab/`, and the raw outputs are under `artifacts/tmp/compat-lab/` (git-ignored). This report gives structure, counts and scores only.

## After the fixes (real check, 8 December 2026, 21:55)

Round two led to three changes, and this real run checks them together:

1. **The mapper** (`src/parser/compat/map.ts`) now merges a card payment that the bank prints split in two into one payment. It also dates a debit-card purchase by the purchase date printed at the start of its description, as the parsers do. The card payments check changed with it.
2. **The text prompt** no longer says that a statement with no movements should come back with an empty `rows` array. That sentence made DeepSeek return empty readings on two providers. The image prompt keeps a version of it.
3. **The second text model** is now GPT-6 Luna (`openai/gpt-6-luna`, effort `none`) instead of GLM 5.3 Flash. DeepSeek V4.1 Flash still reads first.

The product's pathway was run once, in process as in round two, on the 12-file sample. The sample covers every bank, including the Banco Nacional and Promerica files. Each cell shows round two's real run on the same files, then this run.

| Bank | Files | Rows right | Precision | Extra rows | Files identical to the parser | Second readings | Empty first readings | Cost per file (US$) | Seconds per file (worst) |
|---|---|---|---|---|---|---|---|---|---|
| BAC card | 2 | 98.0% → **100%** | 96.0% → **100%** | 12 → 0 | 1 → 2 of 2 | 2 → 1 | 0 → 0 | 0.0256 → 0.0156 | 135 (187) → 61 (62) |
| BAC account | 2 | 100% → 98.1% | 100% → 98.1% | 0 → 2 | 2 → 1 of 2 | 1 → 1 | 0 → 0 | 0.0054 → 0.0049 | 23 (38) → 28 (40) |
| BCR | 1 | 100% → 100% | 100% → 100% | 0 → 0 | 1 → 1 of 1 | 0 → 0 | 0 → 0 | 0.0017 → 0.0032 | 10 → 18 |
| Banco Nacional | 1 | 75.0% → **94.4%** | 75.0% → 94.4% | 9 → 2 | 0 → 0 of 1 | 0 → 0 | 0 → 0 | 0.0018 → 0.0037 | 7 → 13 |
| Promerica | 1 | 94.1% → 94.1% | 88.9% → 88.9% | 2 → 2 | 0 → 0 of 1 | 0 → 1 | 0 → 0 | 0.0033 → 0.0027 | 6 → 11 |
| Davibank | 2 | 100% → 100% | 100% → 100% | 0 → 0 | 2 → 2 of 2 | 0 → 0 | 0 → 0 | 0.0009 → 0.0007 | 1 → 2 |
| Davivienda | 3 | 92.9% → **96.4%** | 83.9% → **90.0%** | 5 → 3 | 1 → 1 of 3 | 1 → 2 | 0 → 0 | 0.0017 → 0.0027 | 6 (7) → 7 (11) |
| **All 12** | **12** | **96.6% → 98.9%** | **94.8% → 98.3%** | **28 → 9** | **7 → 7 of 12** | **4 → 5** | **0 → 0** | **0.0063 → 0.0050** | **29.9 (187) → 20.3 (62)** |

**The real run confirms the estimate.** Put together from round two's saved readings with the new mapper, DeepSeek then Luna on these 12 files was estimated at 98.5% of rows right, 97.9% precision, 11 extra rows and 7 files identical. The real run gave 98.9%, 98.3%, 9 and 7. In round two the put-together numbers ran about a point high; here the real run came in slightly better, within the noise. Per file the run was cheaper and faster than round two, mainly because the long card statement no longer waits for GLM. The costs OpenRouter reported for the calls add up to US$0.060, while the key's usage rose by US$0.036 over the run. As in round one, the reported costs run higher than what the key was billed.

What the run still got wrong, as run (9 extra and 6 missed rows):

- **Two payments to a card, read as money in** (BAC account bank-05). Both rows leave the account, but the reading the device kept has them as credits. This is new compared with round two's run of the same file.
- **Two Banco Nacional transfers, dated a day or two early.** The model called them purchases, so the purchase-date rule took the date at the start of their description, while the parser dates transfers by the date column. *Fixed since* (see below).
- **Split payments.** On Davivienda, the extra row was the bank's copy of the interest reversal in its payments table, which the parser keeps only in the interest section. *Fixed since.* On Promerica, the model returned the split as two payment rows with the same date and description. Rows alone cannot tell that from two real payments on one day, so it stays.
- **Seconds** for the small files went up (BCR 10 → 18 s, Banco Nacional 7 → 13 s). Each was a single DeepSeek call, so this is most likely the provider's speed at the time, not the pathway.

**Two more mapper fixes, scored without new calls.** After this run, StatementParser changed the mapper twice more:

- a leading date counts only when no `/` follows it, which is the Banco Nacional parser's rule for debit-card purchases;
- an interest credit that follows a payment is dropped when the same reading has a later interest credit with the same amount, currency and card.

I put this run's saved readings through today's mapper and checks again, with the device's rule for choosing between the first and second reading (`LAB_REMAP=1` in `score2.lab.ts`). I did the same with round two's readings of the same files.

| Same 12 files, today's mapper and checks | Rows right | Precision | Extra rows | Files identical to the parser | Banco Nacional | Davivienda extra rows |
|---|---|---|---|---|---|---|
| This run's readings (DeepSeek, then Luna; new prompt) | **99.2%** | **99.1%** | **5** | **9 of 12** | 36/36 | 1 |
| Round two's readings (DeepSeek, then GLM; old prompt) | 99.6% | 99.4% | 3 | 10 of 12 | 36/36 | 1 |

So the accuracy gain comes from the mapper. The switch to Luna and the prompt change are neither better nor worse on these files beyond the noise; the difference between the two rows is the bank-05 direction error. What the switch brings is a lower cost per file and a shorter worst case. The prompt change is aimed at the empty first readings, which hit 4 of 44 files in round two. These 12 files had none in either run, so this check cannot show whether the change helps. What remains: the bank-05 payments (2 rows), the Promerica split (2), and one Davivienda row.

Not checked again: the other 47 files, images, and repeatability of this configuration.

## The answer (round two)

**Keep what the product runs today.** For a PDF with text, the device builds the masked layout text. DeepSeek V4.1 Flash reads it first, the device checks the answer, and GLM 5.3 Flash reads it a second time only when a check fails. I measured every cheap alternative: other pairs and orders, two models that must agree, Markdown tables, three local converters, and two prompt variants. None beat today's pathway by more than the difference between two runs of the same model, which is about one point of recall.

| Input | Best combination for the price | Measured on | Rows right (recall) | Rows that are real (precision) | Files read perfectly | Cost per file | Seconds per file (worst) |
|---|---|---|---|---|---|---|---|
| PDF with text | **today's pathway**: device layout text, DeepSeek V4.1 Flash, GLM 5.3 Flash as second reading | all 59 files, 6 banks, 2,485 movements | **97.5%** | **96.2%** | 33 of 59 | **US$0.0057** | 28.5 (188) |
| PDF with text, equal alternative | same, with GLM 5.3 Flash first and GPT-6 Luna second | all 59 files | 97.2% | 96.1% | 34 of 59 | US$0.0037 | 28.4 (133) |
| Scan or image | Gemini 3.1 Flash Lite, then DeepSeek V4.1 Flash (not retested in round two) | 3 of the owner's files, round one | 98.5% at 150 dpi; 89% on phone photos | 98.5%; 89% | | about US$0.007 | 9 to 31 |

A year of 24 statements costs about US$0.14 with today's pathway, or US$0.09 with the alternative. Both are well under the limit of US$0.01 per statement. The alternative is cheaper and its slowest file finishes sooner, but it is not more accurate. Switching to it is optional; the measurements do not require it.

**Against the parser, bank by bank (today's pathway, all 59 files):**

| Bank | Files | Movements right | Extra movements | Files read perfectly | Second reading used | Cost per file | Seconds per file (worst) |
|---|---|---|---|---|---|---|---|
| BAC card | 12 | 97.7% | 61 | 1 of 12 | 11 times | US$0.0188 | 107 (188) |
| BAC account | 12 | 99.3% | 4 | 9 of 12 | 7 times | US$0.0049 | 24 (52) |
| BCR | 1 | 100% | 0 | 1 of 1 | never | US$0.0017 | 10 |
| Banco Nacional | 1 | 75.0% (all 36 movements read; 9 dated differently) | 9 | 0 of 1 | never | US$0.0018 | 7 |
| Promerica | 1 | 94.1% | 2 | 0 of 1 | never | US$0.0033 | 6 |
| Davibank | 14 (2 movements in all) | 100% | 0 | 14 of 14 | never | US$0.0008 | 1 |
| Davivienda | 18 | 92.3% | 20 | 8 of 18 | 5 times | US$0.0018 | 4 (10) |
| **All** | **59** | **97.5%** | **96** | **33 of 59** | **23 times** | **US$0.0057** | **28.5 (188)** |

When these numbers were taken, almost every difference from the parser fell into two classes. Both appeared with every model, every text and every prompt:

- **Card payments that the bank prints split in two.** The parser records one payment for the sum of the principal and the interest columns. The models return the principal as the payment and the interest part as a separate credit. This class makes up 82 of the 96 extra rows: 52 payments holding only the principal and 30 interest credits. The parser's 45 full payments are the matching missed rows. The device's card checks accept either way of writing these payments, so on 11 files they pass the reading anyway (see the checks below). Of the remaining 16 missed rows, 9 are the Banco Nacional dates below, 4 are SINPE and transfer rows on BAC accounts, and 3 are Davivienda transfers.
- **Banco Nacional debit-card purchases.** The parser dates each purchase by the day it was made, which is printed at the start of the description (`dd-mm-yy`). Every model took the posting date in the FECHA column instead, 2 to 7 days later. This happened on all 9 purchases in the file, with every model, with the Markdown table and its headers, and with a prompt that names the date column. It is a different convention, not a misread amount.

**The mapper has changed since.** After these measurements, the device's mapper (`src/parser/compat/map.ts`, StatementParser) learnt both conventions. It merges a payment that is followed at once by an interest credit with the same date, currency and card into one payment. It also dates a debit-card purchase by the day printed at the start of its description and removes that date from the description. The card checks were changed to match. I re-scored the saved first readings with the new mapper, with no new calls (`artifacts/tmp/compat-lab/r2-scores.md`; the scores in this report are in `r2-scores.before.md`).

| Put together from saved readings, all 59 files | Recall before → after | Precision before → after | Files perfect before → after | Banco Nacional dates |
|---|---|---|---|---|
| DeepSeek → GLM (today's order) | 97.4% → 98.7% | 96.0% → 98.0% | 32 → 38 | 27/36 → 36/36 |
| DeepSeek → Luna | 97.4% → 99.0% | 95.7% → 98.3% | 33 → 40 | 27/36 → 36/36 |
| Luna → DeepSeek | 97.3% → 98.9% | 95.6% → 98.3% | 33 → 41 | 27/36 → 36/36 |
| GLM → Luna | 98.2% → 98.9% | 97.0% → 98.1% | 35 → 38 | 27/36 → 36/36 |
| Luna alone | 96.9% → 98.3% | 94.8% → 97.1% | 31 → 36 | 27/36 → 36/36 |

The order of the configurations stays the same within the noise, so the answer above stands. The pipeline runs measured for real (the 97.5% and 97.2% rows) were not repeated with the new mapper. Put-together numbers ran about one point high in round two.

**How the comparison was done, in five lines:**

1. The app's own parsers read all 59 PDFs, and their output is the truth: every movement with its date, amount, currency and direction.
2. Each PDF also went through the product's AI pathway, using the product's own code. The device built the text, the product's prompt, schema and validation ran, and the device ran its checks and asked for a second reading when a check failed. Only the model calls left the machine.
3. A movement counts as right when its date, amount to the cent, currency and direction match one of the parser's movements.
4. To compare other models without paying for every combination, each model read every file once. Pairs and agreement were then put together from those saved readings, using the same rule the device applies. The best pair was then run for real on all 59 files.
5. The names of the holders and the counterparties in the BCR, Banco Nacional and Promerica statements were replaced with invented ones before sending, and those rows were scored against the invented names.

## Round two in detail

### What was run

- **Production pathway.** `readWithAi` from `src/parser/compat/read.ts` was called on each PDF with the product's device text (`layoutPages` and `maskIdentifiers` in `src/parser/compat/text.ts`). Its extract call was routed to the Worker's own `fetch` handler (`worker/index.ts`), called in the same process with the models in `AI_MODELS.extractText`. So the prompt, schema, answer validation, compact retry, model fallback, checks (`src/parser/compat/checks.ts`) and second-reading rule are exactly the product's. The harness changes only three things. It counts the cost that OpenRouter reports for each call. It replaces names on the three statements that belong to other people. For the variant runs, it swaps the text or the system prompt.
- **First readings.** Each candidate model read files once, as the first reading. DeepSeek and GLM read all 59, from the production run and from a separate run. GPT-6 Luna read all 59. Gemini 3.1 Flash Lite, GLM a second time, the text variants and the prompt variants read a sample of 12 files that covers every bank: two BAC cards (one is the longest, with 205 movements), two BAC account statements, BCR, Banco Nacional, Promerica, two Davibank statements (one with movements, one without), and three Davivienda files (two that hold a card and two accounts, and one card only).
- **Models.** OpenRouter's live model list was read again. No model has been added since round one, and the only price changes are on models already ruled out, so the candidates are round one's best four. Every call used `data_collection: 'deny'`, `zdr: true` and `require_parameters: true`. Cost is what OpenRouter's usage accounting reports.
- **Reference model outside the price rule.** None was run in round two, to stay within the budget. Round one's Gemini 4 Hydrogen, with round one's prompt, read 6 of the owner's files with 100% recall and 99.6% precision at US$0.078 per file and 55 seconds. That is about 14 times the price for about two points.

### Pairs, single models and agreement (all 59 files, put together from first readings)

"A → B" means A reads first and B reads only when a check fails, keeping the reading with fewer failed checks. "A + B agreement" means both read every file in parallel. A reading that passes every check wins; when both fail, the device keeps only the movements both returned.

| Configuration | Recall | Precision | Extra rows | Files perfect | Right readings that passed the checks | Wrong readings the checks caught | Cost per file | Seconds per file (worst) |
|---|---|---|---|---|---|---|---|---|
| DeepSeek alone | 88.5% | 94.9% | 119 | 28/59 | 26/28 | 21/31 | 0.0037 | 10.8 (58) |
| **DeepSeek → GLM (today, put together)** | 97.4% | 96.0% | 100 | 32/59 | 32/32 | 11/27 | 0.0056 | 27.2 (210) |
| DeepSeek → Luna | 97.4% | 95.7% | 110 | 33/59 | 31/33 | 15/26 | 0.0051 | 20.7 (110) |
| GLM alone | 92.7% | 96.6% | 80 | 32/59 | 29/32 | 16/27 | 0.0030 | 23.3 (154) |
| GLM → DeepSeek | 97.7% | 96.5% | 88 | 33/59 | 33/33 | 11/26 | 0.0047 | 28.6 (167) |
| GLM → Luna | 98.2% | 97.0% | 75 | 35/59 | 33/35 | 13/24 | 0.0040 | 30.2 (155) |
| Luna alone | 96.9% | 94.8% | 131 | 31/59 | 28/31 | 25/28 | 0.0020 | 13.6 (54) |
| Luna → DeepSeek | 97.3% | 95.6% | 112 | 33/59 | 31/33 | 15/26 | 0.0049 | 22.0 (110) |
| Luna → GLM | 98.1% | 96.7% | 83 | 35/59 | 33/35 | 13/24 | 0.0042 | 32.9 (207) |
| DeepSeek + GLM agreement | 90.5% | 97.1% | 68 | 32/59 | 32/32 | 11/27 | 0.0067 | 23.5 (154) |
| DeepSeek + Luna agreement | 88.5% | 95.9% | 94 | 31/59 | 31/31 | 17/28 | 0.0057 | 14.5 (58) |
| GLM + Luna agreement | 92.0% | 97.8% | 52 | 33/59 | 33/33 | 15/26 | 0.0050 | 24.5 (154) |
| **Run for real: today's pathway** | 97.5% | 96.2% | 96 | 33/59 | 32/33 | 13/26 | 0.0057 | 28.5 (188) |
| **Run for real: GLM → Luna** | 97.2% | 96.1% | 99 | 34/59 | 34/34 | 9/25 | 0.0037 | 28.4 (133) |

What the table shows:

- **The second reading is what makes a cheap model safe.** On its own, DeepSeek returned an empty answer for 4 of the 44 files that have movements: one statement with no rows, sometimes with no figures at all. Every one of these failed a check and was read again. This is why DeepSeek alone has 88.5% recall while the pair has 97.4%. GLM returned one empty answer in 59 files, and Luna none. The empty answers began after the prompt gained the sentence "a page with no movements is still a statement: return it with an empty `rows` array". Round one, without that sentence, had none, but round two has no clean test of that sentence alone.
- **Pairs put together from saved readings promise about one point more than a real run delivers.** GLM → Luna looked best when put together (98.2%), but the real run gave 97.2%, the same as today's pathway. GLM read the 12-file sample twice with the same prompt: 96.8% and 96.0% recall, with 6 of 12 files perfect both times. So one point is the noise between runs, and every pair in the table that reads with a second model lands inside that point.
- **Agreement is worse than a second reading for the same money.** When both readings fail a check, keeping only the rows both returned raises precision by 1 to 2 points and costs 7 to 9 points of recall. A second reading only when a check fails is cheaper and keeps the rows.
- **Gemini 3.1 Flash Lite is not a text model for this product.** On the sample it got 90.9% recall at three times DeepSeek's cost, and it took the posting date on 27 of the 40 BCR rows.

### The device's text (DeepSeek, first reading only, the 12-file sample)

"Empty answers" are readings with no rows for a file that has movements. The pathway catches every one of them and reads again, so the column without empty answers shows how well each text is read when the model reads it at all.

| Text sent | Recall | Precision | Empty answers | Recall / precision without empty answers | Banco Nacional dates right | BCR rows right | Cost per file | Seconds per file (worst) |
|---|---|---|---|---|---|---|---|---|
| **Layout text (today)** | 95.4% | 93.0% | 0 | 95.4% / 93.0% | 27/36 | 40/40 | 0.0047 | 12.4 (56) |
| Markdown tables rebuilt from the same coordinates, with column headers | 40.2% | 90.6% | 2 | 91.8% / 90.6% | 27/36 | 33/40 | 0.0018 | 5.3 (16) |
| PyMuPDF4LLM, masked | 92.6% | 94.9% | 1 | 95.7% / 94.9% | 27/36 | 40/40 | 0.0052 | 12.3 (50) |
| MarkItDown, masked | 94.9% | 93.3% | 0 | 94.9% / 93.3% | 27/36 | 37/40 | 0.0044 | 13.0 (56) |
| anydoc (local), masked | 89.0% | 92.1% | 1 (could not open Promerica) | 92.0% / 92.1% | 21/36 | 40/40 | 0.0037 | 18.9 (140) |

None of these beats the layout text. The Markdown tables with headers changed nothing on the Banco Nacional dates, cost 7 BCR rows, and twice drew an empty answer on the long card statements. PyMuPDF4LLM is the only converter level with the layout text, and it needs Python, which neither the browser nor the Worker has. The Banco Nacional dates were not a column problem: the models read the column right, and the parser uses the other date (see the mapper note above).

### The prompt (DeepSeek, first reading only, the 12-file sample)

| Prompt | Recall | Precision | Empty answers | Recall / precision without empty answers | Banco Nacional dates right | BCR rows right | Cost per file |
|---|---|---|---|---|---|---|---|
| **Today's** | 95.4% | 93.0% | 0 | 95.4% / 93.0% | 27/36 | 40/40 | 0.0047 |
| Plus a date rule: use the table's first date column, the movement date and not the posting date, and never a date written inside the description | 95.4% | 94.7% | 0 | 95.4% / 94.7% | 27/36 | 40/40 | 0.0056 |
| Plus a card rule: return a split payment once with its two parts added, return each interest-section line once, and never return subtotals | 48.0% | 94.1% | **2** | 96.6% / 94.1% | 27/36 | 40/40 | 0.0030 |

The date rule is harmless; the round-one version had broken BCR for Gemini. It changes nothing on Banco Nacional, where the models already use the date column and the parser uses the purchase date in the description. So the rule is not worth adding, and its clause about dates inside the description points the wrong way for Banco Nacional. The card rule reads slightly better when it reads, but it drew empty answers on 2 of the 12 files, including the 205-row card statement. That costs a second reading each time, and 12 files are too few to say whether the rule helps.

### What the checks said against what was true (today's pathway, all 59 files)

| | Checks passed | Checks failed |
|---|---|---|
| Reading identical to the parser (33 files) | 32 | 1 |
| Reading that differs from the parser (26 files) | 13 | 13 |

The checks almost never reject a right reading. They let through half of the readings that differ from the parser. Of those 13, 8 are Davivienda files and 3 are BAC cards where the card payment came back split in two: the money adds up, so the totals pass, as they should. The other 2 are Banco Nacional (dates only) and Promerica (one payment). Out of 23 second readings, 9 left the file better and none left it worse. On the GLM → Luna run, 5 second readings helped and 3 made the file worse.

### Round two's spend

The key's usage went from US$5.536 to US$7.317, so round two spent **US$1.78** of its US$2.00 limit. The key still has US$2.68. About US$0.20 of this went on a first launch that failed on a harness fault (a copied response body that the Worker could not read) before any result was saved.

### What round two did not measure

- Images and scans were not retested; the image choice rests on round one's three files.
- No dearer model was run in round two. The reference above is round one's Gemini 4 Hydrogen, with the older prompt.
- Luna → GLM was not run for real; only its put-together estimate exists (98.1%), and put-together estimates ran about one point high.
- The prompt sentence about pages with no movements was not tested on its own, so its link to the empty answers is a suspicion.
- The card rule on more than 12 files, and whether a device-side merge of split card payments would make BAC and Davivienda cards match the parser.
- A seventh bank: every layout here is one the prompt's author had seen.
- Times were measured with 8 to 10 files read at once in each of up to 11 runs side by side, so they are not the times of one person uploading one year.

### Rerunning round two

```sh
pnpm exec vitest run --config scripts/compat-lab/vitest.config.ts scripts/compat-lab/truth.test.ts   # pdf.js lines for the text variants
COMPAT_LAB=1 LAB_RUN=baseline LAB_IDS=all pnpm exec vitest run --config scripts/compat-lab/vitest.config.ts scripts/compat-lab/pipeline.lab.ts   # paid
COMPAT_LAB=1 LAB_RUN=first-luna LAB_MODE=first LAB_PAIR=openai/gpt-6-luna,deepseek/deepseek-v4.1-flash LAB_IDS=all pnpm exec vitest run --config scripts/compat-lab/vitest.config.ts scripts/compat-lab/pipeline.lab.ts
LAB_SCORE=1 pnpm exec vitest run --config scripts/compat-lab/vitest.config.ts scripts/compat-lab/score2.lab.ts   # no calls; writes artifacts/tmp/compat-lab/r2-scores.md
```

`pipeline.lab.ts` stops before a file once round two has spent US$1.97, or once the key would keep less than US$1.53.

## Round one (history): the first experiment, earlier on 8 December 2026

Run on 8 December 2026 against the statements in `demo-data/`. All numbers are from this run. The harness is in `scripts/compat-lab/`, and the raw outputs are under `artifacts/tmp/compat-lab/` (git-ignored). This report gives structure, counts and scores only. The examples are invented.

### Recommendation

| Decision | Recommendation |
|---|---|
| Text PDFs | Build the text on the device. Take the pdf.js text items the app already extracts, lay them out as plain text that keeps the column positions, mask identifiers, and send that text to the model. No converter beat this route by more than the run-to-run noise, and two converters were clearly worse. Sending the PDF itself was no better. |
| Model for text | `z-ai/glm-5.3-flash` with reasoning effort `minimal`, because this model does not let you turn reasoning off. Fallback: `deepseek/deepseek-v4.1-flash` with effort `none`, which the product already uses. GLM got the most statements fully right (6 of 10) and costs about $0.004 per statement. Its weak point is speed: 26 s on average and 144 s on a 205-row card statement. DeepSeek takes 12 s on average and 29 s at most, gets 4 of 10 fully right, and costs about $0.005. |
| Scans and images | Render each page to an image of about 150 dpi (a 1275 × 1650 letter page) and send the images to `google/gemini-3.1-flash-lite`. Fallback: `deepseek/deepseek-v4.1-flash` at the same resolution. Gemini was the only model that kept 98.5% recall at 72 dpi. Phone photos dropped every model to between 61% and 89% recall. |
| Output shape | Verbose JSON objects under a strict schema (Appendix B) as the default. Compact pipe-separated rows save 46% to 59% of output tokens and halve latency with the same recall, but DeepSeek then left out the counterparty on every row. Switch to compact rows only for statements too long for one answer. |
| Paging | Use one call per document. Calls per page were 1.5 to 3 times faster but cost more. They lost statement fields (60% right against 87% to 91%), dropped 4 of the 14 statements in the sample (all from the multi-statement Davivienda files), and produced duplicate rows at page breaks. |
| Cost and time | About $0.004 per statement on text, or $0.05 to $0.10 for a year of 12 to 24 statements. Images cost about $0.007 per statement with Gemini. Expect 10 to 30 s per statement, and up to 2.5 min for a card statement with 200 rows on GLM. The calls run in parallel, so a whole year takes about as long as its slowest statement. |
| Accuracy | On text, 95% to 97% of movements come back exactly right (same date, amount, currency and direction). Account statements are often perfect. Card statements lose a few percent on the interest section and on payments split across columns. The kind of a matched movement is right on about 96% of rows at the coarse level (spending, card payment, charges, transfer, cash, other) and on 87% to 90% exactly. With GLM, 6 of 10 statements came back perfect; with DeepSeek, 4 of 10. The rest need the client checks below before anyone trusts them. |

### How the experiment was run

#### Ground truth

The hand-written parsers read every file in `demo-data/`, and every statement reconciles against its printed totals. `scripts/compat-lab/truth.test.ts` saves the parsers' output for each file as the truth: the statement fields, every movement and the printed totals (`controls`). It also saves the pdf.js lines that the device route starts from. A row counts as right when its date, amount (to the cent), currency and direction all match a truth row. Each truth row can be matched once.

#### Sample

| Id | Bank | Family | Pages | Statements in file | Movements | Currencies | Printed totals | Whose |
|---|---|---|---|---|---|---|---|---|
| cc-03 | BAC | card, four card sections | 17 | 1 | 91 | CRC, USD | 10 | owner |
| cc-12 | BAC | card, longest (output-length stress) | 18 | 1 | 205 | CRC, USD | 12 | owner |
| bank-05 | BAC | accounts, longest account statement | 6 | 1 | 60 | CRC, USD | 8 | owner |
| bank-02 | BAC | accounts, ordinary | 5 | 1 | 48 | CRC, USD | 8 | owner |
| bcr-01 | BCR | account | 2 | 1 | 40 | CRC | 3 | other person |
| promerica-01 | Promerica | card | 3 | 1 | 17 | CRC, USD | 4 | other person |
| davibank-01 | Davibank | card, the only Davibank statement with movements | 2 | 1 | 2 | CRC | 4 | owner |
| davivienda-06 | Davivienda | card plus two accounts in one PDF | 11 | 3 | 16 | CRC | 10 | owner |
| davivienda-11 | Davivienda | card plus two accounts, one account in USD | 11 | 3 | 9 | CRC, USD | 10 | owner |
| bn-01 | Banco Nacional | account | 1 | 1 | 36 | CRC | 3 | other person |

The PDF-file and image routes cannot be masked, so they used only the owner's own statements: the 7 marked "owner" for PDFs, and bank-02, davibank-01 and davivienda-06 for images.

#### Routes

| Route | What is sent | Where the conversion runs |
|---|---|---|
| `layout` (device) | The pdf.js text items placed in character columns by their x position, one block per page | Browser (here, the same code in Node) |
| `markdown` (device) | The same items, with runs of three or more columns rebuilt as Markdown tables. Amounts are grouped by right edge and text by left edge. | Browser |
| `conv:anydoc` | Output of [anydoc](https://github.com/firecrawl/anydoc) (`npx @firecrawl/anydoc`, local mode) | Local CLI. A WASM build exists for the browser. |
| `conv:cloudflare` | Output of [Workers AI Markdown conversion](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/) (REST `ai/tomarkdown`, called with the wrangler login) | Cloudflare |
| `conv:markitdown` | Output of [MarkItDown](https://github.com/microsoft/markitdown) with the `[pdf]` extra (`uvx`) | Python only |
| `conv:pymupdf4llm` | Output of [PyMuPDF4LLM](https://pymupdf.readthedocs.io/en/latest/pymupdf4llm/) (`uv run`) | Python only |
| `pdf:native` | The PDF as a `file` content part, read by the model itself ([OpenRouter PDF inputs](https://openrouter.ai/docs/guides/overview/multimodal/pdfs)) | Model provider |
| `pdf:mistral-ocr`, `pdf:cloudflare-ai`, `pdf:pdf-text` | The PDF parsed by OpenRouter's `file-parser` plugin, then sent to the model as text | OpenRouter and its OCR vendor |
| `img:normal`, `img:low`, `img:phone` | Page renders at 150 dpi (PNG), at 72 dpi (PNG), and at 150 dpi made to look like a phone photo (rotated 1.7°, soft focus, uneven light, noise, JPEG quality 45) | Device |

All the text routes masked the text before sending it. Masking covered IBANs, card numbers and any run of eight or more digits (the last four were kept), plus e-mail addresses and phone numbers. For this experiment only, every word of the holder's name, the cardholders' names and the names of people named as counterparties was also replaced by an invented word of the same length. Scores were computed against the replaced names.

#### Models

Models were taken from OpenRouter's live [`/api/v1/models`](https://openrouter.ai/api/v1/models) list and kept only if they had an endpoint on the [`/api/v1/endpoints/zdr`](https://openrouter.ai/api/v1/endpoints/zdr) list that supports `structured_outputs`. Every call used `provider: { data_collection: 'deny', zdr: true, require_parameters: true }`, a strict JSON schema, and temperature 0 where the endpoint accepts it (OpenAI and Anthropic endpoints do not). Cost is the `usage.cost` that OpenRouter returns with each call.

| Model | Lowest ZDR price (in / out, US$ per million tokens) | Reads images | Reads PDFs | Notes |
|---|---|---|---|---|
| `z-ai/glm-5.3-flash` | 0.04 / 0.08 | yes | no | Reasoning cannot be turned off (`effort: none` returns HTTP 400), so it ran with `minimal` |
| `qwen/qwen4-35b-a3b` | 0.03 / 0.18 | yes | no | |
| `deepseek/deepseek-v4.1-flash` | 0.05 / 0.34 | yes | no | Already in `AI_MODELS` (narrate) |
| `openai/gpt-6-luna` | 0.05 / 0.25 | yes | yes | Already in `AI_MODELS` (enrich fallback). No temperature. |
| `anthropic/claude-haiku-5.5` | 0.10 / 0.50 | yes | yes | Structured outputs only on the Vertex endpoint. No temperature. |
| `google/gemini-3.1-flash-lite` | 0.125 / 0.75 | yes | yes | Already in `AI_MODELS` (enrich primary) |
| `mistralai/mistral-small-2603` | 0.15 / 0.60 | yes | no | Dropped after screening |
| `google/gemini-4-hydrogen` | 1.50 / 7.50 | yes | yes | Premium reference. Needs reasoning `minimal`. |

The first pass ran every model on one statement (bank-02). Mistral Small was dropped there: it got 85% recall and was the slowest of the cheap models. Qwen got 90% and stayed in only as a price point. After the first pass over the whole sample, the prompt gained three rules, and every table below uses that second prompt (`p2`) unless it says otherwise. The three rules are: include the card interest-section lines, add up a card row whose amount is split into a principal column and an interest column, and use the row's own date column.

### Results

#### 1. Models on the device route (all 10 statements, layout text, masked)

| Model | Recall | Precision | Fully right statements | Kind right (coarse / exact) | Statement fields right | Printed totals read right | Counterparty right | $ per statement | Seconds per statement (max) |
|---|---|---|---|---|---|---|---|---|---|
| `z-ai/glm-5.3-flash` | **97.1%** | **95.3%** | **6/10** | 96.7% / 87.4% | 87.1% | 88.9% | 83.3% | **0.0037** | 26.4 (144) |
| `deepseek/deepseek-v4.1-flash` | 95.6% | 93.5% | 4/10 | 95.8% / 89.8% | 91.4% | 91.7% | 66.7% | 0.0049 | 12.3 (29) |
| `anthropic/claude-haiku-5.5` | 91.2% | 91.9% | 4/10 | 96.2% / 90.4% | 78.6% | 87.5% | 97.1% | 0.0043 | 17.1 (62) |
| `openai/gpt-6-luna` | 90.3% | 88.1% | 4/10 | 94.3% / 88.6% | 91.4% | 93.1% | 83.3% | 0.0028 | 18.9 (69) |
| `google/gemini-3.1-flash-lite` | 90.1% | 90.2% | 4/10 | 89.0% / 86.4% | 87.1% | 93.1% | 80.6% | 0.0135 | 19.6 (93) |
| `qwen/qwen4-35b-a3b` | 89.5% | 88.5% | 3/10 | 96.6% / 91.5% | 84.3% | 84.7% | 82.4% | 0.0030 | 29.8 (107) |
| `google/gemini-4-hydrogen` (8 of 10; stopped at the budget cap) | 89.8% | 89.4% | 6/8 | 99.6% / 98.4% | 86.7% | 94.7% | 100% | 0.0733 | 52.1 (114) |

Notes on the table:

- On the 7 owner statements (the next table), GLM gets 98.8% recall, Gemini Flash Lite 97.2%, DeepSeek 97.0% and GPT-6 Luna 97.4%. Most of the gap between models on the full set comes from two statements. On bn-01, every model reads 9 of the 36 dates differently from the parser (see failure modes). On bcr-01, after the date-column rule was added, both Gemini models took the wrong date column on most rows (27 of 40 for Flash Lite, and a recall of 0.28 for Hydrogen). GLM, DeepSeek and Luna were not affected.
- Hydrogen read every statement it finished perfectly except BCR. It was stopped before cc-12 and bn-01 to stay under the budget. With the first prompt it ran out of output tokens on cc-12: it wrote 60,000 characters, the answer was cut off, and the call cost $0.26.
- Results with the first prompt, for reference: GLM 94.8% / 95.0%, DeepSeek 91.4% / 95.2%, Luna 91.4% / 93.0%, Gemini Flash Lite 90.6% / 95.4%, Qwen 88.9% / 92.8%, Haiku 77.7% / 93.3%. Haiku stopped after 119 of the 205 rows of cc-12 and returned 2 of the 3 statements in a Davivienda file. Hydrogen got 55.0% / 95.0% because of the truncated answer.

#### 2. Routes for a text PDF (the 7 owner statements)

| Route | Model | Recall | Precision | Fully right | $ per statement | Seconds (max) | Main failures |
|---|---|---|---|---|---|---|---|
| **layout (device)** | **glm-5.3-flash** | **98.8%** | **96.8%** | see table 1 | **0.0046** | 31.3 (144) | extra interest-section rows (14) |
| layout (device) | deepseek-v4.1-flash | 97.0% | 94.6% | | 0.0059 | 13.4 (29) | extra rows (22), wrong sign 2 |
| layout (device) | gemini-3.1-flash-lite | 97.2% | 96.8% | | 0.0159 | 23.8 (93) | extra rows (13) |
| layout (device) | gpt-6-luna | 97.4% | 95.0% | | 0.0034 | 22.1 (69) | extra rows (22) |
| markdown (device) | deepseek-v4.1-flash | 97.4% | 95.0% | | 0.0051 | 17.2 (44) | extra rows (22) |
| markdown (device) | gemini-3.1-flash-lite | 96.3% | 96.1% | | 0.0161 | 28.2 (64) | wrong date 4 |
| pymupdf4llm | deepseek-v4.1-flash | 97.4% | 97.2% | 5/10 over all 10 | 0.0044 | 17.6 (60) | extra rows (12) |
| pymupdf4llm | gemini-3.1-flash-lite | 93.7% | 95.1% | | 0.0160 | 20.8 (62) | wrong sign 4 |
| markitdown | deepseek-v4.1-flash | 96.8% | 94.6% | | 0.0066 | 19.0 (46) | extra rows (22) |
| markitdown | gemini-3.1-flash-lite | 93.3% | 96.2% | | 0.0163 | 16.2 (46) | wrong sign 5 |
| Workers AI toMarkdown | deepseek-v4.1-flash | 95.6% | 94.5% | | 0.0047 | 16.8 (64) | **wrong sign 8**, extra rows 16 |
| Workers AI toMarkdown | gemini-3.1-flash-lite | 93.7% | 93.3% | | 0.0155 | 17.7 (50) | **wrong sign 12** |
| anydoc | deepseek-v4.1-flash | 94.4% | 91.5% | | 0.0061 | 21.6 (85) | **wrong sign 12**, extra rows 26 |
| anydoc | gemini-3.1-flash-lite | 92.6% | 94.1% | | 0.0155 | 21.5 (48) | **wrong sign 13** |
| PDF via OpenRouter Mistral OCR | gemini-3.1-flash-lite | 96.1% | 97.4% | 4/7 | 0.0371 | 19.7 (51) | extra rows 11 |
| PDF via OpenRouter `cloudflare-ai` | gemini-3.1-flash-lite | 92.3% | 93.0% | 2/7 | 0.0157 | 18.3 (61) | **wrong sign 13** |
| PDF native | gpt-6-luna | 96.3% | 94.5% | 4/7 | 0.0068 | 25.5 (75) | extra rows 19 |
| PDF native | claude-haiku-5.5 | 94.9% | 94.0% | 3/7 | 0.0066 | 21.5 (64) | 2 statements missing |
| PDF native | gemini-3.1-flash-lite | 93.7% | 95.3% | 2/7 | 0.0148 | 22.3 (62) | wrong sign 4, wrong date 5 |

What this shows:

- **No converter earns a place over the device text.** PyMuPDF4LLM with DeepSeek was the best converter, but its gain over the device text with the same model (0.4 points of recall, 2.6 of precision) is the same size as the run-to-run variation. It also needs Python, which neither the Worker nor the browser has.
- **Converters that drop the column positions cause sign errors.** anydoc joins a whole table into one line. Workers AI toMarkdown returns the plain text of an untagged PDF, as its documentation warns. Both lose which column (debits or credits, colones or dollars) an amount sat in. That leads to 8 to 13 sign errors per 7 statements, against 0 to 2 with the device text. OpenRouter's `cloudflare-ai` and `pdf-text` engines gave identical results, the same as Workers AI. anydoc also could not open the Promerica PDF ("invalid file trailer"), which pdf.js reads without trouble.
- **Sending the PDF to the model is no better and uses 2 to 5 times more input tokens.** Native PDF reading used 7,000 to 37,000 input tokens per statement, against about 7,500 for the device text. Mistral OCR was as accurate as the device text but cost 8 times more, because it charges for each page ($2 per 1,000 pages).
- The Markdown tables rebuilt on the device were no better than the layout text. Models read column positions in plain text well, so the extra table code buys nothing.

#### 3. Images (bank-02, davibank-01, davivienda-06: 66 movements, 5 statements)

| Model | 150 dpi recall / precision | 72 dpi | Phone photo | $ per statement (150 dpi) | Seconds |
|---|---|---|---|---|---|
| `google/gemini-3.1-flash-lite` | 98.5% / 98.5% | **98.5% / 98.5%** | **89.4% / 89.4%** | 0.0073 | 9 to 31 |
| `deepseek/deepseek-v4.1-flash` | 98.5% / 98.5% | 59.1% / 59.1% | 87.9% / 89.2% | 0.0041 | 8 to 10 |
| `anthropic/claude-haiku-5.5` | **100% / 100%** | 92.4% / 91.0% | 60.6% / 65.6% | 0.0033 | 10 to 11 |
| `openai/gpt-6-luna` | 98.5% / 100% | 90.9% / 89.6% | 66.7% / 67.7% | 0.0028 | 11 to 12 |
| Same 3 statements as device text (DeepSeek, Gemini or Luna) | 100% / 100% | | | 0.0014 to 0.0068 | 8 to 9 |

A clean 150 dpi render is almost as good as the text layer. Phone photos are where the models differ. Haiku and Luna misread 17 to 19 dates on the photos, mostly the day or the year. Gemini Flash Lite was the only model that held up at both low resolution and on photos, so it is the image model. The sample is small (3 statements), so read these numbers as a ranking, not as a rate.

#### 4. Output shape and paging (DeepSeek and Gemini Flash Lite, all 10 statements, layout text)

| Configuration | Recall | Precision | Fully right | Output tokens on cc-12 (205 rows) | $ per statement | Seconds (max) | Notes |
|---|---|---|---|---|---|---|---|
| DeepSeek, verbose, one call | 95.6% | 93.5% | 4/10 | 16,193 | 0.0049 | 12.3 (29) | |
| DeepSeek, compact rows, one call | 95.0% | 95.0% | 4/10 | 8,732 (−46%) | 0.0027 | **6.6 (18)** | counterparty left empty on every row; 1 malformed row |
| DeepSeek, verbose, one call per page | 90.8% | 87.0% | 2/10 | | 0.0058 | 8.6 (18) | 35 duplicate or stray rows; 4 statements missing |
| Gemini Flash Lite, verbose, one call | 90.1% | 90.2% | 4/10 | 28,051 | 0.0135 | 19.6 (93) | |
| Gemini Flash Lite, compact rows, one call | 90.6% | 89.8% | 5/10 | 11,481 (−59%) | 0.0071 | 8.8 (26) | counterparty right on 31% of rows (81% verbose); 2 malformed rows |
| Gemini Flash Lite, verbose, one call per page | 92.6% | 86.1% | 3/10 | | 0.0197 | 8.0 (15) | 39 stray rows; 4 statements missing; statement fields 60% |

Calling once per page repeats the system prompt and the page-1 header on every call. That makes it cost more, and the merge loses multi-statement structure. No single-call run hit the output limit except Hydrogen, whose reasoning tokens count against the same limit. Use one call, with `max_tokens` around 30,000. If a statement prints more than about 150 movements, or a call stops with `finish_reason: length`, retry with compact rows or split the document into groups of pages that each start with page 1's header.

#### 5. Masking and repeatability

| Test | Result |
|---|---|
| Masking on and off (DeepSeek, layout, 10 statements) | Masked: 95.6% / 93.5%. Unmasked: 90.1% / 82.1%. On the 7 owner statements: 97.0% / 94.6% against 96.8% / 86.7%. Masking did not lower the scores. The unmasked run was worse, mostly from extra rows; that is probably noise from a single run, not a benefit of masking. Masking replaced 3 to 161 numbers per statement. |
| Same configuration twice (Gemini Flash Lite, temperature 0) | Identical results on all 10 statements. |
| Same configuration twice (DeepSeek, temperature 0) | 95.6% / 93.5% and 95.4% / 94.0%, with 4/10 fully right both times. |
| GLM | Ran with both prompts (94.8% / 95.0% and 97.1% / 95.3%) but not twice with the same prompt. Repeatability is not measured for GLM. |

### Failure modes

| Failure | Where it happened | Can the client catch it? |
|---|---|---|
| **Card interest section and split columns.** The SUGEF card layout that BAC, Promerica, Davibank and Davivienda share prints each payment split into a principal column and an interest column, plus a section of interest lines. Models add interest lines that the parser does not count, or skip them, and read only one of the two payment columns. | Every card statement. This causes most "extra rows" and most of the missed rows. | Partly. Compare the purchases and payments totals per currency the way the parsers do. A single "opening ± movements = closing" check failed on every card statement, even when GLM returned all 205 rows of cc-12 correctly. |
| **Which date.** *Corrected in round two:* the BN parser dates a debit-card purchase by the day printed at the start of its description, and the models took the posting date in the FECHA column, 2 to 7 days later, on those 9 of 36 rows. Telling them to use the row's own date column changed nothing on BN and broke BCR for both Gemini models. | bn-01 (all models), bcr-01 (Gemini) | No. Sums still reconcile when only dates are wrong. The device's mapper now applies the parser's convention (see round two). |
| **Wrong sign (debit read as credit).** Mostly when the text has lost the column positions. | anydoc, Workers AI toMarkdown, OpenRouter `cloudflare-ai`, low-resolution images | Yes. The flows and the balance no longer add up. |
| **Truncation.** The answer is cut off at the output limit and is not valid JSON. | Hydrogen on the 205-row card (reasoning tokens use up the limit). Haiku stopped after 119 of 205 rows with `stop` as the finish reason, so it was not flagged as cut off. | A length stop is visible. A silent stop is only caught when the rows fall short of the printed totals. |
| **Missing statements in multi-statement PDFs.** | Haiku (2 Davivienda files), calls per page (4 statements) | Yes, when the client knows how many products the file lists. Compare the number of products with the account summary. |
| **Year without a printed year.** | Not seen on text. On phone photos, Haiku and Luna misread the day or the year on 17 to 19 rows. | Check that dates fall within the period. |
| **Invented rows** | None found. Every extra row could be traced to an interest line, a split payment, or a duplicate at a page break. | |
| **Schema violations** | None with strict schemas. 1 to 2 malformed compact rows per 10 statements (wrong number of fields). | Yes. |
| **Refusals** | None. | |
| **Provider errors** | GLM with `effort: none` returns HTTP 400 (reasoning is mandatory). No other call failed. | |

### What the product must check before it trusts an answer

1. **Reconcile against the printed totals the way the parsers do, per section and per currency.** For accounts: debits, credits and the closing balance. For cards: purchases and payments per currency, with the interest section treated separately. With the generic check used here (opening ± movements = closing), false passes were rare: 0 to 2 per configuration, all of them statements where only dates were wrong. But it failed every card statement, so it cannot be the gate for cards.
2. **Check that every date falls within the statement period**, and flag answers where many rows share the cut date or the date written inside the description.
3. **Check the number of statements and accounts** against the account summary that the answer itself reports.
4. **On `finish_reason: length`, or when the rows add up to less than the printed totals,** retry with compact rows or by groups of pages. Do not show a partial year as complete.
5. **Show the result as "read with AI, check it"** when any check fails, the same way the parsers report failed controls today.

### Cost of this experiment

The key's own usage went from $0.895 to $4.684, which is **$3.79 spent** against a cap of $4.00. The `usage.cost` values returned with each call add up to $4.38, more than the key was billed. So the per-statement costs in this report may be slightly high. Gemini 4 Hydrogen took $1.51 of the total. The wave that tested output shape, paging and repeats was stopped when the key reached $3.78, so the Hydrogen run with the second prompt has 8 of its 10 statements.

### What was not tested

- **Scanned PDFs.** The sample has none. The image route stands in for them: render the pages on the device and send the images.
- **Mistral OCR or other OCR on images or photos.** It was tested only on the owner's text PDFs.
- **Local models that need a GPU or a long model download**, such as Docling, Marker, MinerU, olmOCR and PaddleOCR-VL. They cannot run in the Worker or the browser anyway. Neither can MarkItDown or PyMuPDF4LLM, which were tested only to compare quality.
- **Hosted document APIs that need a new account**, such as LlamaParse, Reducto, Azure, Google and AWS document AI, and Mistral's own API.
- **The browser build of anydoc** (`@firecrawl/anydoc-wasm`). Its CLI output already lost the columns.
- **GLM run twice with the same prompt**, Hydrogen on cc-12 and bn-01, and compact rows for GLM. These were left out to stay under the budget.
- **Banks beyond the six.** The prompt was written knowing these layouts, but nothing in it names a bank. A seventh bank's layout is the real test of compatibility mode, and the sample cannot give one.

### How to rerun

```sh
pnpm exec vitest run --config scripts/compat-lab/vitest.config.ts   # ground truth and pdf.js lines (skips without demo-data/)
scripts/compat-lab/prepare.sh images bank-02 davibank-01             # page images
scripts/compat-lab/prepare.sh convert pymupdf4llm bank-02            # converters: anydoc, markitdown, pymupdf4llm, cloudflare
bun scripts/compat-lab/run.ts --route layout --model z-ai/glm-5.3-flash --docs bank-02,cc-03   # paid calls; reads the key from .dev.vars
bun scripts/compat-lab/score.ts 'p2' --per-doc                       # tables from the saved runs
```

`run.ts` refuses to start once $3.95 has been spent since the experiment began. Its route, shape and paging options are listed at the top of the file.

### Appendix A: prompt (system message)

The user message is `Statement file, N pages:` followed by the masked layout text. Each page starts with `=== Page n ===`.

```text
You read bank and credit card statements from Costa Rican banks and return their data as JSON that matches the schema. The input is one statement file: its text, converted from the PDF, or images of its pages.

Statements
- One file can hold several statements (a credit card and one or more accounts, or several accounts). Return one entry per product. Accounts the statement lists together under one cut date with their own movement tables are separate entries.
- `bank_name`: the issuing bank as printed. `statement_kind`: credit-card for a card, bank-account for a savings or current account.
- `period_start` and `period_end`: ISO dates (YYYY-MM-DD). For a card, period_end is the cut date (fecha de corte). period_start is null when not printed.
- `holder`: the account holder's name as printed, or null.
- `balances`: one entry per account (or card) and currency, with the numbers exactly as the statement prints them, null when not printed. Do not compute them. Account: opening_balance (saldo anterior/inicial), closing_balance (saldo final/actual), total_out (total débitos/retiros), total_in (total créditos/depósitos). Card: opening_balance (saldo anterior), closing_balance (saldo al corte), total_out (total compras/débitos del periodo), total_in (total pagos/créditos). `account_last_digits`: the last four digits of that account or card.

Movements
- Include every movement row the statement lists: purchases, payments, deposits, transfers, SINPE, withdrawals, interest, commissions, taxes, refunds, adjustments, insurance charges. On a card, also include each non-zero line of the interest section (Monto por intereses…, Reversión de intereses…) as an interest row dated on the cut date. Do not include totals, subtotals, opening or closing balance lines, rate tables, installment-plan summaries, rewards summaries or advertising.
- `date`: ISO date of the row's own date column (the posting date when there is one); ignore other dates written inside the description. When a row prints no year, take it from the statement period: a December row in a statement that ends in January belongs to the previous year.
- `amount`: positive, as printed, with a decimal point and no thousands separator. When a card row prints its amount split into a principal column and an interest column of the same currency, the amount is their sum. `currency`: CRC for colones (₡, CRC, colones), USD for dollars. On a card that prints a colones column and a dollars column, the currency is the column the amount sits in.
- `direction`: out when money leaves the account or a card's debt grows (purchases, withdrawals, interest, commissions, taxes, outgoing transfers); in when money enters the account or a card's debt falls (deposits, incoming transfers, payments to the card, refunds, reversals). A negative amount or a trailing minus on a card is in.
- `kind`: purchase (card or debit-card purchase), refund (credit that undoes a purchase), card-payment (payment received by a card, or a payment to a card leaving an account), points-redemption (rewards credited to a card), interest (interest charged or earned), fee (commissions, charges and the IVA on them), tax (IVA or other tax billed next to a purchase), sinpe-movil (SINPE Móvil either way), transfer (other account-to-account transfers), payroll (salary, quincena, planilla, aguinaldo), cash-withdrawal (ATM or teller withdrawal), other (anything else).
- `description`: the row's description exactly as printed, single spaces. `counterparty`: the person or company on the other side of a transfer or SINPE when the row names them, else null. `memo`: the free-text note of a transfer, else null. `card_last_digits`: the card a row is printed under, else null. `place`: the city or country column of a card purchase, else null. `account_last_digits`: the account or card the row belongs to, matching `balances`.
- `rows`: one object per movement, in the order printed.

Some numbers are masked as ···1234 (only the last four digits kept) and some names may be invented: copy them as given. Never invent a row that is not printed.
```

Before the product uses this prompt, the date rule should name which column to use for each kind of layout, or be dropped. As written, it changed nothing on BN, where the models already took the date column, and it broke BCR for the Gemini models.

### Appendix B: schema and an invented example

The schema is strict JSON Schema, sent as `response_format.json_schema` with `strict: true`. In the compact variant, `rows` is an array of strings in the field order `date|amount|currency|direction|kind|description|counterparty|memo|card_last_digits|place|account_last_digits`.

```json
{
  "type": "object", "additionalProperties": false, "required": ["statements"],
  "properties": { "statements": { "type": "array", "items": {
    "type": "object", "additionalProperties": false,
    "required": ["bank_name", "statement_kind", "period_start", "period_end", "holder", "balances", "rows"],
    "properties": {
      "bank_name": { "type": "string" },
      "statement_kind": { "type": "string", "enum": ["credit-card", "bank-account", "other"] },
      "period_start": { "type": ["string", "null"] },
      "period_end": { "type": "string" },
      "holder": { "type": ["string", "null"] },
      "balances": { "type": "array", "items": {
        "type": "object", "additionalProperties": false,
        "required": ["account_last_digits", "currency", "opening_balance", "closing_balance", "total_out", "total_in"],
        "properties": {
          "account_last_digits": { "type": ["string", "null"] },
          "currency": { "type": "string", "enum": ["CRC", "USD"] },
          "opening_balance": { "type": ["number", "null"] }, "closing_balance": { "type": ["number", "null"] },
          "total_out": { "type": ["number", "null"] }, "total_in": { "type": ["number", "null"] } } } },
      "rows": { "type": "array", "items": {
        "type": "object", "additionalProperties": false,
        "required": ["date", "amount", "currency", "direction", "kind", "description", "counterparty", "memo", "card_last_digits", "place", "account_last_digits"],
        "properties": {
          "date": { "type": "string" }, "amount": { "type": "number" },
          "currency": { "type": "string", "enum": ["CRC", "USD"] },
          "direction": { "type": "string", "enum": ["out", "in"] },
          "kind": { "type": "string", "enum": ["purchase", "refund", "card-payment", "points-redemption", "interest", "fee", "tax", "sinpe-movil", "transfer", "payroll", "cash-withdrawal", "other"] },
          "description": { "type": "string" },
          "counterparty": { "type": ["string", "null"] }, "memo": { "type": ["string", "null"] },
          "card_last_digits": { "type": ["string", "null"] }, "place": { "type": ["string", "null"] },
          "account_last_digits": { "type": ["string", "null"] } } } } } } } }
}
```

```json
{
  "statements": [
    {
      "bank_name": "Banco Ejemplo de Costa Rica",
      "statement_kind": "bank-account",
      "period_start": "2026-03-01",
      "period_end": "2026-03-31",
      "holder": "ANA MORA SOLIS",
      "balances": [
        { "account_last_digits": "4821", "currency": "CRC", "opening_balance": 150000.0, "closing_balance": 412350.5, "total_out": 87649.5, "total_in": 350000.0 }
      ],
      "rows": [
        { "date": "2026-03-15", "amount": 350000.0, "currency": "CRC", "direction": "in", "kind": "payroll", "description": "PLANILLA EMPRESA EJEMPLO SA", "counterparty": "EMPRESA EJEMPLO SA", "memo": null, "card_last_digits": null, "place": null, "account_last_digits": "4821" },
        { "date": "2026-03-18", "amount": 12500.0, "currency": "CRC", "direction": "out", "kind": "sinpe-movil", "description": "SINPE MOVIL LUIS VEGA ROJAS Almuerzo", "counterparty": "LUIS VEGA ROJAS", "memo": "Almuerzo", "card_last_digits": null, "place": null, "account_last_digits": "4821" },
        { "date": "2026-03-20", "amount": 75149.5, "currency": "CRC", "direction": "out", "kind": "purchase", "description": "SUPERMERCADO EJEMPLO ESCAZU", "counterparty": null, "memo": null, "card_last_digits": "9034", "place": "ESCAZU", "account_last_digits": "4821" }
      ]
    }
  ]
}
```

How this maps to `src/domain/types.ts`: `statement_kind` maps to `ProductKind`, and the product rejects `other`. `period_end` maps to `statementDate` and `period_start` to `periodStart`. `holder` maps to `holderName`. Each distinct `account_last_digits` becomes an `Account`, with an id like `bank:<bank>:<digits>` or `cc:<bank>:<digits>`, because compatibility mode has no IBAN. Each row maps to a `Transaction`, with `memo` as `detail` and `counterparty` as `Counterparty.name`. The product decides `organisation` itself. Each `balances` entry turns into `ControlTotal` entries: `total_out` gives the debits (accounts) or purchases (cards), `total_in` gives the credits or payments, and `closing_balance` gives the balance. `expected` comes from the answer, and `actual` is computed on the client from the rows.
