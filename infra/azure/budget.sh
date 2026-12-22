#!/usr/bin/env bash
# Creates (or updates) a monthly budget for the whole subscription that sends alert e-mails.
# It only warns: Azure does not stop anything when a budget is reached.
#
#   bash infra/azure/budget.sh [amount] [email]
#
# Default amount: 4000 per month, in the subscription's currency (a normal full month costs about 3300 INR).
# Default e-mail: the account signed in to the Azure CLI.
set -euo pipefail

amount=${1:-4000}
email=${2:-$(az account show --query user.name -o tsv)}
email=${email#live.com#}
[[ $amount =~ ^[0-9]+$ ]] || { echo "Amount must be a whole number, got: $amount" >&2; exit 1; }
[[ $email =~ ^[^@[:space:]\"\\]+@[^@[:space:]\"\\]+$ ]] || { echo "Not an e-mail address: '$email'. Usage: budget.sh [amount] [email]" >&2; exit 1; }

url="https://management.azure.com/subscriptions/$(az account show --query id -o tsv)/providers/Microsoft.Consumption/budgets/krikbuzz-monthly?api-version=2023-11-01"
body=$(mktemp)
trap 'rm -f "$body"' EXIT

put() {
  local alert='"enabled": true, "operator": "GreaterThanOrEqualTo", "contactEmails": ["'$email'"]'
  cat > "$body" <<JSON
{ "properties": {
  "category": "Cost", "amount": $1, "timeGrain": "Monthly",
  "timePeriod": { "startDate": "$(date -u +%Y-%m)-01T00:00:00Z", "endDate": "2027-04-30T00:00:00Z" },
  "notifications": {
    "actual50":    { $alert, "threshold": 50,  "thresholdType": "Actual" },
    "actual90":    { $alert, "threshold": 90,  "thresholdType": "Actual" },
    "forecast100": { $alert, "threshold": 100, "thresholdType": "Forecasted" }
  } } }
JSON
  az rest --method put --url "$url" --body "@$body" --output none
}

# A budget cannot be moved to another month, so an existing one is replaced.
if az rest --method get --url "$url" --output none 2>/dev/null; then az rest --method delete --url "$url" --output none; fi
put "$amount"
unit=$(az rest --method get --url "$url" --query properties.currentSpend.unit -o tsv)

echo
echo "DONE. Budget: $amount ${unit:-(currency not reported yet)} per month. Alerts go to $email"
echo "  - at 50% and 90% spent, and when Azure forecasts more than 100%"
if [[ $unit == USD && $amount -gt 200 ]]; then
  echo "NOTE: this subscription is billed in USD, so $amount is far too high. Run again with: budget.sh 45"
fi
