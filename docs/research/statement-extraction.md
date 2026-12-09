# Reading statements from unsupported banks with AI: experiment and recommendation

Run on 8 December 2026 against the statements in `demo-data/`. All numbers are from this run. The harness is in `scripts/compat-lab/`, and the raw outputs are under `artifacts/tmp/compat-lab/` (git-ignored). This report gives structure, counts and scores only. The examples are invented.

## Recommendation

| Decision | Recommendation |
|---|---|
| Text PDFs | Build the text on the device. Take the pdf.js text items the app already extracts, lay them out as plain text that keeps the column positions, mask identifiers, and send that text to the model. No converter beat this route by more than the run-to-run noise, and two converters were clearly worse. Sending the PDF itself was no better. |
| Model for text | `z-ai/glm-5.3-flash` with reasoning effort `minimal`, because this model does not let you turn reasoning off. Fallback: `deepseek/deepseek-v4.1-flash` with effort `none`, which the product already uses. GLM got the most statements fully right (6 of 10) and costs about $0.004 per statement. Its weak point is speed: 26 s on average and 144 s on a 205-row card statement. DeepSeek takes 12 s on average and 29 s at most, gets 4 of 10 fully right, and costs about $0.005. |
| Scans and images | Render each page to an image of about 150 dpi (a 1275 × 1650 letter page) and send the images to `google/gemini-3.1-flash-lite`. Fallback: `deepseek/deepseek-v4.1-flash` at the same resolution. Gemini was the only model that kept 98.5% recall at 72 dpi. Phone photos dropped every model to between 61% and 89% recall. |
| Output shape | Verbose JSON objects under a strict schema (Appendix B) as the default. Compact pipe-separated rows save 46% to 59% of output tokens and halve latency with the same recall, but DeepSeek then left out the counterparty on every row. Switch to compact rows only for statements too long for one answer. |
| Paging | Use one call per document. Calls per page were 1.5 to 3 times faster but cost more. They lost statement fields (60% right against 87% to 91%), dropped 4 of the 14 statements in the sample (all from the multi-statement Davivienda files), and produced duplicate rows at page breaks. |
| Cost and time | About $0.004 per statement on text, or $0.05 to $0.10 for a year of 12 to 24 statements. Images cost about $0.007 per statement with Gemini. Expect 10 to 30 s per statement, and up to 2.5 min for a card statement with 200 rows on GLM. The calls run in parallel, so a whole year takes about as long as its slowest statement. |
| Accuracy | On text, 95% to 97% of movements come back exactly right (same date, amount, currency and direction). Account statements are often perfect. Card statements lose a few percent on the interest section and on payments split across columns. The kind of a matched movement is right on about 96% of rows at the coarse level (spending, card payment, charges, transfer, cash, other) and on 87% to 90% exactly. With GLM, 6 of 10 statements came back perfect; with DeepSeek, 4 of 10. The rest need the client checks below before anyone trusts them. |

## How the experiment was run

### Ground truth

The hand-written parsers read every file in `demo-data/`, and every statement reconciles against its printed totals. `scripts/compat-lab/truth.test.ts` saves the parsers' output for each file as the truth: the statement fields, every movement and the printed totals (`controls`). It also saves the pdf.js lines that the device route starts from. A row counts as right when its date, amount (to the cent), currency and direction all match a truth row. Each truth row can be matched once.

### Sample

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

### Routes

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

### Models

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

## Results

### 1. Models on the device route (all 10 statements, layout text, masked)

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

### 2. Routes for a text PDF (the 7 owner statements)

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

### 3. Images (bank-02, davibank-01, davivienda-06: 66 movements, 5 statements)

| Model | 150 dpi recall / precision | 72 dpi | Phone photo | $ per statement (150 dpi) | Seconds |
|---|---|---|---|---|---|
| `google/gemini-3.1-flash-lite` | 98.5% / 98.5% | **98.5% / 98.5%** | **89.4% / 89.4%** | 0.0073 | 9 to 31 |
| `deepseek/deepseek-v4.1-flash` | 98.5% / 98.5% | 59.1% / 59.1% | 87.9% / 89.2% | 0.0041 | 8 to 10 |
| `anthropic/claude-haiku-5.5` | **100% / 100%** | 92.4% / 91.0% | 60.6% / 65.6% | 0.0033 | 10 to 11 |
| `openai/gpt-6-luna` | 98.5% / 100% | 90.9% / 89.6% | 66.7% / 67.7% | 0.0028 | 11 to 12 |
| Same 3 statements as device text (DeepSeek, Gemini or Luna) | 100% / 100% | | | 0.0014 to 0.0068 | 8 to 9 |

