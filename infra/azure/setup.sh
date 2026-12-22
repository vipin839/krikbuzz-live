#!/usr/bin/env bash
# Creates everything Krikbuzz Live needs on Azure. Run it in Azure Cloud Shell (Bash); see docs/DEPLOYMENT_AZURE.md.
#
# It shows what it will create and asks before creating anything. Secrets are typed or generated here and go
# straight into Azure; none are printed or stored in the repository. Safe to run again: it keeps the same
# link, data, passwords, AI key and running version.
#
# Optional: REGIONS="uaenorth eastasia" APP_NAME=my-name bash setup.sh
set -euo pipefail

RG=krikbuzz-rg
IMAGE_REPO=ghcr.io/vipin839/krikbuzz-live
# Repositories created after 15 July 2026 use GitHub's immutable subject format (owner@id/repo@id).
GITHUB_SUBJECT='repo:vipin839@78196314/krikbuzz-live@1505222277:environment:azure'
# Closest to India first, only regions where Microsoft's availability table lists small ("burstable") databases.
# Central India is left out: it refused the database on 22 Dec 2026 (SkuNotAvailable).
PREFERRED=(uaenorth southeastasia eastasia koreacentral japaneast australiaeast swedencentral northeurope uksouth
  switzerlandnorth italynorth polandcentral norwayeast westus2 westus3 canadacentral)
SKUS=(Standard_B1ms Standard_B2ats_v2)
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)

die() { printf '\nSTOPPED: %s\n' "$*" >&2; exit 1; }
step() { printf '\n==> %s\n' "$*"; }
lower() { tr '[:upper:]' '[:lower:]' | tr -d ' \r'; }

command -v az >/dev/null || die "The Azure CLI is missing. Run this inside Azure Cloud Shell."
az account show >/dev/null 2>&1 || die "Not signed in to Azure. Open Cloud Shell from portal.azure.com."
echo "Subscription: $(az account show --query name -o tsv)"

step "Turning on the Azure services this project uses (up to 3 minutes the first time)"
for ns in Microsoft.Web Microsoft.DBforPostgreSQL Microsoft.ManagedIdentity; do
  az provider register --namespace "$ns" --wait -o none
done

step "Looking at what you already have"
app=$(az webapp list -g "$RG" --query "[0].name" -o tsv 2>/dev/null || true)
db_name='' db_region='' db_password='' jwt='' ai_key='' image='' new_app=false
IFS=$'\t' read -r db_name db_region < <(az postgres flexible-server list -g "$RG" \
  --query "[?state=='Ready' && starts_with(name, 'krikbuzz-db-')] | [0].[name, location]" -o tsv 2>/dev/null) || true
