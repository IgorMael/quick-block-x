# Privacy

Quick Block for X does not collect, transmit or sell any data.

- No analytics, crash reporting, tracking pixels or remote code.
- Your X session tokens (`authorization`, `x-csrf-token`) are held in memory
  inside the page context only. They are never written to storage and never
  sent anywhere except to `api.x.com` as part of the block/unblock requests you
  trigger.
- The block history (handle, numeric id, timestamp) is stored in the
  extension's local storage on your machine so Undo and the log work. It never
  leaves the browser.
- Settings (toast duration, bulk delay, hide behavior) are stored locally.
- Export writes a CSV to your Downloads folder using a local blob URL.
- Import reads only the file you explicitly choose.

The extension requests host access to `x.com`, `twitter.com` and `api.x.com`
because it must run on X pages and call X's own API from the page context.
