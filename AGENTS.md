# Streambert project instructions

## Source of truth

- The canonical repository is `malek262/streambert-app`.
- Use the `android` remote for canonical pushes. The `origin` remote points to the retired `malek262/streambert` repository and must not receive new work.
- The canonical integration branch is `main`. Feature work may use a `feat/*` branch and must be merged into `main` through a PR.
- Do not create releases from feature branches. Release tags are created on canonical `main` only.

## Version and releases

- `package.json` is the only version source. Keep `package-lock.json` aligned.
- Android derives `versionName` and `versionCode` from `package.json`.
- A release tag must exactly match the package version: `v<version>`.
- The release workflow publishes Linux `deb`, `AppImage`, `rpm`, `pacman`, and a signed Android TV APK. Never bypass the signing guard.
- The local release keystore and GitHub signing secrets are sensitive. Never commit, print, or copy them into the repository.

## Provider and streaming code

- Desktop and Android TV share the Arabic resolver in `src/ipc/` and the renderer flows in `src/utils/` and `src/pages/`.
- Fix provider behavior from observed site structure and resolver evidence. Do not add title-specific or provider-specific guesses when a parser or invariant can express the rule.
- Preserve season and episode identity through search, season-page traversal, and watch-page resolution. Never play a page with an explicit conflicting season or episode.
- A provider's server list may contain dead servers. Keep the current playable stream when a manual server switch fails; report the failed choice and refresh the list when links rotate.
- Keep remote provider configuration strictly validated. It may update seeds, domains and enabled state, but it must not execute code or carry arbitrary regular expressions.
- Do not expose embed URLs, resolve tokens, cookies, signed media URLs, or request headers through renderer status or logs.

## Android TV constraints

- Keep the TV build on the same React tree and shared resolver logic.
- Downloads remain disabled on TV.
- Controls that appear in the player must work with keyboard and TV remote focus. Add `data-gamepad-close` to modal close controls.
- The TV main process runs inside the WebView with shims. Durable TV state belongs in the native/localStorage path, not the in-memory filesystem shim.

## Verification

Before claiming completion:

1. Run `npm test`.
2. Run `npm run lint` and distinguish existing warnings from new errors.
3. Run `npx vite build` and `npm run build:tv`.
4. Run relevant live resolver checks when provider behavior changed, with secrets redacted.
5. Inspect `git diff --check` and `git status`.
6. For release work, verify the PR checks on `malek262/streambert-app`, then verify the published release assets and APK signature.
