// Krikbuzz Live on Azure: one always-on container (web app + API + WebSocket + simulator) and PostgreSQL.
// Deployed by setup.sh. Sizes are the smallest that never sleep, chosen to fit Azure for Students credit.
targetScope = 'resourceGroup'

@description('Region for every resource. Student subscriptions only allow some regions.')
param location string = resourceGroup().location

@description('Globally unique app name; the live link is https://<appName>.azurewebsites.net')
param appName string

@description('Container image, for example ghcr.io/owner/repo:tag')
param image string

@secure()
param dbPassword string
@secure()
param jwtSecret string
@secure()
param aiApiKey string
@secure()
param adminPassword string
@secure()
param demoFanPassword string

@description('Exact subject of the GitHub Actions token that may deploy (repository + environment).')
param githubSubject string

var dbAdmin = 'krikbuzz'
var dbName = 'krikbuzz'
// Tied to the region so that a retry elsewhere never collides with a half-created server.
var suffix = uniqueString(resourceGroup().id, location)
// Built-in role: manage web apps, but not databases, networking or access.
var websiteContributor = 'de139f84-1756-47ae-9be6-808fbbe84772'

resource db 'Microsoft.DBforPostgreSQL/flexibleServers@2024-08-01' = {
  name: 'krikbuzz-db-${suffix}'
  location: location
  // B1ms + 32 GB is also the size covered by the 12-month free allowance.
  sku: { name: 'Standard_B1ms', tier: 'Burstable' }
  properties: {
    version: '16'
    administratorLogin: dbAdmin
    administratorLoginPassword: dbPassword
    storage: { storageSizeGB: 32, autoGrow: 'Disabled' }
    backup: { backupRetentionDays: 7, geoRedundantBackup: 'Disabled' }
    highAvailability: { mode: 'Disabled' }
  }

  resource database 'databases' = {
    name: dbName
  }

  // 0.0.0.0 is Azure's marker for "connections from inside Azure"; nothing else can reach the server.
  resource fromAzure 'firewallRules' = {
    name: 'AllowAzureServices'
    properties: { startIpAddress: '0.0.0.0', endIpAddress: '0.0.0.0' }
    dependsOn: [database]
  }
}

resource plan 'Microsoft.Web/serverfarms@2023-12-01' = {
  name: 'krikbuzz-plan'
  location: location
  kind: 'linux'
  sku: { name: 'B1', tier: 'Basic', capacity: 1 }
  properties: { reserved: true }
}

resource app 'Microsoft.Web/sites@2023-12-01' = {
  name: appName
  location: location
  kind: 'app,linux,container'
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    clientAffinityEnabled: false
    siteConfig: {
      linuxFxVersion: 'DOCKER|${image}'
      alwaysOn: true
      webSocketsEnabled: true
      http20Enabled: true
      minTlsVersion: '1.2'
      ftpsState: 'Disabled'
      healthCheckPath: '/api/health'
      appSettings: [
        { name: 'WEBSITES_PORT', value: '8080' }
        { name: 'WEBSITES_ENABLE_APP_SERVICE_STORAGE', value: 'false' }
        { name: 'WEBSITES_CONTAINER_START_TIME_LIMIT', value: '300' }
        { name: 'NODE_ENV', value: 'production' }
        { name: 'PORT', value: '8080' }
        { name: 'LOG_LEVEL', value: 'info' }
        { name: 'TRUST_PROXY_HOPS', value: '1' }
        { name: 'DATABASE_URL', value: 'postgres://${dbAdmin}:${dbPassword}@${db.properties.fullyQualifiedDomainName}:5432/${dbName}' }
        { name: 'DATABASE_SSL', value: 'true' }
        { name: 'BALL_RETENTION_HOURS', value: '24' }
        { name: 'JWT_SECRET', value: jwtSecret }
        { name: 'ADMIN_EMAIL', value: 'admin@krikbuzz.live' }
        { name: 'ADMIN_PASSWORD', value: adminPassword }
        { name: 'DEMO_FAN_EMAIL', value: 'fan@krikbuzz.live' }
        { name: 'DEMO_FAN_PASSWORD', value: demoFanPassword }
        // Without a key the app still runs and shows its labelled non-AI fallbacks.
        { name: 'AI_PROVIDER', value: empty(aiApiKey) ? 'none' : 'openai_compatible' }
        { name: 'AI_BASE_URL', value: 'https://generativelanguage.googleapis.com/v1beta/openai' }
        { name: 'AI_MODEL', value: 'gemini-3.5-flash-lite' }
        { name: 'AI_API_KEY', value: aiApiKey }
        { name: 'AI_MAX_RPM', value: '12' }
      ]
    }
  }
  dependsOn: [db::database, db::fromAzure]

  resource logs 'config' = {
    name: 'logs'
    properties: {
      httpLogs: { fileSystem: { enabled: true, retentionInDays: 3, retentionInMb: 35 } }
    }
  }
}

// GitHub Actions signs in as this identity with a short-lived token, so no password is stored in GitHub.
resource deployer 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: 'krikbuzz-deployer'
  location: location

  resource github 'federatedIdentityCredentials' = {
    name: 'github-actions'
    properties: {
      issuer: 'https://token.actions.githubusercontent.com'
      subject: githubSubject
      audiences: ['api://AzureADTokenExchange']
    }
  }
}

resource deployerRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(resourceGroup().id, deployer.id, websiteContributor)
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', websiteContributor)
    principalId: deployer.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

output url string = 'https://${app.properties.defaultHostName}'
output clientId string = deployer.properties.clientId
output tenantId string = deployer.properties.tenantId
output subscriptionId string = subscription().subscriptionId
