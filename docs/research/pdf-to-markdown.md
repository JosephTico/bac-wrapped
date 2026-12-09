# Turning bank statement PDFs and photos into text a model can read

State of the field as of 8 December 2026, judged for one job: reading bank statements from banks BAC Wrapped has no parser for. A statement is a dense table of dated rows with amounts, often in two currencies, over several pages, sometimes with more than one statement in a file. A language model reads the result and returns transactions as strict JSON.

Every claim below links to its source. Prices and versions carry the date they were read (8 December 2026 unless stated). Where something could not be confirmed from a primary source, the text says so.

## The short version

| Route | Where it runs | Price (read 2026-12-08) | Data kept or trained on? | Can BAC Wrapped use it today? | Table evidence |
| --- | --- | --- | --- | --- | --- |
| pdf.js text items, rebuilt on the device, then a text model | Browser, then OpenRouter | Free, plus model tokens ($0.10 in / $0.50 out per million on the cheapest file-capable models) | Nothing leaves the device before masking; model call under `zdr: true` | Yes, the text items already exist (`src/parser/text.ts`) | No public benchmark; the experiment decides |
| anydoc / pdf-inspector (Firecrawl, MIT) | Browser (WebAssembly), Node, Python | Free | Local; only `--ocr hosted` sends the file to Firecrawl | Yes in the browser; a Worker is untested | pdf-inspector: table TEDS 0.814 on opendataloader-bench (31 Jul 2026, vendor run) |
| LiteParse (LlamaIndex, Apache-2.0) | Browser (WebAssembly), Node | Free | Local | Yes in the browser | Table TEDS 0.693 on opendataloader-bench (same vendor run as above) |
| Workers AI `toMarkdown` (also OpenRouter's free `cloudflare-ai` PDF engine) | Cloudflare | Free for PDFs | Cloudflare: no retention for standard requests, no training | Yes, Worker binding | None published; untagged PDFs come back as plain page text |
| OpenRouter `mistral-ocr` PDF engine | OpenRouter, then Mistral | $2 per 1,000 pages plus model tokens | Plugins are outside OpenRouter's ZDR enforcement | Callable, but breaks the privacy contract | Mistral OCR (version not stated): 76.78 TEDS on OmniDocBench v1.6 |
| PDF or page images sent straight to a multimodal model (OpenRouter `native`) | OpenRouter, then the model provider | Token-priced; Gemini 4 Hydrogen $1.50 / $7.50 per million; Claude Haiku 5.5 and GPT-6 Luna $0.10 / $0.50 | Provider policy, filtered by `zdr: true` | Yes, through the existing OpenRouter client | Gemini 3 Flash 89.29 TEDS on OmniDocBench v1.6; newer models not yet scored |
| Workers AI vision models (Gemma 4 26B and others) | Cloudflare | Gemma 4 26B $0.10 / $0.30 per million | Same Cloudflare policy as above | Yes, Worker binding | Gemma 4 not on the public leaderboards |
| Hosted document APIs (Mistral OCR 4.1, Reducto, Datalab, LlamaParse, Firecrawl Parse, Google, Azure, AWS) | Vendor cloud | $1 to $37.50 per 1,000 pages | Varies; zero retention is often an enterprise contract | Would need a new account and key | Some are on OmniDocBench or olmOCR-Bench, see below |
| Local document models (PaddleOCR-VL, MinerU, GLM-OCR, Docling, Marker, Chandra, olmOCR) | Python, usually a GPU | Free software, own hardware | Local | No: cannot run in a Worker or a browser | Lead OmniDocBench (PaddleOCR-VL-1.8: 96.63 TEDS) |

TEDS is the table score of the benchmark named in the same cell: 0 to 100 (or 0 to 1), higher is better. Scores from different benchmarks cannot be compared with each other.

## 1. What "anydoc" is

The owner most likely means **anydoc by Firecrawl**, [github.com/firecrawl/anydoc](https://github.com/firecrawl/anydoc). It is an MIT-licensed Rust library that "converts documents (Word, PowerPoint, Excel, OpenDocument, RTF, EPUB, CSV, and PDF) into clean GitHub-Flavored Markdown", with bindings for Node.js, Python and the browser through WebAssembly ([README](https://github.com/firecrawl/anydoc)). The repository had about 23,900 stars when read.

Where it stands today:

- Latest release v0.2.5, published 18 November 2026; the release history starts in early August 2026 ([releases](https://github.com/firecrawl/anydoc/releases)). It is a young project, not an old tool that has been overtaken.
- For PDFs it does not do its own work: "Text-based PDFs convert locally through [pdf-inspector](https://github.com/firecrawl/pdf-inspector)", and it does no OCR, so a scanned page fails with `NeedsOcr` ([README](https://github.com/firecrawl/anydoc)). Since v0.2.4 (27 August 2026) it names the pages that need OCR instead of silently dropping them ([release notes](https://github.com/firecrawl/anydoc/releases/tag/v0.2.4)).
- With `--ocr hosted` it sends "the whole document" to Firecrawl Parse, "since Parse has no page selection" ([README](https://github.com/firecrawl/anydoc)). That option must stay off for bank statements.
- Its published benchmark (100 documents, scored by an LLM judge) has a per-format table that covers Word, PowerPoint, Excel, OpenDocument, RTF and EPUB but **has no PDF row** ([README, Benchmark](https://github.com/firecrawl/anydoc)). The PDF evidence comes from pdf-inspector's own README instead: table TEDS 0.814 on the 200-PDF opendataloader-bench corpus, ahead of LiteParse (0.693), OpenDataLoader (0.489), PyMuPDF4LLM (0.401) and MarkItDown (0.273), measured 31 July 2026 by Firecrawl ([pdf-inspector README](https://github.com/firecrawl/pdf-inspector)). pdf-inspector says its table detection "handles financial tables, footnotes, and continuation tables across pages" (same source).
- Browser package: `@firecrawl/anydoc-wasm` (`await init(); toMarkdownBytes(bytes)`) and `@firecrawl/pdf-inspector-wasm` (`processPdf(bytes).markdown`) ([anydoc README](https://github.com/firecrawl/anydoc), [pdf-inspector README](https://github.com/firecrawl/pdf-inspector)).

So "there are better ones now" is half true. For PDFs with a text layer, anydoc's PDF engine is at the top of the one public benchmark that compares text-layer converters, but that benchmark was run by Firecrawl itself. For scans and photos it does nothing; that is where the document models in section 3 lead.

## 2. Which benchmarks to trust, and what they measure

| Benchmark | Run by | What it measures | Latest update | Caveats for bank statements |
| --- | --- | --- | --- | --- |
| [OmniDocBench](https://github.com/opendatalab/OmniDocBench) (CVPR 2025) | OpenDataLab (MinerU team) | Whole-page Markdown from page images. Overall = ((1 − text edit distance) × 100 + table TEDS + formula CDM) / 3. Also reports TEDS-S (structure only) and reading-order edit distance | Dataset v1.7 since 30 April 2026; leaderboard rows added up to 7 December 2026 (PaddleOCR-VL-1.8). The README table caption still says "v1.6_full" | Broad mix of document types, strong on Chinese and academic pages. Formula score is irrelevant here. Image input only, so it says nothing about text-layer converters |
| [olmOCR-Bench](https://github.com/allenai/olmocr/blob/main/olmocr/bench/README.md) | Allen Institute for AI | Pass rate of unit tests on PDF pages (text present, reading order, table cell relations, headers and footers) in categories including "Tables" | README last changed 6 November 2025 ([commit history](https://github.com/allenai/olmocr/commits/main/olmocr/bench/README.md)) | Official table is a year old; newer numbers on vendor pages are self-reported |
| [opendataloader-bench](https://github.com/opendataloader-project/opendataloader-bench) | OpenDataLoader project; the latest published run is Firecrawl's | 200 PDFs: reading order (NID), tables (TEDS), headings (MHS) | Run of 31 July 2026 in the [pdf-inspector README](https://github.com/firecrawl/pdf-inspector) | The only public comparison of text-layer converters, but the run cited is by an interested party |
| Vendor benchmarks (anydoc's LLM judge, Datalab's pages, LlamaIndex's rankings) | The vendor | Their own corpora | Various | Useful for what a vendor claims, not for ranking |

TEDS (tree edit distance similarity) compares the predicted table's HTML tree with the ground truth: it penalises both wrong cell text and wrong structure. TEDS-S ignores the text and scores structure only. For statements, a high TEDS matters because a merged or split column moves amounts into the wrong currency.

None of these benchmarks contains bank statements. They are a guide to which tools are worth testing, not a ranking for this job.

### OmniDocBench end-to-end, selected rows

From the [OmniDocBench README](https://github.com/opendatalab/OmniDocBench), read 8 December 2026:

| Model | Kind | Size | Overall | Table TEDS | Table TEDS-S |
| --- | --- | --- | --- | --- | --- |
| PaddleOCR-VL-1.8 | Document model | 0.9B | 97.43 | 96.63 | 98.33 |
| Youtu-Parsing-Omni | Document model | 5B | 97.11 | 97.13 | 98.55 |
| MinerU2.5-Pro | Document model | 1.2B | 95.75 | 93.42 | 95.92 |
| GLM-OCR | Document model | 0.9B | 95.22 | 92.83 | 95.39 |
| Gemini 3 Pro | General model | n/a | 92.91 | 89.15 | 92.96 |
| Gemini 3 Flash | General model | n/a | 92.62 | 89.29 | 93.51 |
| dots.ocr | Document model | 3B | 90.77 | 87.18 | 90.58 |
| DeepSeek-OCR 2 | Document model | 3B | 90.25 | 83.89 | 87.75 |
| Qwen3-VL-235B | General model | 235B | 89.78 | 83.07 | 86.75 |
| GPT-5.2 | General model | n/a | 86.59 | 82.95 | 87.93 |
| MinerU pipeline | Pipeline | n/a | 86.47 | 81.88 | 88.68 |
| olmOCR | Document model | 7B | 85.74 | 83.00 | 87.17 |
| Mistral OCR (version not stated) | Hosted API | n/a | 85.66 | 76.78 | 80.93 |
| Marker | Pipeline | n/a | 78.44 | 65.77 | 73.24 |

The general models on this board are a generation behind the ones on OpenRouter today (Gemini 4, GPT-6, Claude 5.5 families, per [OpenRouter's model list](https://openrouter.ai/api/v1/models)). No public board has scored those yet.

### olmOCR-Bench, Tables column

From the [official README](https://github.com/allenai/olmocr/blob/main/olmocr/bench/README.md) (last changed 6 November 2025): Chandra OCR 0.1.0 88.0, Nanonets-OCR2-3B 86.8, olmOCR v0.4.0 84.9, MinerU 2.5.4 84.9, PaddleOCR-VL 84.1, DeepSeek-OCR 80.2, Marker 1.10.1 72.9, Mistral OCR API 60.6. These are older versions than the current releases listed below.

## 3. The field, family by family

### 3a. Open-source converters and document models that run locally

Two very different kinds of tool share this family.

**Text-layer converters** read the characters already in the PDF. They are fast, need no model, and some compile to WebAssembly, so they can run on the person's device. They cannot read scans or photos.

| Tool | Latest version | Licence | Runs in the browser? | Table evidence | Weak points with tables |
| --- | --- | --- | --- | --- | --- |
| [pdf-inspector](https://github.com/firecrawl/pdf-inspector) (Firecrawl; anydoc's PDF engine) | Benchmarked at 0.2.6; npm `@firecrawl/pdf-inspector-wasm` | MIT | Yes | 0.814 TEDS, opendataloader-bench, 31 Jul 2026 | Table detection is "rectangle-based and heuristic"; flags broken font encodings so callers can fall back to OCR ([README](https://github.com/firecrawl/pdf-inspector)) |
| [anydoc](https://github.com/firecrawl/anydoc) | v0.2.5, 18 Nov 2026 | MIT | Yes | Same engine as above for PDF | No OCR; whole file goes to Firecrawl if hosted OCR is turned on |
| [LiteParse](https://github.com/run-llama/liteparse) (LlamaIndex) | wasm-v2.23.0, 7 Dec 2026 ([releases](https://github.com/run-llama/liteparse/releases)) | Apache-2.0 | Yes (WebAssembly build) | 0.693 TEDS at v2.10.1, opendataloader-bench run above | Lower table score in that run |
| [OpenDataLoader PDF](https://github.com/opendataloader-project/opendataloader-pdf) | v2.5.25, 8 Dec 2026 | Apache-2.0 | Not checked | 0.489 TEDS at v2.2.1, same run | Lower table score in that run |
| [MarkItDown](https://github.com/microsoft/markitdown) (Microsoft) | v0.1.10, 3 Dec 2026 | MIT | No (Python) | 0.273 TEDS at v0.1.5, same run | Weakest tables in that run |
| pdf.js text items (already in this app) | as bundled | Apache-2.0 | Already running | Not benchmarked | Gives positioned text, not tables; the app must rebuild rows and columns itself |

Release dates and licences above come from each repository's GitHub API record, read 8 December 2026.

**Document models** look at page images and write Markdown. They lead OmniDocBench and read scans and photos, but they are Python programs that want a GPU. None can run inside a Cloudflare Worker (no Python, no native binaries) or in the browser at a usable speed. None of them is offered on OpenRouter ([model list](https://openrouter.ai/api/v1/models), searched for OCR, Paddle, MinerU, dots, olmOCR, GLM-OCR) or on Workers AI ([model catalogue](https://developers.cloudflare.com/workers-ai/llms.txt)).

| Model or toolkit | Latest release | Licence (code) | OmniDocBench table TEDS | Notes |
| --- | --- | --- | --- | --- |
| [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) / PaddleOCR-VL-1.8 | PaddleOCR v3.8.0, 3 Dec 2026 | Apache-2.0 | 96.63 (leaderboard row added 7 Dec 2026) | 0.9B parameters; top Overall score |
| [MinerU](https://github.com/opendatalab/MinerU) / MinerU2.5-Pro | mineru 4.4.0, 8 Dec 2026 | GitHub reports a non-standard licence ("NOASSERTION"); read it before use | 93.42 | Made by the benchmark's own team |
| [GLM-OCR](https://github.com/zai-org/GLM-OCR) | v0.1.5, 8 Apr 2026 | Apache-2.0 | 92.83 | 0.9B |
| [DeepSeek-OCR 2](https://github.com/deepseek-ai/DeepSeek-OCR-2) | no tagged release; last push 3 Feb 2026 | Apache-2.0 | 83.89 | 3B |
| [Docling](https://github.com/docling-project/docling) (IBM origin) | v2.157.0, 8 Dec 2026 | MIT | Not on the board | Python pipeline; also reads text layers |
| [Marker](https://github.com/datalab-to/marker) (Datalab) | v2.2.1, 7 Dec 2026 | Apache-2.0 (code) | 65.77 (version not stated) | Pipeline; Datalab sells it hosted |
| [Chandra](https://github.com/datalab-to/chandra) (Datalab) | v0.3.0, 16 Nov 2026 | Apache-2.0 (code) | Not on the board | 88.0 on olmOCR-Bench Tables at v0.1.0 |
| [olmOCR](https://github.com/allenai/olmocr) (AllenAI) | v0.4.27, 12 Mar 2026 | Apache-2.0 | 83.00 | 7B |

Model weight licences can differ from code licences; they were not checked for this note.

### 3b. Hosted document-parsing APIs

All need a new account and key, which this study did not create. None is reachable with the credentials already used by the product.

| Service | Current model or tier | Price per 1,000 pages | Data retention and training | Benchmark |
| --- | --- | --- | --- | --- |
| [Mistral OCR](https://docs.mistral.ai/models/ocr-4-1) | OCR 4.1 (GA) | $4; $5 with annotations ([model page](https://docs.mistral.ai/models/ocr-4-1)) | Zero data retention "available on pay-as-you-go for supported stateless API calls" ([Mistral ZDR docs](https://docs.mistral.ai/admin/monitor-comply/zero-data-retention)); training opt-out is a separate admin setting ([help article](https://help.mistral.ai/en/articles/455207-can-i-opt-out-of-my-input-or-output-data-being-used-for-training)) | Unnamed Mistral OCR version: 76.78 TEDS (OmniDocBench), 60.6 Tables (olmOCR-Bench, 2025) |
| [Reducto](https://reducto.ai/pricing.md) | Parse r-1 / r-1 mini | $10 / $1; batch 20% off | Zero data retention agreements are listed under the Growth plan, not Standard ([pricing](https://reducto.ai/pricing.md)) | Not on the public boards above |
| [Datalab](https://www.datalab.to/pricing.md) (Marker, Chandra hosted) | Convert lite / fast / balanced / accurate | $0.50 / $1.33 / $4 / $10 | Opt-in "share data for model training" saves 25%; DPA only on annual Launch and above ([pricing](https://www.datalab.to/pricing.md)) | Chandra 0.1.0: 88.0 olmOCR-Bench Tables |
| [LlamaParse](https://developers.llamaindex.ai/llamaparse/general/pricing/) (LlamaIndex) | Fast / Cost-effective / Agentic / Agentic Plus | 1, 3, 10 or 25 credits a page at $1.50 per 1,000 credits pay-as-you-go, so $1.50 to $37.50 ([llms.txt](https://www.llamaindex.ai/llms.txt)) | Not checked | Not on the public boards above |
| [Firecrawl Parse](https://www.firecrawl.dev/parse) | Parse | 1 credit per PDF page ([Parse page](https://www.firecrawl.dev/parse)) | Zero data retention only on Enterprise plans ([security docs](https://docs.firecrawl.dev/security)) | None |
| [Google Document AI](https://cloud.google.com/products/document-ai/pricing) | Layout Parser | $10 (read from the pricing page) | Not checked | Not on the boards |
| Azure Document Intelligence | Layout | Not verified: the [pricing page](https://azure.microsoft.com/en-us/pricing/details/document-intelligence/) renders figures with JavaScript | Not checked | Not on the boards |
| Amazon Textract | Analyze Document with Tables | Not verified: the [pricing page](https://aws.amazon.com/textract/pricing/) fills figures per region with JavaScript | Not checked | Not on the boards |

A Worker can call any of these over HTTPS, so the Worker constraint does not rule them out. Accounts, keys, retention terms and price do.

### 3c. What the platforms this project already uses offer

#### Cloudflare Workers AI

- **`toMarkdown`**, from the `env.AI` binding or `POST /accounts/{id}/ai/tomarkdown` ([REST docs](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/usage/rest-api/)). It is "free for most format conversions"; image conversion uses Workers AI models and can cost neurons ([overview](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/)).
- How it treats PDFs: it looks for a PDF/UA `StructTree` (tagged structure); "If none is obtained, we extract the text of the page *as-is* and return it" ([how it works](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/how-it-works/), page dated 15 October 2026). Bank statements are usually not tagged PDFs [INFERENCE], so for them this is plain text extraction with no table rebuild, done on a server after the unmasked PDF has been uploaded.
- How it treats images: object detection with `@cf/facebook/detr-resnet-50`, then a description from `@cf/google/gemma-4-26b-a4b-it`, after resizing anything larger than 1280 × 720 ([how it works](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/how-it-works/)). That is an image description, not a transcription, and the downscale loses small print on a statement photo.
- **No dedicated OCR or document model** is in the catalogue ([model list](https://developers.cloudflare.com/workers-ai/llms.txt)). Vision-capable chat models with prices from the [pricing page](https://developers.cloudflare.com/workers-ai/platform/pricing/) (dated 18 November 2026):

| Model | Input / output per million tokens |
| --- | --- |
| `@cf/google/gemma-4-26b-a4b-it` | $0.10 / $0.30 |
| `@cf/zai-org/glm-5.3-flash` (needs a paid plan) | $0.15 / $0.50 |
| `@cf/meta/llama-4-scout-17b-16e-instruct` | $0.27 / $0.85 |
| `@cf/mistralai/mistral-small-3.1-24b-instruct` | $0.351 / $0.555 |
| `@cf/qwen/qwen3.8-27b` | $0.45 / $3.20 |
| `@cf/moonshotai/kimi-k2.6` (needs a paid plan) | $0.95 / $4.00 |

  10,000 neurons a day are free; beyond that $0.011 per 1,000 neurons on Workers Paid (same page).
- **Data**: "For standard inference requests that do not invoke a stateful feature, Cloudflare does not retain inputs or outputs", and "Cloudflare does not use Customer Content processed by Workers AI to train AI models" ([data usage](https://developers.cloudflare.com/workers-ai/platform/data-usage/)). Turning on AI Gateway logging or caching changes that (same page).

#### OpenRouter

From the [PDF inputs guide](https://openrouter.ai/docs/guides/overview/multimodal/pdfs), read 8 December 2026:

- PDFs go in a `file` content part on Chat Completions (`{ "type": "file", "file": { "filename": "a.pdf", "file_data": "data:application/pdf;base64,..." } }`) and work on any model.
- The `file-parser` plugin picks the engine: `{ "id": "file-parser", "pdf": { "engine": "cloudflare-ai" | "mistral-ocr" | "native" } }`.

| Engine | What it is | Price |
| --- | --- | --- |
| `cloudflare-ai` | "Converts PDFs to markdown using Cloudflare Workers AI", i.e. `toMarkdown` above. The old `pdf-text` engine now redirects here | Free |
| `mistral-ocr` | Mistral's OCR; at most 8 extracted images forwarded to the model | $2 per 1,000 pages; $2.20 when pinned to the US region; billed even with your own key |
| `native` | The file goes to the model provider as is | Input tokens |

- **Default when no engine is set**: native if the model supports files, "and if that's not available, we will use the `mistral-ocr` engine" (same guide). A request to a text-only model therefore incurs OCR fees silently.
- **ZDR does not cover plugins.** "ZDR enforcement only applies to provider routing for inference requests. It does not apply to plugins and tools you choose to enable" ([ZDR docs](https://openrouter.ai/docs/guides/features/zdr)). The product's `zdr: true` setting does not protect a PDF that goes through `mistral-ocr` (or, by the same wording, `cloudflare-ai`).
- Google models on Vertex use "Safety Retention" since 18 October 2026: prompts flagged by classifiers may be kept up to 90 days, not used for training, and these endpoints "don't meet a strict Zero Data Retention requirement" ([ZDR docs](https://openrouter.ai/docs/guides/features/zdr)). Whether a `zdr: true` request can reach them depends on the account's Safety Retention setting (same page).
- The Mistral OCR version behind the `mistral-ocr` engine is not stated. Its $2 price is half Mistral's own OCR 4.1 list price ($4, [model page](https://docs.mistral.ai/models/ocr-4-1)), which suggests an older model [INFERENCE].

### 3d. Sending the PDF or page images straight to a multimodal model

No converter: the model reads the page and returns the JSON directly. On OpenRouter this is the `native` engine for PDFs and an `image_url` part for photos. File-capable models and list prices from [`GET /api/v1/models`](https://openrouter.ai/api/v1/models), 8 December 2026:

| Model | Input / output per million tokens | Accepts |
| --- | --- | --- |
| `anthropic/claude-haiku-5.5` | $0.10 / $0.50 | text, image, file |
| `openai/gpt-6-luna` | $0.10 / $0.50 | text, image, file |
| `meta/muse-ember` | $0.10 / $0.50 | text, image, file, audio, video |
| `google/gemini-4-hydrogen` | $1.50 / $7.50 | text, image, file, audio, video |
| `mistralai/mistral-medium-3-5` | $1.50 / $7.50 | text, image, file |
| `openai/gpt-6.1-terra` | $1.00 / $5.00 | text, image, file |
| `google/gemini-4-neon` | $3.00 / $15.00 | text, image, file, audio, video |
| `anthropic/claude-sonnet-5.5` | $2.00 / $10.00 | text, image, file |

How a PDF page is counted differs by provider, which matters more than the list price:

- **Gemini 4 and 3**: about 280, 560 (default) or 1,120 tokens per page image depending on resolution; "embedded PDF text is extracted alongside page images at no extra token charge" ([Gemini document understanding](https://ai.google.dev/gemini-api/docs/document-processing)).
- **Claude**: each page is sent as text plus an image; text "typically uses 1,500–3,000 tokens" per page and the image "at most 1,568 visual tokens" ([Claude PDF support](https://platform.claude.com/docs/en/build-with-claude/pdf-support)).
- **OpenAI**: not checked for this note.

Table quality: Gemini 3 Flash scores 89.29 TEDS and Gemini 3 Pro 89.15 on OmniDocBench, behind the small document models at 93 to 97 ([OmniDocBench](https://github.com/opendatalab/OmniDocBench)). The current Gemini 4, GPT-6 and Claude 5.5 models are not on that board. General models also add a risk the converters do not have: they can write plausible numbers that are not on the page, which a strict schema does not catch.

## 4. Recommendation: the paper view, before the experiment

> This section was written before CompatLab's results. It says what fits the product's constraints on paper. The experiment on the real statements decides.

**Fits on paper**

1. **PDF with a text layer: convert on the device, mask, then a cheap text model.** The app already has pdf.js text items with coordinates. Rebuilding rows from them, or running `@firecrawl/pdf-inspector-wasm` (the best text-layer table score in the one public comparison), costs nothing, keeps the unmasked file on the device, and lets the app replace account and card numbers before sending. The model call reuses the existing OpenRouter client with `zdr: true` and strict JSON. At $0.10 / $0.50 per million tokens, a six-page statement is a fraction of a cent [INFERENCE: assumes about 2,000 text tokens a page and about 5,000 output tokens]. This is the route the privacy position prefers, and the experiment should test whether plain positioned text is enough or whether a Markdown table from pdf-inspector reads better.
2. **Photo or screenshot of a statement: send the image straight to a vision model.** There is no text layer to convert, and no local OCR fits a Worker or a browser. Options already within reach: a file-capable model on OpenRouter under `zdr: true` (Claude Haiku 5.5 or GPT-6 Luna at $0.10 / $0.50, Gemini 4 Hydrogen at $1.50 / $7.50 if accuracy needs it), or a Workers AI vision model such as Gemma 4 26B ($0.10 / $0.30) under Cloudflare's no-retention, no-training terms. Masking is not possible before the call, so the person should be told the image leaves the device.
3. **PDF whose text layer is missing or broken: the PDF itself to a multimodal model, with `engine: "native"` set explicitly.** pdf-inspector and anydoc detect scanned pages and broken font encodings, so the browser can decide when to fall back. Setting the engine explicitly avoids the silent `mistral-ocr` default.

**Ruled out on paper**

| Route | Why |
| --- | --- |
| Local document models (PaddleOCR-VL, MinerU, GLM-OCR, Docling, Marker, Chandra, olmOCR) | Python and GPU; cannot run in a Worker or a browser, and none is hosted on OpenRouter or Workers AI |
| OpenRouter `mistral-ocr` engine | Plugins are outside OpenRouter's ZDR enforcement; adds $2 per 1,000 pages; its benchmarked table scores (76.78 TEDS, 60.6 olmOCR Tables) are below the alternatives |
| Workers AI `toMarkdown` / OpenRouter `cloudflare-ai` for PDFs | Free and private enough, but for untagged PDFs it returns the same page text the browser already has, after the unmasked file is uploaded. Worth one run in the experiment to confirm, not a product route unless it wins |
| anydoc `--ocr hosted` and Firecrawl Parse | Sends the whole document to Firecrawl; zero retention only on Enterprise |
| Reducto, Datalab, LlamaParse, Google, Azure, AWS | A new vendor account and key; zero retention is a contract tier at Reducto and Firecrawl and was not checked at the others; $1 to $37.50 per 1,000 pages on top of the model call; would have to beat route 1 by a clear margin to earn the extra processor |
| Mistral OCR 4.1 direct | Possible with pay-as-you-go ZDR, but a new key and $4 per 1,000 pages for a step the text layer already covers; a candidate only if images turn out to need a specialist OCR before the model |
