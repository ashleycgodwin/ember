# Deploying Ember to Vercel

## Environment variables

Ember needs two environment variables in Vercel. Source: Vercel docs, "Managing environment variables".

| Name | Purpose |
|---|---|
| `ANTHROPIC_API_KEY` | Key used by the AI follow-up route. Server-only. |
| `DEMO_MODE` | Demo flag. Use `true` or `false`, whichever the code checks for. |

### Steps in the Vercel dashboard

1. Open your dashboard and select the Ember project.
2. Click **Settings**, then **Environment Variables** in the sidebar.
3. Add the API key:
   - **Name:** `ANTHROPIC_API_KEY`
   - **Value:** paste your key. Vercel encrypts it at rest.
   - **Environments:** tick Production, Preview, and Development, or only the ones you want.
   - Turn on **Sensitive** if the form offers it. The value can't be read back from the dashboard or API afterward.
   - Click **Save**.
4. Add the demo flag the same way:
   - **Name:** `DEMO_MODE`
   - **Value:** `true` or `false`.
   - Choose the environments, then click **Save**.
5. **Redeploy.** Changes only apply to new deployments, so the running one keeps its old values. Go to **Deployments**, open the menu on the latest deployment, and choose **Redeploy**.

### Notes

- Don't add a `NEXT_PUBLIC_` prefix to `ANTHROPIC_API_KEY`. That prefix bakes the value into the browser bundle and would expose the key. Without it, the key stays server-only.
- If any browser-side code reads `DEMO_MODE`, the variable must be named `NEXT_PUBLIC_DEMO_MODE`. If only server code reads it, keep the name as is.
- A common setup is `DEMO_MODE=true` in Preview and Development, and `false` or unset in Production.
- For local development, put both values in `.env.local`, which is gitignored. Never commit keys. You can also run `vercel env pull` to download the Vercel values into `.env.local`.
- To add variables from the terminal, run `vercel env add ANTHROPIC_API_KEY` and `vercel env add DEMO_MODE`. Each command prompts for the value and environments.
