# Quick Block for X

One-click block for X (Twitter). Blocks the author of any post straight through X's own web API — no menu, no confirmation sheet, no extension popup.

## Why this exists

X migrated to a new web client (`x-web`, React + Base UI + Tailwind) and removed every `data-testid` attribute the previous generation of blockers relied on, so those extensions stopped working. This one targets the new DOM (`data-slot="xds-*"`, `data-engagement-action`) and blocks through the same endpoint the app itself uses.

## How it works

- **Page bridge** (`world: MAIN`, `document_start`) hooks `fetch` and `XMLHttpRequest` to learn the session's `authorization` and `x-csrf-token`, and indexes `screen_name → rest_id` from the timeline payloads.
- **Session detection** uses `x-twitter-auth-type` (session vs. guest) plus the `ct0` cookie, so no buttons appear when you are logged out.
- **One click** calls `POST https://api.x.com/1.1/blocks/create.json` with the resolved user id. The request needs no `x-client-transaction-id` (verified).
- The author's posts are hidden immediately and an **Undo** toast calls `blocks/destroy.json` if you change your mind.
- If an id cannot be resolved, a hidden UI-automation fallback clicks the native menu + confirmation, never showing it to you.
- **Bulk** adds a **Block N authors in this thread** entry to the post's native menu, right below *Block*, and blocks every author visible in the conversation respecting a local rate limiter.
- **Export** reads X's blocked list (`blocks/list.json`, cursor pagination) into CSV. **Import** accepts CSVs with ids (fast) or handles (resolved by visiting each profile).

Verified against the live site: the internal block endpoint returns 200 with only `authorization` + `x-csrf-token` + cookies, and the observed limits are **400 blocks / 15 min** and **187 unblocks / 15 min**.

## Development

```bash
npm install
npm run build            # Chrome MV3  → .output/chrome-mv3
npm run build:firefox    # Firefox MV3 → .output/firefox-mv3
npm run compile          # typecheck
npm test                 # unit tests (Vitest)
npm run test:e2e         # real extension in Playwright Chromium (mocked X API)
npm run zip              # store-ready zips
```

Loading it unpacked:

- Firefox: `about:debugging` → This Firefox → Load Temporary Add-on → `.output/firefox-mv3/manifest.json`
- Chrome/Edge: `chrome://extensions` → Developer mode → Load unpacked → `.output/chrome-mv3`

## Permissions

- `storage`
- Host access to `https://x.com/*`, `https://twitter.com/*`, `https://api.x.com/*`

No analytics, no remote code, no telemetry. Session tokens stay in memory and are never persisted or sent anywhere. Block history lives in local extension storage.

## Risks

Automating account actions is against the spirit of X's automation rules and can trigger rate limits or challenges. Use it for actions you would perform yourself, keep delays sane (the default bulk delay is 3 s), and avoid unattended loops.

## Project layout

```
src/entrypoints/bridge.content.ts  MAIN-world hooks + API calls
src/entrypoints/content.ts         button injection, observers, toast, bulk
src/entrypoints/background.ts      tab orchestration for export/import
src/entrypoints/options            settings, log, export/import
src/entrypoints/popup              status
src/lib                            pure helpers (tested)
tests/*.test.ts                    Vitest unit tests
tests/e2e                          Playwright Chromium extension test
```

See [docs/maintenance.md](docs/maintenance.md) for the selector/endpoint map and what to check when X ships a redesign.

## License

MIT
