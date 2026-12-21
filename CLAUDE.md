# helpmeblockit

Firefox MV3 extension (desktop 140+, Android 142+) that blocks sites behind a password someone else holds. Public repo `sqaoss/helpmeblockit`, MIT. Maintainers only: don't invite or merge outside contributions.

## Stack

Plain JavaScript ES modules, no build step: `src/` is the extension as shipped. Bun runs the tests, Biome lints and formats, `web-ext` lints against AMO rules and packages.

## Commands

- `bun run test`: unit tests (`test/unit`, mocked `browser`)
- `bun run e2e`: real headless Firefox via selenium-webdriver (`test/e2e`). `FIREFOX_BIN` overrides the macOS default path.
- `bun run lint`: `biome check .` plus `web-ext lint -s src`
- `bun run build`: AMO zip in `web-ext-artifacts/` (not committed)
- `bun run sign`: submit to AMO as a listed add-on with `amo-metadata.json`; needs `WEB_EXT_API_KEY` / `WEB_EXT_API_SECRET` in the env, never in the repo
- `bun run start`: Firefox with the extension loaded

## Layout

- `src/lib.js`: all logic (normalizing domains, rules, pauses, password hashing, `commit`)
- `src/bg.js`: event page; re-syncs on install, startup and the expiry alarm
- `src/app.*`: popup and options page; `src/blocked.*`: the page blocked navigations redirect to
- `src/ui.js`: DOM helpers and the shared unlock and password forms

## Rules

- Footprint first: no dependencies in `src/`, no content scripts, no persistent background, no network requests. Blocking stays in `declarativeNetRequest`.
- Every state change goes through `commit()`, which writes storage, rules, the alarm and tab reloads together.
- Adding a block never needs the password; anything that loosens one does.
- `blocked.html` is web-accessible, so it must only ever navigate to http(s) URLs from its fragment.

## E2E gotcha

Marionette refuses every command on `moz-extension:` pages ("privileged scope") unless Firefox runs with `MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1`. The e2e test sets it in `process.env` before launching geckodriver. Extension tabs opened by the extension itself (e.g. the options page on install) aren't listed in window handles, so the test navigates to `moz-extension://<fixed uuid>/app.html` directly, with the UUID pinned through the `extensions.webextensions.uuids` pref.
