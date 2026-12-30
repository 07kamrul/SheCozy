#!/bin/bash
# SheCozy end-to-end smoke test against a running API (default http://localhost:8000).
# Requires a seeded database (backend/app/seed.py). Admin login uses ADMIN_BOOTSTRAP_EMAIL and
# ADMIN_BOOTSTRAP_PASSWORD, the same values the database was seeded with.
set -uo pipefail
: "${ADMIN_BOOTSTRAP_EMAIL:?set ADMIN_BOOTSTRAP_EMAIL}" "${ADMIN_BOOTSTRAP_PASSWORD:?set ADMIN_BOOTSTRAP_PASSWORD}"
BASE="${1:-http://localhost:8000}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
fail() { echo "FAIL: $*"; exit 1; }
py() { python3 -I -c "$1"; }
curl_json() { curl -fsS "$@" > "$WORK/last.json" || fail "request failed: $*"; py 'import json;d=json.load(open("'"$WORK"'/last.json"));print(json.dumps(d))'; }

echo "1. Public product list"
curl_json "$BASE/api/v1/products?limit=10" > "$WORK/products.json"
SLUG=$(py 'import json;d=json.load(open("'"$WORK"'/products.json"));items=d["data"];print(items[0]["slug"] if items else "")')
[ -n "$SLUG" ] || fail "no products returned (is the DB seeded?)"
echo "   ok — using product $SLUG"

echo "2. Product detail (pick in-stock variant)"
curl_json "$BASE/api/v1/products/$SLUG" > "$WORK/detail.json"
VARIANT=$(py 'import json;d=json.load(open("'"$WORK"'/detail.json"))["data"];vs=[v for v in d.get("variants",[]) if v.get("is_active",True) and v.get("available",1)>0];print(vs[0]["id"] if vs else "")')
PRICE=$(py 'import json;d=json.load(open("'"$WORK"'/detail.json"))["data"];vs=[v for v in d.get("variants",[]) if v.get("is_active",True) and v.get("available",1)>0];print(vs[0]["price"] if vs else 0)')
[ -n "$VARIANT" ] || fail "product has no purchasable variant"
echo "   ok — variant $VARIANT at ৳$PRICE"

echo "3. Locations (first area with data)"
curl_json "$BASE/api/v1/locations/divisions" > "$WORK/div.json"
AREA=""
for DIV in $(py 'import json;d=json.load(open("'"$WORK"'/div.json"));print(" ".join(str(x["id"]) for x in d["data"]))'); do
  curl_json "$BASE/api/v1/locations/districts?division=$DIV" > "$WORK/dis.json"
  for DIS in $(py 'import json;d=json.load(open("'"$WORK"'/dis.json"));print(" ".join(str(x["id"]) for x in d["data"]))'); do
    curl_json "$BASE/api/v1/locations/areas?district=$DIS" > "$WORK/areas.json"
    AREA=$(py 'import json;d=json.load(open("'"$WORK"'/areas.json"));print(d["data"][0]["id"] if d["data"] else "")')
    [ -n "$AREA" ] && break 2
  done
done
[ -n "$AREA" ] || fail "no areas seeded"
echo "   ok — area $AREA"

echo "4. Shipping quote (COD)"
curl_json -X POST "$BASE/api/v1/checkout/quote" -H 'Content-Type: application/json' \
  -d "{\"area_id\":$AREA,\"payment_method\":\"cod\",\"buy_now\":{\"variant_id\":$VARIANT,\"qty\":1}}" > "$WORK/quote.json"
GRAND=$(py 'import json;d=json.load(open("'"$WORK"'/quote.json"));print(d["data"]["grand_total"])')
echo "   ok — grand total ৳$GRAND"

echo "5. Guest COD order"
curl_json -X POST "$BASE/api/v1/orders" -H 'Content-Type: application/json' > "$WORK/place.json" -d '{
  "customer": {"name":"Smoke Test","phone":"+8801700000001"},
  "address": {"area_id":'"$AREA"',"address_line":"12 Test Road, Flat 3"},
  "payment_method":"cod",
  "buy_now": {"variant_id":'"$VARIANT"',"qty":1}
}' || true
STATUS=$(py 'import json;d=json.load(open("'"$WORK"'/place.json"));print(d.get("success"))')
CODE=$(py 'import json;d=json.load(open("'"$WORK"'/place.json"));print(((d.get("data") or {}).get("order") or {}).get("code",""))')
ERR=$(py 'import json;d=json.load(open("'"$WORK"'/place.json"));print(d.get("error") or "")')
if [ "$STATUS" = "True" ] && [ -n "$CODE" ]; then
  echo "   ok — order $CODE created"
elif echo "$ERR" | grep -qi "otp"; then
  echo "   WARN — order needs OTP verification; verify manually: $ERR"
else
  fail "order placement failed: $ERR"
fi

echo "6. Admin login"
# Sent from a file so the password never shows up in the process list or in a failure message.
ADMIN_BOOTSTRAP_EMAIL="$ADMIN_BOOTSTRAP_EMAIL" ADMIN_BOOTSTRAP_PASSWORD="$ADMIN_BOOTSTRAP_PASSWORD" \
  py 'import json,os;e=os.environ;print(json.dumps({"identifier":e["ADMIN_BOOTSTRAP_EMAIL"],"password":e["ADMIN_BOOTSTRAP_PASSWORD"]}))' > "$WORK/creds.json"
curl_json -c "$WORK/cookies.txt" -X POST "$BASE/api/v1/admin/auth/login" -H 'Content-Type: application/json' \
  -d @"$WORK/creds.json" > "$WORK/login.json"
TOKEN=$(py 'import json;d=json.load(open("'"$WORK"'/login.json"));print(d["data"]["access_token"])')
[ -n "$TOKEN" ] || fail "admin login returned no token"
echo "   ok — token received"

AUTH="Authorization: Bearer $TOKEN"
echo "7. Admin me + dashboard"
curl_json -H "$AUTH" "$BASE/api/v1/admin/auth/me" > /dev/null || fail "admin /me"
curl_json -H "$AUTH" "$BASE/api/v1/admin/dashboard/summary" > /dev/null || fail "admin dashboard"
echo "   ok"

if [ -n "$CODE" ]; then
  echo "8. Order visible to admin + status transitions + invoice"
  curl_json -H "$AUTH" "$BASE/api/v1/admin/orders?q=$CODE" > "$WORK/admord.json"
  FOUND=$(py 'import json;d=json.load(open("'"$WORK"'/admord.json"));items=d["data"];print(items[0]["code"] if items and items[0]["code"]=="'"$CODE"'" else "")')
  [ -n "$FOUND" ] || fail "order $CODE not found in admin list"
  for TO in confirmed processing; do
    curl_json -X POST -H "$AUTH" -H 'Content-Type: application/json' "$BASE/api/v1/admin/orders/$CODE/status" -d "{\"to\":\"$TO\"}" > /dev/null || fail "transition to $TO"
  done
  echo "   ok — moved to processing"
  curl -fsS -H "$AUTH" "$BASE/api/v1/admin/orders/$CODE/invoice" -o /dev/null || fail "invoice"
  echo "   ok — invoice renders"
fi

echo "ALL SMOKE CHECKS PASSED"
