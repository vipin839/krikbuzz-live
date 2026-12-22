// PostgreSQL for Krikbuzz Live. Separate from main.bicep because small database sizes are refused in some regions:
// setup.sh tries regions until one accepts, before it creates anything else.
targetScope = 'resourceGroup'

param location string
param name string
@description('Standard_B1ms is the size covered by the 12-month free allowance.')
param sku string
@secure()
param password string

resource server 'Microsoft.DBforPostgreSQL/flexibleServers@2024-08-01' = {
  name: name
  location: location
  sku: { name: sku, tier: 'Burstable' }
  properties: {
    version: '16'
    administratorLogin: 'krikbuzz'
    administratorLoginPassword: password
    storage: { storageSizeGB: 32, autoGrow: 'Disabled' }
    backup: { backupRetentionDays: 7, geoRedundantBackup: 'Disabled' }
    highAvailability: { mode: 'Disabled' }
  }

  resource database 'databases' = {
    name: 'krikbuzz'
  }

  // 0.0.0.0 is Azure's marker for "connections from inside Azure"; nothing else can reach the server.
  resource fromAzure 'firewallRules' = {
    name: 'AllowAzureServices'
    properties: { startIpAddress: '0.0.0.0', endIpAddress: '0.0.0.0' }
    dependsOn: [database]
  }
}

output host string = server.properties.fullyQualifiedDomainName