A clean 150 dpi render is almost as good as the text layer. Phone photos are where the models differ. Haiku and Luna misread 17 to 19 dates on the photos, mostly the day or the year. Gemini Flash Lite was the only model that held up at both low resolution and on photos, so it is the image model. The sample is small (3 statements), so read these numbers as a ranking, not as a rate.

### 4. Output shape and paging (DeepSeek and Gemini Flash Lite, all 10 statements, layout text)

| Configuration | Recall | Precision | Fully right | Output tokens on cc-12 (205 rows) | $ per statement | Seconds (max) | Notes |
|---|---|---|---|---|---|---|---|
| DeepSeek, verbose, one call | 95.6% | 93.5% | 4/10 | 16,193 | 0.0049 | 12.3 (29) | |
| DeepSeek, compact rows, one call | 95.0% | 95.0% | 4/10 | 8,732 (−46%) | 0.0027 | **6.6 (18)** | counterparty left empty on every row; 1 malformed row |
| DeepSeek, verbose, one call per page | 90.8% | 87.0% | 2/10 | | 0.0058 | 8.6 (18) | 35 duplicate or stray rows; 4 statements missing |
| Gemini Flash Lite, verbose, one call | 90.1% | 90.2% | 4/10 | 28,051 | 0.0135 | 19.6 (93) | |
| Gemini Flash Lite, compact rows, one call | 90.6% | 89.8% | 5/10 | 11,481 (−59%) | 0.0071 | 8.8 (26) | counterparty right on 31% of rows (81% verbose); 2 malformed rows |
| Gemini Flash Lite, verbose, one call per page | 92.6% | 86.1% | 3/10 | | 0.0197 | 8.0 (15) | 39 stray rows; 4 statements missing; statement fields 60% |

Calling once per page repeats the system prompt and the page-1 header on every call. That makes it cost more, and the merge loses multi-statement structure. No single-call run hit the output limit except Hydrogen, whose reasoning tokens count against the same limit. Use one call, with `max_tokens` around 30,000. If a statement prints more than about 150 movements, or a call stops with `finish_reason: length`, retry with compact rows or split the document into groups of pages that each start with page 1's header.

### 5. Masking and repeatability

| Test | Result |
|---|---|
| Masking on and off (DeepSeek, layout, 10 statements) | Masked: 95.6% / 93.5%. Unmasked: 90.1% / 82.1%. On the 7 owner statements: 97.0% / 94.6% against 96.8% / 86.7%. Masking did not lower the scores. The unmasked run was worse, mostly from extra rows; that is probably noise from a single run, not a benefit of masking. Masking replaced 3 to 161 numbers per statement. |
| Same configuration twice (Gemini Flash Lite, temperature 0) | Identical results on all 10 statements. |
| Same configuration twice (DeepSeek, temperature 0) | 95.6% / 93.5% and 95.4% / 94.0%, with 4/10 fully right both times. |
| GLM | Ran with both prompts (94.8% / 95.0% and 97.1% / 95.3%) but not twice with the same prompt. Repeatability is not measured for GLM. |

## Failure modes

| Failure | Where it happened | Can the client catch it? |
|---|---|---|
| **Card interest section and split columns.** The SUGEF card layout that BAC, Promerica, Davibank and Davivienda share prints each payment split into a principal column and an interest column, plus a section of interest lines. Models add interest lines that the parser does not count, or skip them, and read only one of the two payment columns. | Every card statement. This causes most "extra rows" and most of the missed rows. | Partly. Compare the purchases and payments totals per currency the way the parsers do. A single "opening ± movements = closing" check failed on every card statement, even when GLM returned all 205 rows of cc-12 correctly. |
| **Which date.** BN prints a posting date and another date inside the description. The models took the description date on 9 of 36 rows. Telling them to use the row's own date column fixed nothing on BN and broke BCR for both Gemini models. | bn-01 (all models), bcr-01 (Gemini) | No. Sums still reconcile when only dates are wrong. Check that every date falls inside the statement period, and pin the date rule per layout. |
| **Wrong sign (debit read as credit).** Mostly when the text has lost the column positions. | anydoc, Workers AI toMarkdown, OpenRouter `cloudflare-ai`, low-resolution images | Yes. The flows and the balance no longer add up. |
| **Truncation.** The answer is cut off at the output limit and is not valid JSON. | Hydrogen on the 205-row card (reasoning tokens use up the limit). Haiku stopped after 119 of 205 rows with `stop` as the finish reason, so it was not flagged as cut off. | A length stop is visible. A silent stop is only caught when the rows fall short of the printed totals. |
| **Missing statements in multi-statement PDFs.** | Haiku (2 Davivienda files), calls per page (4 statements) | Yes, when the client knows how many products the file lists. Compare the number of products with the account summary. |
| **Year without a printed year.** | Not seen on text. On phone photos, Haiku and Luna misread the day or the year on 17 to 19 rows. | Check that dates fall within the period. |
| **Invented rows** | None found. Every extra row could be traced to an interest line, a split payment, or a duplicate at a page break. | |
| **Schema violations** | None with strict schemas. 1 to 2 malformed compact rows per 10 statements (wrong number of fields). | Yes. |
| **Refusals** | None. | |
| **Provider errors** | GLM with `effort: none` returns HTTP 400 (reasoning is mandatory). No other call failed. | |

