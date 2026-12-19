<div align="center">

# Quick Block for X

**Block anyone on X with one click. No menus, no confirmation dialogs.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-1.0.0-blue.svg)](CHANGELOG.md)
[![Chrome Web Store](https://img.shields.io/badge/Chrome%20Web%20Store-coming%20soon-lightgrey?logo=googlechrome&logoColor=white)](#installation)
[![Firefox Add-ons](https://img.shields.io/badge/Firefox%20Add--ons-coming%20soon-lightgrey?logo=firefoxbrowser&logoColor=white)](#installation)

[Features](#features) · [Installation](#installation) · [How to use](#how-to-use) · [FAQ](#faq) · [Privacy](PRIVACY.md)

<img src="docs/screenshots/01-timeline.png" alt="Quick Block for X adds a red block button to every post" width="100%">

</div>

## Why you'll love it

Blocking someone on X normally takes four steps: open the post menu, find **Block**, read
the confirmation dialog, and click **Block** again. Quick Block for X puts a red block
icon right in the post's action bar, so you can block the author in **one single click**.

No popup, no settings to configure, no confirmation sheet. Just click, and it's done.

## Features

- **One-click block** — a block icon appears on every post. Click it and the author is
  blocked instantly.
- **Undo toast** — changed your mind? Click **Undo** in the toast right after blocking.
- **Block a whole thread** — open a post's menu and choose **Block N authors in this
  thread** to block everyone in the conversation at once, with a preview before you
  confirm.
- **Hide blocked posts instantly** — the blocked account's posts disappear from your
  timeline right away (you can turn this off in Settings).
- **Export your blocked list** — save every account you've blocked to a CSV file.
- **Import and block** — upload a CSV or a list of `@handles` / ids and block them in
  bulk.
- **Recent blocks** — see what you blocked and unblock anyone with one click.
- **Private by design** — no analytics, no tracking, no remote code. Your session data
  never leaves the browser except to talk to X.
- **English and Português** — the interface follows your browser language.

## Installation

### Chrome, Edge, Brave or Opera

> **Chrome Web Store link coming soon.** Once the listing is live, one click will be
> enough.

### Firefox

> **Firefox Add-ons link coming soon.** Requires Firefox 142 or newer.

### Install from source (until the stores are live)

1. Download this repository (`Code` → `Download ZIP`) or clone it.
2. Install [Node.js](https://nodejs.org/) 22 or newer.
3. Open a terminal in the project folder and run:

   ```bash
   npm install
   npm run build            # Chrome/Edge
   npm run build:firefox    # Firefox
   ```

4. Load the extension:
   - **Chrome / Edge / Brave:** go to `chrome://extensions`, turn on **Developer mode**,
     click **Load unpacked** and select `.output/chrome-mv3`.
   - **Firefox:** go to `about:debugging#/runtime/this-firefox`, click **Load Temporary
     Add-on** and select `.output/firefox-mv3/manifest.json`.

## How to use

1. Open [x.com](https://x.com) (or [twitter.com](https://twitter.com)) and make sure
   you're logged in.
2. Look at the action bar under any post — you'll see a new red **block** icon at the end
   of the row.
3. Click it. The author is blocked immediately and their post disappears from your feed.
4. Made a mistake? Click **Undo** in the toast that appears at the bottom of the screen.

| One-click block | Undo toast |
| --- | --- |
| <img src="docs/screenshots/02-quick-block.png" alt="One-click block button on a post" width="520"> | <img src="docs/screenshots/03-undo-toast.png" alt="Undo toast after blocking an account" width="420"> |

### Block everyone in a thread

Open the **⋯** menu on a post in a conversation and pick
**Block N authors in this thread**. You'll see a preview of everyone who will be blocked
before confirming.

| Thread menu entry | Confirmation panel |
| --- | --- |
| <img src="docs/screenshots/04-thread-block-menu-closeup.png" alt="Block N authors in this thread menu item" width="440"> | <img src="docs/screenshots/05-bulk-confirm.png" alt="Bulk block confirmation panel" width="440"> |

### Settings, export/import and block history

Click the Quick Block for X icon in your browser toolbar, then **Open settings**. From
there you can:

- change how long the **Undo** toast stays on screen;
- change the delay between blocks when blocking a thread (the default is 3 seconds, which
  helps avoid X's rate limits);
- turn **Hide blocked accounts' posts immediately** on or off;
- **Export CSV** of all accounts you've blocked;
- **Import and block** accounts from a CSV file or a list of handles/ids;
- view **Recent blocks** and unblock any of them.

<img src="docs/screenshots/06-settings.png" alt="Quick Block for X settings page" width="720">

<img src="docs/screenshots/07-popup.png" alt="Quick Block for X toolbar popup" width="280">

## FAQ

**Does it work on x.com and twitter.com?**
Yes, both domains are supported.

**Which browsers are supported?**
Chrome and other Chromium browsers (Edge, Brave, Opera) and Firefox 142 or newer.

**Will I get rate-limited?**
X limits how many blocks and unblocks you can perform in a short period (roughly 400
blocks and 187 unblocks per 15 minutes). Quick Block for X paces bulk blocks and respects
those limits. If you see a rate-limit message, wait a few minutes and try again.


## Contributing

Found a bug or have an idea? Open an [issue](https://github.com/IgorMael/quick-block-x/issues)
or send a pull request — feedback and translations are very welcome.

Release notes live in [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE)

Quick Block for X is not affiliated with, endorsed by, or sponsored by X Corp.

