# Releasing SafeBite

SafeBite ships to the Chrome Web Store via the
[`Release` workflow](../.github/workflows/release.yml). Releases are deployed by
promoting `dev` → `prod`: **pushing to `prod`** packages `extension/`, publishes
the version in `extension/manifest.json`, and cuts a matching GitHub Release.

## Branches

- **`dev`** — default branch; day-to-day work.
- **`prod`** — production; pushing here deploys to the Chrome Web Store.

Both are protected (strict): changes require a **pull request** with the
**"Lint & deterministic tests"** CI check passing; force-pushes and deletions
are blocked; and the rules are **enforced for admins** too (no direct pushes,
even for the owner). No review approval is required, so you can self-merge.

> Need to bypass in a pinch? Loosen the rule in **Settings → Branches** (e.g.
> temporarily uncheck "Include administrators"). Re-enable it afterward.

## Cutting a release

The version in `extension/manifest.json` is what gets published, and it must be
**strictly higher** than the last published version.

1. On `dev`, bump the version in **both** `extension/manifest.json` and
   `package.json` (keep them in sync — the store reads the manifest) and update
   [`CHANGELOG.md`](../CHANGELOG.md).
2. Commit and push to `dev`; let CI pass.
3. Promote to `prod` — open a PR `dev` → `prod` and merge it (or fast-forward
   `prod` to `dev`). That push to `prod` triggers the **Release** workflow, which
   zips the extension, publishes it to the Chrome Web Store, and creates a GitHub
   Release tagged `v<version>`.

**Dry run:** trigger the workflow manually (Actions → Release → _Run workflow_)
with **publish = false** to upload a draft to the dashboard without submitting
it for review.

## One-time setup

### Repository secrets

Add these under **Settings → Secrets and variables → Actions**:

| Secret | What |
| --- | --- |
| `CHROME_EXTENSION_ID` | The item ID from the Web Store dashboard URL |
| `CHROME_CLIENT_ID` | OAuth 2.0 client ID (Desktop app) |
| `CHROME_CLIENT_SECRET` | OAuth 2.0 client secret |
| `CHROME_REFRESH_TOKEN` | Long-lived refresh token |

### Getting the credentials

1. **Create the item once, by hand.** In the
   [Developer Dashboard](https://chrome.google.com/webstore/devconsole) (one-time
   $5 registration), *Add new item*, upload an initial zip (`npm run package`
   produces `dist/safebite.zip`), and save. **The API can only _update_ an
   existing item — it can't create the first version.** Copy the item ID →
   `CHROME_EXTENSION_ID`.
2. In [Google Cloud Console](https://console.cloud.google.com): create a project,
   then **APIs & Services → Library → enable "Chrome Web Store API"**.
3. **OAuth consent screen.** ⚠️ If you use a personal `@gmail.com` account, the
   consent screen is _External_ — you **must move it to "In production"** (not
   "Testing"), or the refresh token is **revoked after 7 days** and every release
   breaks until you regenerate it. (Workspace accounts can use _Internal_.)
4. **Credentials → Create credentials → OAuth client ID → Application type:
   Desktop app.** Save the client ID/secret → `CHROME_CLIENT_ID` /
   `CHROME_CLIENT_SECRET`.
5. Generate the refresh token locally:
   ```bash
   npx chrome-webstore-upload-keys
   ```
   Paste the client ID/secret when prompted; approve in the browser; copy the
   printed refresh token → `CHROME_REFRESH_TOKEN`.

## Pre-launch checklist

Before the first public submission:

- **Verify the name "SafeBite" is available** on the Chrome Web Store.
- **Terms of use.** Confirm Santa Clara County's data terms of use
  (home.sccgov.org/terms-of-use). Keep the San Mateo County portal lookup
  **tap-only / low-volume** — it replicates a portal request and its terms are a
  gray area; revisit before any scaled or paid use.
- **Store listing assets** — the 128px store icon, screenshots, promo tiles,
  category, and the **privacy-policy URL** (point it at this repo's
  [`PRIVACY.md`](../PRIVACY.md)) are managed in the dashboard, not this repo.
- **Data-usage disclosure** — SafeBite collects no user data, but it does send the
  restaurant's name/city to the San Mateo County portal (on tap) to look up the
  facility; disclose the county lookups accurately in the listing.

## Notes & gotchas

- **Publishing ≠ live.** A successful run means "submitted"; Google review takes
  minutes to a few days.
- **Refresh-token 7-day death** is the #1 failure — see step 3 above.
- The zip must contain `manifest.json` at its **root**; the workflow guarantees
  this by zipping from inside `extension/`. Never zip the repo root.
