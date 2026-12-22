#!/usr/bin/env bash
# Creates everything Krikbuzz Live needs on Azure. Run it in Azure Cloud Shell (Bash):
#   git clone --depth 1 https://github.com/vipin839/krikbuzz-live && bash krikbuzz-live/infra/azure/setup.sh
#
# It shows what it will create and asks before creating anything. Secrets are typed or generated here and go
# straight into Azure; none are printed or stored in the repository. Safe to run again: it keeps the same
# link, the login secret, the AI key and the running version.
#
# Optional: REGION=centralindia APP_NAME=my-name bash krikbuzz-live/infra/azure/setup.sh
set -euo pipefail

RG=krikbuzz-rg
IMAGE_REPO=ghcr.io/vipin839/krikbuzz-live
# Repositories created after 15 July 2026 use GitHub's immutable subject format (owner@id/repo@id).
GITHUB_SUBJECT='repo:vipin839@78196314/krikbuzz-live@1505222277:environment:azure'
# Closest to India first.
PREFERRED=(centralindia southindia southeastasia eastasia uaenorth koreacentral japaneast australiaeast
  francecentral germanywestcentral swedencentral northeurope westeurope uksouth switzerlandnorth italynorth
  polandcentral norwayeast spaincentral eastus eastus2 centralus northcentralus southcentralus westus2 westus3
  canadacentral mexicocentral brazilsouth)
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)

die() { printf '\nSTOPPED: %s\n' "$*" >&2; exit 1; }
step() { printf '\n==> %s\n' "$*"; }

command -v az >/dev/null || die "The Azure CLI is missing. Run this inside Azure Cloud Shell."
az account show >/dev/null 2>&1 || die "Not signed in to Azure. Open Cloud Shell from portal.azure.com."
echo "Subscription: $(az account show --query name -o tsv)"

step "Turning on the Azure services this project uses (up to 3 minutes the first time)"
for ns in Microsoft.Web Microsoft.DBforPostgreSQL Microsoft.ManagedIdentity; do
  az provider register --namespace "$ns" --wait -o none
done

step "Finding a region your subscription allows"
allowed=$(az policy assignment list --disable-scope-strict-match \
  --query "[].parameters.listOfAllowedLocations.value[]" -o tsv 2>/dev/null | tr '[:upper:]' '[:lower:]' | tr -d ' \r' || true)
if [ -n "$allowed" ]; then echo "Allowed by policy: $(echo "$allowed" | sort -u | paste -sd' ' -)"; fi

db_available() {
  az postgres flexible-server list-skus --location "$1" -o json 2>/dev/null | grep -qi '"standard_b1ms"'
}

app=$(az webapp list -g "$RG" --query "[0].name" -o tsv 2>/dev/null || true)
region=${REGION:-}
if [ -n "$app" ] && [ -z "$region" ]; then
  region=$(az webapp show -g "$RG" -n "$app" --query location -o tsv | tr '[:upper:]' '[:lower:]' | tr -d ' ')
fi
if [ -z "$region" ]; then
  for candidate in "${PREFERRED[@]}"; do
    if [ -n "$allowed" ] && ! grep -qx "$candidate" <<<"$allowed"; then continue; fi
    if db_available "$candidate"; then region=$candidate; break; fi
    echo "  $candidate: the database size is not offered there"
  done
fi
[ -n "$region" ] || die "No allowed region offers the small PostgreSQL server. Send the lines above to Claude."
echo "Region: $region"

