# Bugsy

English | [日本語](README.ja.md)

A Chrome extension (Manifest V3) that slowly fills social media with pixel-art bugs
the longer you stay.

![Five minutes into a scroll session on X](store/screenshots/01-feed.png)

It does not block anything. It just makes staying unpleasant.

- One bug is already there the moment you open a watched site
- The swarm grows on an accelerating curve, reaching 100 bugs after five minutes
  (speed is adjustable from 30 seconds to 5 minutes, the ceiling from 5 to 1000 bugs)
- Bugs can be squashed. Two more hatch from every corpse
- They run from your cursor, because movement at the edge of your vision is the
  hardest thing to ignore
- Leaving the tab for 30 seconds resets the timer. That reset is the only reward
- Coming back the same day does not reset it — repeat visits start further along
- A quiet mode drains the colour out of the page instead, for people who would rather
  not look at bugs

Bugsy Pro is $9 paid once — no subscription, no account. It adds sites of your own
beyond the eight built in,
recolouring the swarm, and a per-site breakdown of where your time went. Keys are
signed offline and verified against a public key baked into the extension, so
activating Pro makes no network request either. The key is kept in
`chrome.storage.sync`, so it follows the Chrome profile to other machines.

The UI is in English. Eight services are supported out of the box:

X (Twitter) / YouTube / Instagram / TikTok / Facebook / Reddit / Threads / LinkedIn

`host_permissions` in the manifest is limited to exactly these, so installing Bugsy
never shows the "read and change all your data on all websites" warning.

Any other site can be added from "Your own sites" on the settings page. Adding one
triggers Chrome's own permission prompt for that single origin via
`optional_host_permissions`, and once granted the content script is registered with
`chrome.scripting.registerContentScripts`. Removing the site calls
`chrome.permissions.remove` and hands the access straight back.

## Installing for development

1. Open `chrome://extensions`
2. Turn on Developer mode
3. Choose "Load unpacked" and select this folder

## Publishing to the Chrome Web Store

```bash
./scripts/build.sh
```

This produces `dist/bugsy-<version>.zip`, with `dev/` and `store/` left out. Every
piece of text the dashboard asks for — description, permission justifications, privacy
declarations — is collected in [store/listing.md](store/listing.md).

Bump `version` in `manifest.json` for every upload. The store will not accept the same
version number twice.

Screenshots are rejected at upload unless they are exactly 1280x800 or 640x400. A
Retina capture is twice that, so it will not go through as-is:

```bash
python3 scripts/make-screenshot.py raw.png store/screenshots/01-feed.png \
  --crop-top 46 --mask 88,735,135,58
```

`--crop-top` trims the browser chrome off the top and `--mask` pixelates regions such
as an account name. The mask is applied after the downscale, so the original text
cannot survive the resize and reappear.

## Layout

| File | Role |
|---|---|
| `manifest.json` | MV3 definition. Built-in sites live here *and* in `common.js` |
| `src/common.js` | Supported services, default settings, shared helpers |
| `src/license.js` | Offline ECDSA verification of Pro license keys |
| `src/background.js` | Service worker. The single owner of per-site elapsed time |
| `src/content.js` | Draws every bug onto one canvas in a closed shadow root |
| `src/options.html` / `options.js` | Settings page |
| `src/popup.html` / `popup.js` | Toolbar popup |
| `dev/preview.html` | Exercises the bug simulation without loading the extension |
| `dev/ui.html` | Renders the settings page and popup without loading the extension |
| `scripts/build.sh` | Builds the store zip |
| `scripts/make-screenshot.py` | Converts a raw capture to the store's 1280x800 |
| `scripts/license.py` | Creates the signing keypair and issues Pro keys |
| `store/listing.md` | Everything to paste into the store dashboard |

Adding a **built-in** site means editing three places in step: `host_permissions` and
`content_scripts.matches` in `manifest.json`, and `SUPPORTED` in `src/common.js`. Miss
one and the site shows up in the settings page but nothing ever happens on it. (Sites
users add themselves need none of this.)

