# Deployment: Azure

One link serves everything: web app, API, `/ws` and the simulator. Vercel is not needed.

```
Browser ──HTTPS + WSS──▶ App Service B1 (container, always on) ──▶ PostgreSQL (burstable)
                                   ▲                  └──────────▶ Gemini API
GitHub: push to main ─▶ build container ─▶ release (short-lived sign-in, no stored password)
```

| File | What it does |
|---|---|
| [`infra/azure/db.bicep`](../infra/azure/db.bicep) | Describes the database |
| [`infra/azure/main.bicep`](../infra/azure/main.bicep) | Describes the app server and the release identity |
| [`infra/azure/setup.sh`](../infra/azure/setup.sh) | Creates them once, from your own Azure login |
| [`infra/azure/budget.sh`](../infra/azure/budget.sh) | Sets a monthly budget with e-mail alerts |
| [`deploy-azure.yml`](../.github/workflows/deploy-azure.yml) | Releases every code change on `main`, then checks the match is moving |

## Set up (about 20 minutes, once)
1. Merge the pull request into `main`. GitHub then builds the container (Actions tab, "Deploy to Azure").
   If that run says the package is private, open the link it prints, choose **Change visibility → Public**, and
   run it again.
2. Open [portal.azure.com](https://portal.azure.com), click the **Cloud Shell** icon (`>_`) at the top and choose
   **Bash**. If it asks about storage, choose **No storage account required**.
3. Paste this and press Enter:
   ```bash
   git clone --depth 1 https://github.com/vipin839/krikbuzz-live && bash krikbuzz-live/infra/azure/setup.sh
   ```
   It shows what it will create and waits for `yes`, then asks for the Gemini API key (typing stays hidden). It
   creates the database first, trying the regions your subscription allows until one accepts, then the app server
   in the same region.
4. It ends with three values. Save each one under
   [Actions secrets](https://github.com/vipin839/krikbuzz-live/settings/secrets/actions/new) with the exact name
   shown. They are identifiers, not passwords: only this repository's `azure` environment can use them.
5. Actions → **Deploy to Azure** → **Run workflow**. Green means the live match was seen moving.
6. Restrict who can release: Settings → Environments → `azure` → Deployment branches → **Selected branches** →
   `main`.

## After it is live
- Load test: Actions → **Live check** → **Run workflow** (50 clients, from GitHub's servers)
- Budget alert: paste this in Cloud Shell. It e-mails you at 50% and 90% of ₹4,000 a month; it never stops anything.
  ```bash
  curl -fsSL https://raw.githubusercontent.com/vipin839/krikbuzz-live/main/infra/azure/budget.sh | bash
  ```

## Everyday tasks
| Task | How |
|---|---|
| Release | Merge into `main` |
| Roll back | Run the command printed by the last release ("To roll back") in Cloud Shell |
| Read logs | Portal → the web app → **Log stream** |
| Change a setting or key | Portal → the web app → **Environment variables** |
| Remove everything | `az group delete -n krikbuzz-rg` (deletes the database too) |

Running `setup.sh` again resets the settings to the values in `main.bicep`. It keeps the link, data, database
password, login secret, AI key and running version.

## Trade-offs
- **Region.** Central India refused the small database (`SkuNotAvailable`, 22 Dec 2026). Microsoft's
  [region table](https://learn.microsoft.com/en-us/azure/postgresql/flexible-server/overview) lists none there, so the
  script uses the nearest allowed region that has them. Fans in India see slightly more delay.
- **One server.** A release or restart interrupts live scores briefly; clients reconnect and replay missed balls.
- **Database reachable from inside Azure only**, protected by a generated password. A private network would be
  stricter, but adds cost and setup for a demo.
- **Credit.** When Azure for Students credit runs out, Azure stops the servers. It does not charge a card.
