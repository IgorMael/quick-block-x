# Maintenance notes

The extension is intentionally thin on DOM assumptions. When X ships a redesign,
check the following in order.

## Selectors (`src/lib/dom.ts`)

| Need | Anchor used | Fallback |
| --- | --- | --- |
| Action bar | `[data-engagement-action="like"]` → closest `[role="group"]` | none (posts without likes get no button) |
| Author | `a[href$="/status/<id>"]` inside the article (ignores nested/quoted articles) | first profile link `a[href="/<handle>"]` |
| Quick button slot | `article [data-qb-slot]` | n/a |

Verified on the live client:

- `data-testid` count is 0 (or 1 unrelated node) — never rely on it.
- The action bar group contains `data-engagement-action` wrappers with
  `reply`, `retweet`, `like`, `bookmark`, `share`.
- The "More" button is `button[aria-haspopup="menu"][data-slot="xds-menu-trigger"]`
  with `aria-label="More"` (localized).
- The bulk entry is cloned from the native menu item and inserted after the
  item whose text matches `/^(Block|Bloquear)\b/i`. It uses the menu's
  `aria-labelledby` to confirm the trigger belongs to an article.
- The block confirmation (UI fallback only) is
  `[data-slot="xds-modal-surface"][role="dialog"]` with a
  `button[data-slot="xds-button"]` whose text matches `/^(Block|Bloquear)$/i`.

## Native API (`src/entrypoints/bridge.content.ts`)

| Action | Endpoint | Body |
| --- | --- | --- |
| Block | `POST https://api.x.com/1.1/blocks/create.json` | `user_id=<id>` |
| Unblock | `POST https://api.x.com/1.1/blocks/destroy.json` | `user_id=<id>` |
| Ids | `GET https://api.x.com/1.1/blocks/ids.json?stringify_ids=true&count=5000` | — |
| List | `GET https://api.x.com/1.1/blocks/list.json?count=5000&skip_status=1` | — |
| Resolve handle | `GET https://api.x.com/1.1/search/typeahead.json?q=<handle>&src=search_box&result_type=users` | — |

The typeahead endpoint is the reliable fallback for `handle → id` when the
in-memory cache and React props do not contain the author. Match the result by
exact `screen_name` (case-insensitive); `users/search.json` returns an empty
body in the new client, and `users/show.json` is 404.

Required headers: `authorization` (public web bearer, captured from app traffic)
and `x-csrf-token` (from the `ct0` cookie). `x-client-transaction-id` is **not**
validated by these endpoints (tested with no header and with a bogus value).

Session detection: `x-twitter-auth-type` contains `Session` when logged in;
guest traffic reports `OAuth2Client`. If the header disappears, the fallback is
the presence of the `ct0` cookie.

User objects in the new client look like `{ rest_id, core: { screen_name } }`
(not `legacy`), which is why the id resolver checks `screen_name`, `legacy` and
`core`. The timeline `flow/timeline.json` XHR body is empty at `load`, so the
response cache alone is not enough.

UI automation is only a last resort. While it runs, a temporary stylesheet
hides `xds-menu-content` and the modal, and it is removed afterwards.

## Injection timing

X re-renders post subtrees once async data (counts, media) arrives, which drops
foreign nodes. The scanner therefore:

- is scheduled with `requestAnimationFrame` (coalesced), not a timer, so a
  dropped button is restored within the same visual update;
- only measures posts flagged as visible by an `IntersectionObserver`, keeping
  layout reads out of X's busy render path;
- caches the resolved handle per post to avoid re-reading links.

## When something breaks

1. Open devtools on `x.com`, inspect a post's action bar and compare against the
   selector table above.
2. Check that the bridge captured credentials: the button stays disabled if
   `authorization`/`x-csrf-token` were not seen. Look for `api.x.com` requests
   in the Network tab (the client uses XHR for `flow/timeline.json`).
3. Run `npm test` and `npm run test:e2e`. The E2E fixture mirrors the real DOM
   and asserts the one-click flow, Undo, no dialog, and bulk blocking.
4. If the API moved, update the endpoints here and in `src/lib/constants.ts`.
   Keep the UI fallback working: it does not depend on tokens.

## Rate limits (observed)

- `blocks/create`: 400 per 15 minutes
- `blocks/destroy`: 187 per 15 minutes

The client enforces a conservative 350/15 min bucket and a configurable delay
between bulk actions (default 3 s).