## Licensing

Pro keys are ECDSA P-256 signatures over a tiny JSON payload, verified with WebCrypto
against a public key compiled into `src/license.js`. There is no license server and no
call home; a key works on a plane.

```bash
python3 scripts/license.py keygen              # once, ever
python3 scripts/license.py issue buyer@example.com
python3 scripts/license.py check BUGSY-...
```

The private key lands in `.keys/`, which is git-ignored. **Back it up.** The matching
public key is baked into every copy of the extension already installed, so losing the
private key means never being able to issue a working key again.

There is no account and no device limit. The key string *is* the entitlement, so a
buyer who uninstalls and reinstalls simply pastes it again — the copy in their inbox is
the receipt. Everything except the key stays in `chrome.storage.local`; the key goes to
`chrome.storage.sync` as well so it reaches the user's other machines on its own.

This is a gate in code the user can read and edit. It is not piracy-proof and is not
trying to be — it exists so that people who want to pay have a way to.

## Design notes

**Sprites carry their colour** — bug sprites are canvases with the palette baked in, so
changing the colour means re-baking all sixteen of them. `buildSprites()` is called
every frame but compares a palette key first and only does the work when the colour
actually changed.

**The escalation curve** — content script, popup and options page all need the same
answer, so it lives in `bugsAt()` in `common.js` alone. Change it there and all three
agree.

**Counting time** — an MV3 service worker sleeps after tens of seconds, so `setInterval`
cannot be used to count. The content script sends a tick every second, the service
worker accumulates it and writes back to `chrome.storage.session`, which survives the
worker going to sleep.

**Stats writes are buffered** — writing storage on every one-second tick would be
absurd, so daily totals accumulate in memory and flush every ten seconds. The in-flight
load promise is shared, because two ticks racing to read an empty store would each
overwrite the other's increments.

**Drawing** — no DOM element per bug. Sprites are baked into offscreen canvases at
startup in four sizes and four leg phases, and each frame is nothing but `drawImage`
calls. Per-bug `save`/`restore` is avoided in favour of setting the transform matrix
directly, which measured about 1.8x faster. Even at 1000 bugs a frame costs around 1ms
against a 16.7ms budget at 60fps.

**Where bugs appear** — while there are few of them they walk in from the edge of the
screen, which reads best. But at high ceilings that leaves the border solid black and
the middle empty for as long as they take to walk in, so past 40 bugs they spawn
directly inside the viewport instead.

**Handling clicks** — the overlay is `pointer-events: none`, so it never interferes with
the page. Instead a capture-phase `pointerdown` listener on the window checks for a hit
and only swallows the event when a bug was actually under the cursor. Anything else
passes straight through.

**Keeping bugs spread out** — bugs born at the edge doing a pure random walk pile up
along the border and leave the centre empty. Each one carries a random destination
inside the viewport and is steered weakly towards it.

**Background tabs** — a tab opened in the background can still report `innerWidth` as 0
at `document_idle`. Running with that value bunches every bug into the top-left corner,
so frames are skipped until real dimensions are available and any change is picked up
per frame.

**Fullscreen** — `fullscreenchange` moves the overlay inside the fullscreen element.
Sites that fullscreen a bare `<video>` are a lost cause, since a video element cannot
have children.

## Development

To poke at the behaviour without loading the extension:

```bash
python3 -m http.server 8765
```

- `http://localhost:8765/dev/preview.html` — the bug simulation, with a slider that
  scrubs elapsed time back and forth
- `http://localhost:8765/dev/ui.html` — the settings page
- `http://localhost:8765/dev/ui.html?popup` — the popup

`preview.html` can be driven from the console:

```js
OVERRIDES = { fleeFromCursor: false, maxBugs: 120, rampSeconds: 60 }
seconds = 300
__bugsy()   // inspect internal state
```

`__bugsy()` only exists when the preview page has set `BUGSY_PREVIEW`. Running as a real
extension the content script is in an isolated world, so no page can set that flag.

## License

MIT
