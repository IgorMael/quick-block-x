# Changelog

All notable changes to Quick Block for X are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this
project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.0.1] - 2026-12-22

### Fixed

- Block button now appears on posts with no replies or likes, whose action bar
  omits `role="group"`.
- Block button on a post that quotes another post now blocks the post's author
  instead of the quoted author.

## [1.0.0] - 2026-12-19

First public release.

### Added

- One-click **Block** button on every post, using X's own web API (no menu, no
  confirmation dialog).
- **Undo** toast after each block.
- Optional immediate hiding of blocked accounts' posts.
- **Block N authors in this thread** entry in the native post menu, with a confirmation
  panel and rate-limit-aware delay between blocks.
- **Export** of your blocked accounts to CSV.
- **Import and block** from a CSV file or a list of handles/ids.
- **Recent blocks** log with one-click unblock.
- English and Brazilian Portuguese UI.
- Settings page and toolbar popup.
- Chrome (MV3) and Firefox (MV3) builds.