## What the product must check before it trusts an answer

1. **Reconcile against the printed totals the way the parsers do, per section and per currency.** For accounts: debits, credits and the closing balance. For cards: purchases and payments per currency, with the interest section treated separately. With the generic check used here (opening ± movements = closing), false passes were rare: 0 to 2 per configuration, all of them statements where only dates were wrong. But it failed every card statement, so it cannot be the gate for cards.
2. **Check that every date falls within the statement period**, and flag answers where many rows share the cut date or the date written inside the description.
3. **Check the number of statements and accounts** against the account summary that the answer itself reports.
4. **On `finish_reason: length`, or when the rows add up to less than the printed totals,** retry with compact rows or by groups of pages. Do not show a partial year as complete.
5. **Show the result as "read with AI, check it"** when any check fails, the same way the parsers report failed controls today.

## Cost of this experiment

The key's own usage went from $0.895 to $4.684, which is **$3.79 spent** against a cap of $4.00. The `usage.cost` values returned with each call add up to $4.38, more than the key was billed. So the per-statement costs in this report may be slightly high. Gemini 4 Hydrogen took $1.51 of the total. The wave that tested output shape, paging and repeats was stopped when the key reached $3.78, so the Hydrogen run with the second prompt has 8 of its 10 statements.

## What was not tested

- **Scanned PDFs.** The sample has none. The image route stands in for them: render the pages on the device and send the images.
- **Mistral OCR or other OCR on images or photos.** It was tested only on the owner's text PDFs.
- **Local models that need a GPU or a long model download**, such as Docling, Marker, MinerU, olmOCR and PaddleOCR-VL. They cannot run in the Worker or the browser anyway. Neither can MarkItDown or PyMuPDF4LLM, which were tested only to compare quality.
- **Hosted document APIs that need a new account**, such as LlamaParse, Reducto, Azure, Google and AWS document AI, and Mistral's own API.
- **The browser build of anydoc** (`@firecrawl/anydoc-wasm`). Its CLI output already lost the columns.
- **GLM run twice with the same prompt**, Hydrogen on cc-12 and bn-01, and compact rows for GLM. These were left out to stay under the budget.
- **Banks beyond the six.** The prompt was written knowing these layouts, but nothing in it names a bank. A seventh bank's layout is the real test of compatibility mode, and the sample cannot give one.

## How to rerun

```sh
pnpm exec vitest run --config scripts/compat-lab/vitest.config.ts   # ground truth and pdf.js lines (skips without demo-data/)
scripts/compat-lab/prepare.sh images bank-02 davibank-01             # page images
scripts/compat-lab/prepare.sh convert pymupdf4llm bank-02            # converters: anydoc, markitdown, pymupdf4llm, cloudflare
bun scripts/compat-lab/run.ts --route layout --model z-ai/glm-5.3-flash --docs bank-02,cc-03   # paid calls; reads the key from .dev.vars
bun scripts/compat-lab/score.ts 'p2' --per-doc                       # tables from the saved runs
```

`run.ts` refuses to start once $3.95 has been spent since the experiment began. Its route, shape and paging options are listed at the top of the file.

## Appendix A: prompt (system message)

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

Before the product uses this prompt, the date rule should name which column to use for each kind of layout, or be dropped. As written, it fixed nothing on BN and broke BCR for the Gemini models.

## Appendix B: schema and an invented example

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
