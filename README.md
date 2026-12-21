# helpmeblockit

A Firefox extension that blocks the sites you choose, behind a password that someone else holds.

You pick the sites. A friend, partner or coworker sets the password and keeps it. When you want a site back, you have to ask them.

Works on Firefox for desktop (140+) and Firefox for Android (142+).

## What it does

- Keeps a list of blocked sites. Blocking `reddit.com` also blocks `old.reddit.com` and every other subdomain.
- Adding a site never needs the password. Unblocking always does.
- With the password, the keyholder can unblock a site for 15 minutes, for 1 hour or for the rest of the day, or remove it from the list.
- A blocked page shows the unlock form right there, so you can hand the phone or laptop over and carry on once it's unlocked.
- Tabs already open on a site are reloaded when its block starts, including when a timed unblock runs out.
- "Block now" ends a timed unblock early, no password needed.

## What it doesn't do

This is a commitment device, not a lock. Anyone who can use the browser can still:

- Disable or uninstall the extension. Browsers don't let an extension stop its own removal.
- Browse in a private window, unless you allow the extension there (Add-ons, then helpmeblockit, then Run in Private Windows: Allow). The extension shows a reminder until you do.
- Use another browser.

It's only Firefox. Chrome on Android and iOS doesn't run extensions at all.

## Privacy

No data collection, no analytics, no network requests. The block list and a PBKDF2-SHA512 hash of the password (210,000 iterations, random salt) stay in the extension's local storage. The password itself is never stored.

## How it works

Blocking uses Firefox's `declarativeNetRequest`: the extension hands Firefox one redirect rule and one block rule, and Firefox matches requests natively. There are no content scripts, and no extension code runs while you browse. The background script only wakes on install, on browser startup, and when a timed unblock expires.

The whole extension is a handful of plain JavaScript files with no dependencies and no build step.

## Install

- **Firefox Add-ons:** listing coming soon.
- **Try it from source:** open `about:debugging#/runtime/this-firefox`, choose "Load Temporary Add-on…" and pick `src/manifest.json`. It's removed when Firefox restarts.

## Development

Needs [Bun](https://bun.sh) and Firefox.

```sh
bun install
bun run start   # launch Firefox with the extension loaded
bun run test    # unit tests
bun run e2e     # end-to-end tests in a headless Firefox
bun run lint    # Biome and Mozilla's add-on linter
bun run build   # zip for AMO in web-ext-artifacts/
bun run sign    # publish to AMO; needs WEB_EXT_API_KEY and WEB_EXT_API_SECRET
```

The end-to-end tests look for Firefox at the macOS default path. Set `FIREFOX_BIN` to use another one. They set `MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1` for the test browser, because without it Firefox refuses WebDriver commands on extension pages.

## Contributing

Not accepting outside contributions. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). Made by SQA & Automation SRL.