jwt='' ai_key='' image=''
if [ -n "$app" ]; then
  step "Existing app found ($app): keeping its link, login secret, AI key and version"
  setting() { az webapp config appsettings list -g "$RG" -n "$app" --query "[?name=='$1'].value | [0]" -o tsv; }
  jwt=$(setting JWT_SECRET)
  ai_key=$(setting AI_API_KEY)
  image=$(az webapp config show -g "$RG" -n "$app" --query linuxFxVersion -o tsv)
  image=${image#DOCKER|}
else
  app=${APP_NAME:-krikbuzz-live}
  sub=$(az account show --query id -o tsv)
  free=$(az rest --method post \
    --url "https://management.azure.com/subscriptions/$sub/providers/Microsoft.Web/checkNameAvailability?api-version=2023-12-01" \
    --body "{\"name\":\"$app\",\"type\":\"Microsoft.Web/sites\"}" --query nameAvailable -o tsv)
  if [ "$free" != true ]; then app="$app-$(openssl rand -hex 2)"; fi
fi
jwt=${jwt:-$(openssl rand -hex 32)}
image=${image:-$IMAGE_REPO:latest}

cat <<EOF

This will create (or update), in resource group "$RG", region "$region":
  - App server, B1, always on      https://$app.azurewebsites.net
  - PostgreSQL database, B1ms, 32 GB
  - A deploy-only identity for GitHub Actions
Cost is taken from your Azure credit: about Rs 3,100 for 28 days, or less if the free database allowance applies.
EOF
read -r -p 'Type yes to continue: ' answer
[ "$answer" = yes ] || die "Nothing was created."

if [ -z "$ai_key" ]; then
  read -r -s -p 'Paste your Gemini API key (hidden; press Enter to skip AI for now): ' ai_key
  echo
fi

# The two published test logins (README). They are public on purpose, so judges can sign in.
admin_password=${ADMIN_PASSWORD:-KrikbuzzAdmin#2026}
fan_password=${DEMO_FAN_PASSWORD:-KrikbuzzFan#2026}

# Parameters go through a private file, so secrets never appear in the process list or shell history.
params=$(mktemp)
trap 'rm -f "$params"' EXIT
chmod 600 "$params"
LOCATION=$region APP=$app IMAGE=$image JWT=$jwt AI_KEY=$ai_key ADMIN_PW=$admin_password FAN_PW=$fan_password \
  SUBJECT=$GITHUB_SUBJECT DB_PW="Kb1$(openssl rand -hex 20)" python3 - >"$params" <<'EOF'
import json, os
e = os.environ
values = {
    'location': e['LOCATION'], 'appName': e['APP'], 'image': e['IMAGE'], 'githubSubject': e['SUBJECT'],
    'dbPassword': e['DB_PW'], 'jwtSecret': e['JWT'], 'aiApiKey': e['AI_KEY'].strip(),
    'adminPassword': e['ADMIN_PW'], 'demoFanPassword': e['FAN_PW'],
}
print(json.dumps({
    '$schema': 'https://schema.management.azure.com/schemas/2019-04-01/deploymentParameters.json#',
    'contentVersion': '1.0.0.0',
    'parameters': {k: {'value': v} for k, v in values.items()},
}))
EOF

step "Checking the plan with Azure before creating anything"
az group show -n "$RG" >/dev/null 2>&1 || az group create -n "$RG" -l "$region" -o none
az deployment group validate -g "$RG" -f "$HERE/main.bicep" -p "@$params" -o none ||
  die "Azure refused the plan (message above); no server was created. Try another region with REGION=<name>."

step "Creating the servers (about 5 to 10 minutes; keep this window open)"
az deployment group create -g "$RG" -n krikbuzz -f "$HERE/main.bicep" -p "@$params" -o none ||
  die "Azure could not finish (message above). Send that message to Claude."

out() { az deployment group show -g "$RG" -n krikbuzz --query "properties.outputs.$1.value" -o tsv; }
cat <<EOF

DONE. Your link: $(out url)

Last step: add these 3 values at
  https://github.com/vipin839/krikbuzz-live/settings/secrets/actions/new

  AZURE_CLIENT_ID        $(out clientId)
  AZURE_TENANT_ID        $(out tenantId)
  AZURE_SUBSCRIPTION_ID  $(out subscriptionId)

Then open https://github.com/vipin839/krikbuzz-live/actions/workflows/deploy-azure.yml and press "Run workflow".
EOF
