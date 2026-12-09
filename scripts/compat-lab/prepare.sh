#!/usr/bin/env bash
# Builds the non-device inputs of the experiment from demo-data/: page images and local converter output.
# Usage: scripts/compat-lab/prepare.sh images <id>... | convert <converter> <id>...
# Converters: anydoc (npx @firecrawl/anydoc, local only), markitdown (uvx), pymupdf4llm (uv), cloudflare (Workers AI toMarkdown;
# sends the PDF to Cloudflare, so only the owner's own statements).
# Needs truth.test.ts run first (artifacts/tmp/compat-lab/truth/<id>.json maps an id to its file).
set -euo pipefail
cd "$(dirname "$0")/../.."
OUT=artifacts/tmp/compat-lab
pdf_of() { echo "demo-data/$(jq -r .path "$OUT/truth/$1.json")"; }

case "$1" in
images)
  shift
  for id in "$@"; do
    pdf=$(pdf_of "$id")
    for variant in normal low phone; do mkdir -p "$OUT/img/$variant/$id"; rm -f "$OUT/img/$variant/$id"/*; done
    pdftoppm -r 150 -png "$pdf" "$OUT/img/normal/$id/page"
    pdftoppm -r 72 -png "$pdf" "$OUT/img/low/$id/page"
    # A phone photo: slight rotation on a grey surface, soft focus, uneven light, JPEG at low quality.
    for png in "$OUT/img/normal/$id"/*.png; do
      name=$(basename "$png" .png)
      magick "$png" -background '#8a8a85' -rotate 1.7 -blur 0x0.7 \
        \( +clone -sparse-color Barycentric '0,0 gray(92%) %w,%h gray(100%)' \) -compose multiply -composite \
        -attenuate 0.4 +noise Gaussian -quality 45 "$OUT/img/phone/$id/$name.jpg"
    done
  done
  ;;
convert)
  converter=$2
  shift 2
  mkdir -p "$OUT/conv/$converter"
  for id in "$@"; do
    pdf=$(pdf_of "$id")
    target="$OUT/conv/$converter/$id.md"
    start=$(date +%s.%N)
    case "$converter" in
    anydoc) npx --yes @firecrawl/anydoc "$pdf" -o "$target" >/dev/null || { echo "anydoc $id failed"; rm -f "$target"; continue; } ;;
    markitdown) uvx --from 'markitdown[pdf]' markitdown "$pdf" >"$target" || { echo "markitdown $id failed"; continue; } ;;
    pymupdf4llm) uv run --quiet --with pymupdf4llm python -c 'import sys, pymupdf4llm; sys.stdout.write(pymupdf4llm.to_markdown(sys.argv[1]))' "$pdf" >"$target" ;;
    cloudflare)
      case "$pdf" in demo-data/cc/* | demo-data/bank/* | demo-data/davibank/* | demo-data/davivienda/*) ;; *) echo "$id: not the owner's, skipped" >&2; continue ;; esac
      curl -sf -X POST "https://api.cloudflare.com/client/v4/accounts/$CF_ACCOUNT_ID/ai/tomarkdown" \
        -H "Authorization: Bearer $CF_API_TOKEN" -F "files=@$pdf;type=application/pdf" | jq -r '.result[0].data' >"$target"
      ;;
    *) echo "unknown converter $converter" >&2; exit 2 ;;
    esac
    echo "$converter $id $(wc -c <"$target") bytes $(echo "$(date +%s.%N) - $start" | bc) s"
  done
  ;;
esac