db_region=$(lower <<<"$db_region")
if [ -n "$app" ]; then
  echo "App found ($app): keeping its link, passwords, AI key and version"
  setting() { az webapp config appsettings list -g "$RG" -n "$app" --query "[?name=='$1'].value | [0]" -o tsv; }
  jwt=$(setting JWT_SECRET)
  ai_key=$(setting AI_API_KEY)
  url=$(setting DATABASE_URL) # postgres://krikbuzz:<password>@<host>:5432/krikbuzz
  db_password=${url#*://*:}
  db_password=${db_password%%@*}
  db_host=${url#*@}
  [ "${db_host%%.*}" = "$db_name" ] || die "The app's database is not running. Start it in the portal, then run this again."
  image=$(az webapp config show -g "$RG" -n "$app" --query linuxFxVersion -o tsv)
  image=${image#DOCKER|}
else
  new_app=true
  echo "No app yet"
  app=${APP_NAME:-krikbuzz-live}
  sub=$(az account show --query id -o tsv)
  free=$(az rest --method post \
    --url "https://management.azure.com/subscriptions/$sub/providers/Microsoft.Web/checkNameAvailability?api-version=2023-12-01" \
    --body "{\"name\":\"$app\",\"type\":\"Microsoft.Web/sites\"}" --query nameAvailable -o tsv)
  if [ "$free" != true ]; then app="$app-$(openssl rand -hex 2)"; fi
fi
jwt=${jwt:-$(openssl rand -hex 32)}
db_password=${db_password:-Kb1$(openssl rand -hex 20)}
image=${image:-$IMAGE_REPO:latest}

regions=()
if [ -n "$db_name" ]; then
  echo "Database found in $db_region"
elif [ -n "${REGIONS:-}" ]; then
  read -r -a regions <<<"$REGIONS"
else
  allowed=$(az policy assignment list --disable-scope-strict-match \
    --query "[].parameters.listOfAllowedLocations.value[]" -o tsv 2>/dev/null | lower || true)
  for candidate in "${PREFERRED[@]}"; do
    if [ -n "$allowed" ] && ! grep -qx "$candidate" <<<"$allowed"; then continue; fi
    regions+=("$candidate")
    if [ "${#regions[@]}" -ge 4 ]; then break; fi
  done
  [ "${#regions[@]}" -gt 0 ] || die "Your allowed regions ($(sort -u <<<"$allowed" | paste -sd' ' -)) have no small databases. Tell Claude."
  echo "Will try, in order: ${regions[*]}"
fi

cat <<EOF

This will create (or update), in resource group "$RG":
  - PostgreSQL database, smallest size, 32 GB (first, because some regions refuse it)
  - App server, B1, always on      https://$app.azurewebsites.net
  - A deploy-only identity for GitHub Actions
Cost is taken from your Azure credit: about Rs 3,100 to 3,500 for 28 days, or less if the free database allowance applies.
EOF
read -r -p 'Type yes to continue: ' answer
[ "$answer" = yes ] || die "Nothing was created."

if [ -z "$ai_key" ]; then
  read -r -s -p 'Paste your Gemini API key (hidden; press Enter to skip AI for now): ' ai_key
  echo
fi

# Parameters go through a private file, so secrets never appear in the process list or shell history.
params=$(mktemp)
errors=$(mktemp)
trap 'rm -f "$params" "$errors"' EXIT
chmod 600 "$params"
# Every P_<name> environment variable becomes the template parameter <name>.
write_params() {
  # shellcheck disable=SC2016 # Python code, nothing for the shell to expand
  python3 -c '
import json, os
print(json.dumps({
    "$schema": "https://schema.management.azure.com/schemas/2019-04-01/deploymentParameters.json#",
    "contentVersion": "1.0.0.0",
    "parameters": {k[2:]: {"value": v.strip()} for k, v in os.environ.items() if k.startswith("P_")},
}))' >"$params"
}
out() { az deployment group show -g "$RG" -n "$1" --query "properties.outputs.$2.value" -o tsv; }

if [ "$(az group exists -n "$RG")" != true ]; then az group create -n "$RG" -l "${regions[0]}" -o none; fi
# A plan costs money even when empty. Azure refuses to delete one that still hosts an app.
for plan in $(az appservice plan list -g "$RG" \
  --query "[?starts_with(name, 'krikbuzz-plan') && numberOfSites==\`0\`].name" -o tsv 2>/dev/null); do
  echo "Removing the unused app plan $plan (left from an earlier attempt)"
  az appservice plan delete -g "$RG" -n "$plan" --yes -o none || true
done

create_db() { # name region size
  P_name=$1 P_location=$2 P_sku=$3 P_password=$db_password write_params
  az deployment group create -g "$RG" -n krikbuzz-db -f "$HERE/db.bicep" -p "@$params" -o none 2>"$errors"
}
reason() { grep -oE '"message": ?"[^"]+"' "$errors" | tail -1 | cut -c1-200 || tail -c 200 "$errors"; }
if [ -n "$db_name" ]; then
  if [ "$new_app" = true ]; then
    # From an unfinished run whose password was never saved anywhere: set the new one, keep the server.
    sku=$(az postgres flexible-server show -g "$RG" -n "$db_name" --query sku.name -o tsv)
    create_db "$db_name" "$db_region" "$sku" || { cat "$errors" >&2; die "Could not update the database. Tell Claude."; }
  fi
else
  for candidate in "${regions[@]}"; do
    for sku in "${SKUS[@]}"; do
      step "Creating the database in $candidate, size $sku (up to 10 minutes; keep this window open)"
      db_name="krikbuzz-db-$(openssl rand -hex 4)"
      if create_db "$db_name" "$candidate" "$sku"; then db_region=$candidate; break 2; fi
      echo "  refused: $(reason)"
      # Seconds old and empty: make sure a half-created server cannot keep costing money.
      timeout 120 az postgres flexible-server delete -g "$RG" -n "$db_name" --yes -o none 2>/dev/null || true
    done
  done
  [ -n "$db_region" ] || { cat "$errors" >&2; die "Every region refused the database. Send this screen to Claude."; }
fi
db_host=$(az postgres flexible-server show -g "$RG" -n "$db_name" --query fullyQualifiedDomainName -o tsv)
echo "Database ready in $db_region"

step "Creating the app server in $db_region (about 3 minutes)"
# The two published test logins (README) are public on purpose, so judges can sign in.
P_location=$db_region P_appName=$app P_image=$image P_githubSubject=$GITHUB_SUBJECT P_dbHost=$db_host \
  P_dbPassword=$db_password P_jwtSecret=$jwt P_aiApiKey=$ai_key \
  P_adminPassword=${ADMIN_PASSWORD:-KrikbuzzAdmin#2026} P_demoFanPassword=${DEMO_FAN_PASSWORD:-KrikbuzzFan#2026} write_params
az deployment group create -g "$RG" -n krikbuzz -f "$HERE/main.bicep" -p "@$params" -o none ||
  die "Azure could not finish (message above). The database is kept; send that message to Claude."

cat <<EOF

DONE. Your link: $(out krikbuzz url)

Last step: add these 3 values at
  https://github.com/vipin839/krikbuzz-live/settings/secrets/actions/new

  AZURE_CLIENT_ID        $(out krikbuzz clientId)
  AZURE_TENANT_ID        $(out krikbuzz tenantId)
  AZURE_SUBSCRIPTION_ID  $(out krikbuzz subscriptionId)

Then open https://github.com/vipin839/krikbuzz-live/actions/workflows/deploy-azure.yml and press "Run workflow".
EOF
