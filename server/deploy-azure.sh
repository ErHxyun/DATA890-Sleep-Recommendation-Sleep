#!/usr/bin/env bash
# Deploys the selector (this folder) to Azure App Service, so the iPhone app can reach it over
# https instead of http://localhost. Safe to run again: it reuses the app it created and just
# redeploys the code and settings.
#
#   brew install azure-cli && az login     # once, in your own terminal
#   bash server/deploy-azure.sh
#
# Options (environment variables):
#   AZURE_RESOURCE_GROUP  default DATA890-Team3
#   AZURE_SKU             default F1 (free: sleeps when idle, first call after a pause is slow);
#                         B1 (~13 USD/month) stays warm - use it for the presentation
#   AZURE_APP_NAME        default sleepscience-selector-<random>, remembered in .azure-app
#   AZURE_LOCATION        region for the app (default: the resource group's). The team
#                         subscription has no F1 quota in eastus; westus2 works
#   AZURE_PLAN            App Service plan name to use or create
#
# What it does:
#   1. creates an App Service plan + Linux Node web app in the resource group (first run only);
#   2. copies AZURE_OPENAI_* from server/.env into the app's settings (the key never goes into
#      the code or the zip) and generates an access key for the app (kept in .selector-access-key);
#   3. uploads index.ts, selector.ts and package*.json; Azure runs npm install;
#   4. checks /health, then writes EXPO_PUBLIC_SELECTOR_URL and EXPO_PUBLIC_SELECTOR_KEY into
#      the app's .env.local, ready for the next iPhone build.

set -euo pipefail
cd "$(dirname "$0")"

RG="${AZURE_RESOURCE_GROUP:-DATA890-Team3}"
SKU="${AZURE_SKU:-F1}"
PLAN="${AZURE_PLAN:-sleepscience-plan-$(echo "$SKU" | tr "[:upper:]" "[:lower:]")}"

command -v az >/dev/null || { echo "Azure CLI not found. Install it with: brew install azure-cli"; exit 1; }
az account show >/dev/null 2>&1 || { echo "Not signed in. Run: az login"; exit 1; }
[[ -f .env ]] || { echo "server/.env not found (copy .env.example and fill it in)"; exit 1; }

set -a
# shellcheck disable=SC1091
. ./.env
set +a
for var in AZURE_OPENAI_ENDPOINT AZURE_OPENAI_API_KEY AZURE_OPENAI_DEPLOYMENT; do
  [[ -n "${!var:-}" ]] || { echo "$var is empty in server/.env"; exit 1; }
done

if [[ -n "${AZURE_APP_NAME:-}" ]]; then APP="$AZURE_APP_NAME"
elif [[ -f .azure-app ]]; then APP="$(cat .azure-app)"
else APP="sleepscience-selector-$(openssl rand -hex 3)"; fi
echo "$APP" > .azure-app

[[ -f .selector-access-key ]] || openssl rand -hex 24 > .selector-access-key
ACCESS_KEY="$(cat .selector-access-key)"

# The plan can live in another region than the resource group (quotas differ by region).
LOCATION="${AZURE_LOCATION:-$(az group show -n "$RG" --query location -o tsv)}"
echo "Resource group $RG ($LOCATION), app $APP, plan $PLAN"

if ! az appservice plan show -g "$RG" -n "$PLAN" >/dev/null 2>&1; then
  echo "Creating App Service plan ($SKU)…"
  az appservice plan create -g "$RG" -n "$PLAN" --is-linux --sku "$SKU" -l "$LOCATION" -o none
fi

if ! az webapp show -g "$RG" -n "$APP" >/dev/null 2>&1; then
  RUNTIMES="$(az webapp list-runtimes --os linux -o tsv 2>/dev/null || true)"
  RUNTIME="NODE:22-lts"
  grep -q "NODE:24-lts" <<<"$RUNTIMES" && RUNTIME="NODE:24-lts"
  echo "Creating web app ($RUNTIME)…"
  # --https-only at creation: the UNC subscription's TLS policy rejects sites created without it.
  az webapp create -g "$RG" -p "$PLAN" -n "$APP" --runtime "$RUNTIME" --https-only true -o none
fi

echo "Configuring…"
az webapp update -g "$RG" -n "$APP" --https-only true -o none
az webapp config set -g "$RG" -n "$APP" -o none \
  --startup-file "node --experimental-strip-types index.ts" \
  $([[ "$SKU" != F1 ]] && echo "--always-on true")
az webapp config appsettings set -g "$RG" -n "$APP" -o none --settings \
  AZURE_OPENAI_ENDPOINT="$AZURE_OPENAI_ENDPOINT" \
  AZURE_OPENAI_API_KEY="$AZURE_OPENAI_API_KEY" \
  AZURE_OPENAI_DEPLOYMENT="$AZURE_OPENAI_DEPLOYMENT" \
  SELECTOR_ACCESS_KEY="$ACCESS_KEY" \
  SELECTOR_LOG_DIR=/home/LogFiles/selector \
  SCM_DO_BUILD_DURING_DEPLOYMENT=true

echo "Uploading code…"
ZIP="$(mktemp -d)/selector.zip"
zip -q "$ZIP" index.ts selector.ts ask.ts package.json package-lock.json
az webapp deploy -g "$RG" -n "$APP" --src-path "$ZIP" --type zip -o none

HOST="$(az webapp show -g "$RG" -n "$APP" --query defaultHostName -o tsv)"
URL="https://$HOST"
echo "Waiting for $URL/health …"
for _ in $(seq 1 30); do
  if curl -fsS "$URL/health" >/dev/null 2>&1; then break; fi
  sleep 10
done
curl -fsS "$URL/health" && echo

# Point the app at it (keeps any other lines in .env.local).
ENV_LOCAL="../.env.local"
touch "$ENV_LOCAL"
grep -v -e '^EXPO_PUBLIC_SELECTOR_URL=' -e '^EXPO_PUBLIC_SELECTOR_KEY=' "$ENV_LOCAL" > "$ENV_LOCAL.tmp" || true
{
  echo "EXPO_PUBLIC_SELECTOR_URL=$URL"
  echo "EXPO_PUBLIC_SELECTOR_KEY=$ACCESS_KEY"
} >> "$ENV_LOCAL.tmp"
mv "$ENV_LOCAL.tmp" "$ENV_LOCAL"

echo
echo "Deployed: $URL"
echo ".env.local now points the app at it. Rebuild the iPhone app to pick it up."
echo "Logs: az webapp log tail -g $RG -n $APP"
