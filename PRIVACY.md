# Privacy Policy — Quick Block for X

_Last updated: December 19, 2026_

Quick Block for X is a browser extension that adds a one-click **Block** button to posts
on X (x.com / twitter.com). This policy explains what the extension does with your data.

## Summary

- **We do not collect, store, sell, or share any personal data.**
- There is no analytics, telemetry, crash reporting, advertising, or tracking of any kind.
- No data is sent to the extension's developers or to any third party.
- The extension only talks to X (`api.x.com`) to perform actions you trigger yourself.

## What the extension accesses

To block an account, the extension uses the same X web API that x.com itself uses. While
you are logged in to X, the extension reads the following from your own browser session:

| Data | Why | Where it goes |
| --- | --- | --- |
| X session headers (`authorization`, `x-csrf-token`) | Authenticate the block/unblock request to X | Kept **in memory** only, never written to storage, sent only to `api.x.com` |
| Account handles and numeric ids from the page | Identify the author of a post you asked to block | Kept in memory while the page is open |
| Your X blocked-accounts list | Only when you click **Export CSV** | Saved to a CSV file in your Downloads folder |
| A CSV file you choose | Only when you use **Import and block** | Read locally and used to block the listed accounts |

## Data stored locally

The extension stores the following on your device using the browser's extension storage:

- **Settings**: toast duration, bulk-block delay, and whether to hide blocked posts.
- **Block history**: the handle, numeric id, timestamp, and source of blocks performed
  through the extension (capped at the most recent 1,000 entries). This powers the
  **Undo** toast and the **Recent blocks** list.

This local data never leaves your browser and is removed when you uninstall the
extension.

## Permissions

- `storage` — save the settings and block history described above on your device.
- Host access to `https://x.com/*`, `https://twitter.com/*`, and `https://api.x.com/*` —
  required to run on X pages and to call X's own block/unblock/export endpoints from the
  page context.

## Third parties

The extension contains no third-party analytics, fonts, scripts, or remote code. The
only network destination is `api.x.com`, which you are already using when browsing X
and whose terms of service govern that traffic.

## Children's privacy

The extension does not knowingly collect any information from anyone, including
children.

## Changes to this policy

Material changes will be documented in the repository's release notes and reflected in
the "Last updated" date above.

## Contact

Questions about this policy? Open an issue at
`https://github.com/IgorMael/quick-block-x/issues`.

Quick Block for X is not affiliated with, endorsed by, or sponsored by X Corp.
