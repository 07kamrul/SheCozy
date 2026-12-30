#!/bin/bash
# Read-only check of a running shop (safe to run against production): nothing that was copied from another
# shop is public, and what is on sale works.
# Usage: infra/catalog_check.sh [BASE_URL] [MIN_PRODUCTS] [SAMPLE_PRODUCTS]
#   BASE_URL        default http://localhost:8000 (e.g. https://shecozy.anshintech.dpdns.org)
#   MIN_PRODUCTS    fail if fewer products are on sale (default 0: a shop without products yet is fine)
#   SAMPLE_PRODUCTS product detail pages to open; every image on them must return 200 (default 20)
set -uo pipefail
BASE="${1:-http://localhost:8000}"
MIN_PRODUCTS="${2:-0}"
SAMPLE="${3:-20}"
API="$BASE/api/v1"
PAGE_LIMIT=100
COPIED_IMAGES="$(cd "$(dirname "$0")/.." && pwd)/backend/datastored/media/scraped"
COPIED_LINKS=20  # copied images to try by direct link
COPIED_MARKS='/media/scraped/|brashop'  # the folder of the copied images, and the shop they came from
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
fail() { echo "FAIL: $*"; exit 1; }
py() { python3 -I -c "$1" "${@:2}"; }
get() { curl -fsS "$1" -o "$2" || fail "request failed: $1"; }
status_of() { curl -s -o /dev/null -w '%{http_code}' "$1"; }

echo "1. Products on sale"
get "$API/products?limit=$PAGE_LIMIT" "$WORK/products-1.json"
TOTAL=$(py 'import json,sys; print(json.load(open(sys.argv[1]))["meta"]["total"])' "$WORK/products-1.json")
for ((PAGE = 2; (PAGE - 1) * PAGE_LIMIT < TOTAL; PAGE++)); do
  get "$API/products?limit=$PAGE_LIMIT&page=$PAGE" "$WORK/products-$PAGE.json"
done
COPIED=$(py 'import json,sys
shown = {p["slug"]: p.get("image_url") or "" for path in sys.argv[1:] for p in json.load(open(path))["data"]}
copied = [slug for slug, image in shown.items() if "/media/scraped/" in image]
print(len(copied), ", ".join(copied[:5]))' "$WORK"/products-*.json)
[ "${COPIED%% *}" -eq 0 ] || fail "${COPIED%% *} of $TOTAL products show a copied photo, for example ${COPIED#* }"
[ "$TOTAL" -ge "$MIN_PRODUCTS" ] || fail "only $TOTAL products (expected >= $MIN_PRODUCTS)"
echo "   ok — $TOTAL products, none with a copied photo"

echo "2. Everything else shoppers can see"
get "$API/seo/sitemap.xml" "$WORK/sitemap.xml"
CONTENT=$(py 'import re,sys
paths = re.findall(r"/(page|blog|collections)/([^<]+)</loc>", open(sys.argv[1]).read())
folders = {"page": "pages", "blog": "blog/posts", "collections": "collections"}
print(" ".join(f"{folders[kind]}/{slug}" for kind, slug in paths))' "$WORK/sitemap.xml")
SHOWN="settings/public app/config categories brands home home?platform=app faqs blog/posts?limit=50 $CONTENT"
CHECKED=0
for ITEM in $SHOWN; do
  get "$API/$ITEM" "$WORK/shown.json"
  FOUND=$(grep -oiE ".{0,60}($COPIED_MARKS).{0,40}" "$WORK/shown.json" | head -1)
  [ -z "$FOUND" ] || fail "$ITEM still holds copied content: $FOUND"
  CHECKED=$((CHECKED + 1))
done
CATEGORIES=$(curl -fsS "$API/categories" | py 'import json,sys; print(len(json.load(sys.stdin)["data"]))')
[ "$CATEGORIES" -gt 0 ] || fail "no categories"
echo "   ok — $CHECKED places without copied content, $CATEGORIES top-level categories"

echo "3. Direct links to the copied images"
if [ -d "$COPIED_IMAGES" ]; then
  FILES=$(cd "$COPIED_IMAGES" && find . -type f | sort | awk -v n="$COPIED_LINKS" '
    { file[NR] = substr($0, 3) } END { for (i = 0; i < n && i < NR; i++) print file[1 + int(i * NR / n)] }')
  for FILE in $FILES; do
    CODE=$(status_of "$BASE/media/scraped/$FILE")
    [ "$CODE" = 404 ] || fail "$BASE/media/scraped/$FILE answers $CODE instead of 404. Run
      scripts.remove_copied_images (docs/15-catalog-import-runbook.md), then empty the cache of your CDN."
  done
  echo "   ok — $(echo "$FILES" | wc -l | tr -d ' ') links tried, none works"
else
  echo "   SKIPPED — $COPIED_IMAGES is not here, so the file names are unknown"
fi

echo "4. Detail pages for up to $SAMPLE products"
: > "$WORK/urls.txt"
SAMPLED=0
for SLUG in $(py 'import json,random,sys
slugs = [p["slug"] for path in sys.argv[2:] for p in json.load(open(path))["data"]]
print(" ".join(random.sample(slugs, min(int(sys.argv[1]), len(slugs)))))' "$SAMPLE" "$WORK"/products-*.json); do
  get "$API/products/$SLUG" "$WORK/detail.json"
  ! grep -qiE "$COPIED_MARKS" "$WORK/detail.json" || fail "product $SLUG still holds copied content"
  py 'import json,sys
detail = json.load(open(sys.argv[1]))["data"]
assert detail["variants"], "no variants"
for image in detail["images"]: print(image["url"])' "$WORK/detail.json" >> "$WORK/urls.txt" ||
    fail "product $SLUG has no variants"
  SAMPLED=$((SAMPLED + 1))
done
echo "   ok — all $SAMPLED opened products have variants"

echo "5. Their images return 200"
BAD=0
CHECKED=0
for URL in $(sort -u "$WORK/urls.txt"); do
  case "$URL" in http*) FULL="$URL" ;; *) FULL="$BASE$URL" ;; esac
  CODE=$(status_of "$FULL")
  CHECKED=$((CHECKED + 1))
  if [ "$CODE" != "200" ]; then echo "   $CODE $FULL"; BAD=$((BAD + 1)); fi
done
[ "$BAD" -eq 0 ] || fail "$BAD of $CHECKED images not reachable"
echo "   ok — $CHECKED images reachable"

echo "ALL CATALOG CHECKS PASSED"
