#!/bin/bash
# Read-only catalog check after importing a scraped catalog bundle (safe to run against production).
# Usage: infra/catalog_check.sh [BASE_URL] [MIN_PRODUCTS] [SAMPLE_PRODUCTS]
#   BASE_URL        default http://localhost:8000 (e.g. https://shecozy.anshintech.dpdns.org)
#   MIN_PRODUCTS    fail if the public product total is below this (default 400)
#   SAMPLE_PRODUCTS product detail pages to open; every image on them must return 200 (default 20)
set -uo pipefail
BASE="${1:-http://localhost:8000}"
MIN_PRODUCTS="${2:-400}"
SAMPLE="${3:-20}"
PAGE_LIMIT=100
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
fail() { echo "FAIL: $*"; exit 1; }
py() { python3 -I -c "$1"; }
get() { curl -fsS "$1" -o "$2" || fail "request failed: $1"; }

echo "1. Product total"
get "$BASE/api/v1/products?limit=$PAGE_LIMIT" "$WORK/p1.json"
TOTAL=$(py 'import json;print(json.load(open("'"$WORK"'/p1.json"))["meta"]["total"])')
[ "$TOTAL" -ge "$MIN_PRODUCTS" ] || fail "only $TOTAL products (expected >= $MIN_PRODUCTS)"
echo "   ok — $TOTAL products"

echo "2. Categories and brands"
get "$BASE/api/v1/categories" "$WORK/cats.json"
get "$BASE/api/v1/brands" "$WORK/brands.json"
CATS=$(py 'import json;print(len(json.load(open("'"$WORK"'/cats.json"))["data"]))')
BRANDS=$(py 'import json;print(len(json.load(open("'"$WORK"'/brands.json"))["data"]))')
[ "$CATS" -gt 0 ] || fail "no categories"
echo "   ok — $CATS top-level categories, $BRANDS brands"

echo "3. Card images on first page"
py 'import json
for p in json.load(open("'"$WORK"'/p1.json"))["data"]:
    if p.get("image_url"): print(p["image_url"])' > "$WORK/urls.txt"
CARDLESS=$(py 'import json;print(sum(1 for p in json.load(open("'"$WORK"'/p1.json"))["data"] if not p.get("image_url")))')
[ "$CARDLESS" -eq 0 ] || echo "   WARN — $CARDLESS products on page 1 have no card image"

echo "4. Detail pages for $SAMPLE products"
for SLUG in $(py 'import json,random
items=json.load(open("'"$WORK"'/p1.json"))["data"]
print(" ".join(p["slug"] for p in random.sample(items, min('"$SAMPLE"', len(items)))))'); do
  get "$BASE/api/v1/products/$SLUG" "$WORK/detail.json"
  py 'import json
d=json.load(open("'"$WORK"'/detail.json"))["data"]
assert d["variants"], "no variants"
for i in d["images"]: print(i["url"])' >> "$WORK/urls.txt" || fail "product $SLUG has no variants"
done
echo "   ok — all sampled products have variants"

echo "5. Image URLs return 200"
BAD=0
CHECKED=0
for URL in $(sort -u "$WORK/urls.txt"); do
  case "$URL" in http*) FULL="$URL" ;; *) FULL="$BASE$URL" ;; esac
  CODE=$(curl -s -o /dev/null -w '%{http_code}' "$FULL")
  CHECKED=$((CHECKED + 1))
  if [ "$CODE" != "200" ]; then echo "   $CODE $FULL"; BAD=$((BAD + 1)); fi
done
[ "$BAD" -eq 0 ] || fail "$BAD of $CHECKED images not reachable"
echo "   ok — $CHECKED images reachable"

echo "ALL CATALOG CHECKS PASSED"
