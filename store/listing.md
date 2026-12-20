# Chrome Web Store submission copy

Everything the Developer Dashboard asks for, ready to paste. Headings match the field
names in the dashboard.

---

## Store listing tab

### Extension name (75 chars max)

```
Bugsy
```

### Short description (132 chars max)

```
The longer you linger on social media, the more pixel bugs crawl over the page. You can squash them. They multiply.
```

### Detailed description

Do not list the built-in sites by name here. The first submission was rejected as
"Keyword Spam" (Yellow Argon) for exactly that sentence; the full list already
appears in the permission justification and on the settings page.

```
Bugsy does not block anything. It just makes staying unpleasant.

Open your social media feed and a single pixel-art beetle is already there,
wandering across the page. A minute later there are
six. Five minutes in, a hundred of them are crawling over the thing you were reading.

The idea is friction, not force. A blocker is something you switch off in a moment of
weakness. A slowly worsening screen is something you leave, because leaving is the only
thing that makes it stop — walk away from the tab for thirty seconds and every bug is
gone.

WHAT IT DOES

• The swarm grows the whole time you stay. One bug the moment you arrive, a hundred
  after five minutes. Both the speed and the maximum are yours to set.
• Add your own sites. Eight popular social sites are built in, and you can switch each
  one off. Anything else you add asks for
  Chrome's own permission first, and removing it hands that permission straight back.
• You can squash them. A click that lands on a bug kills it and never reaches the page
  underneath. But two more hatch from the corpse, so fighting the swarm makes it worse.
  Set the hatch rate to zero if you would rather squashing actually helped.
• They run from your cursor. Movement at the edge of your vision is the hardest thing
  to ignore.
• Leaving is the reward. Thirty seconds away from the tab resets your timer to zero.
• Coming back does not. Reopen the same site later in the day and the bugs show up
  sooner than they did the first time.
• Not a fan of bugs? Switch to the quiet mode, where the colour simply drains out of
  the page instead. Bugsy also respects your system "reduce motion" setting.
• Recolour the swarm, and see where your time actually went, per site and per day.

FREE, ALL OF IT

Every feature is free. There is no paid tier, no subscription and no account. If Bugsy
gives you back some time, there is an optional Ko-fi link on the settings page for a
one-off coffee. Donating unlocks nothing, and Bugsy never knows whether you did.

PRIVACY

Bugsy has no server, no analytics and no account. It stores your settings and a
per-site timer in your own browser and sends nothing anywhere. Out of the box it can
only see the eight built-in social sites, and any site you add yourself goes
through Chrome's own permission prompt first.
```

### Category

`Productivity` (sub-category `Workflow & Planning` if offered)

### Language

`English`

---

## Privacy practices tab

### Single purpose description

```
Bugsy has one purpose: to discourage prolonged use of a small set of social media
sites by progressively covering the page with an animated overlay the longer the user
stays. Every part of the extension serves that single behaviour.
```

### Permission justifications

**host permissions (x.com, twitter.com, youtube.com, instagram.com, tiktok.com,
facebook.com, reddit.com, threads.com, threads.net, linkedin.com)**

```
These are the social media sites the extension exists to discourage. On each one it
injects a content script that draws an overlay canvas on top of the page and measures
how long the user has stayed. No page content is read, modified or transmitted; the
overlay is drawn in a closed shadow root and is removed when the user leaves. Access
is limited to this fixed list and the extension cannot run anywhere else.
```

**optional host permissions (`*://*/*`)**

```
Nothing here is granted at install time. Users can add their own time-sink sites beyond
the eight built-in ones: they type a domain on the settings page and click Add, at which
point Chrome shows its own permission prompt for that single origin. Only then does the
extension register its content script for that origin. Removing the site on the settings
page calls chrome.permissions.remove and revokes the access again. The extension never
requests broad access on its own and never asks without a direct user action.
```

**scripting**

```
Used only to register and unregister the content script for sites the user has added
themselves, via chrome.scripting.registerContentScripts. Nothing is injected into any
page the user has not explicitly approved through the Chrome permission prompt.
```

**storage**

```
Stores the user's own settings (which sites are enabled, timing thresholds, display
options), a per-site elapsed-time counter, a per-site daily total that the optional
stats view reads. All of it lives in local extension storage on the user's device;
nothing is synced and none of it is transmitted anywhere. Daily totals are pruned
after 60 days and the settings page has a button that erases them on demand.
```

**activeTab**

```
The toolbar popup shows the current site's status and lets the user pause or disable
Bugsy for it. activeTab lets the popup read the hostname of the tab the user is
looking at, and only at the moment the user clicks the toolbar icon.
```

### Data usage declaration

- Data collected: **none**. Leave every checkbox unticked.
- Tick all three certifications:
  - I do not sell or transfer user data to third parties, outside of the approved use cases
  - I do not use or transfer user data for purposes that are unrelated to my item's single purpose
  - I do not use or transfer user data to determine creditworthiness or for lending purposes

### Privacy policy URL

```
https://github.com/koki25ando/bugsy/blob/main/PRIVACY.md
```

---

## Distribution tab

Before the first submission the account also needs a **verified contact email**
(Settings → Contact email, then click the link in the verification mail). Without it
"Submit for review" stays disabled.

- Visibility: **Public** — listed in store search from day one.
- Distribution: All regions
- "This item contains ads": No
- Trader status (EU DSA): **Non-trader**. This is set once for the whole account
  under Settings, not on the item's Distribution tab. Bugsy is a free hobby project: nothing is
  sold, there are no ads, and the optional Ko-fi / GitHub Sponsors donations are
  voluntary tips that unlock nothing. If Bugsy ever starts charging money or becomes
  part of a business, switch to Trader (that publishes a legal name, address and
  SMS-capable phone number on the listing page).

---

## Images

| Purpose | Size | Required |
|---|---|---|
| Store icon | 128x128 PNG | Yes — `icons/icon128.png` |
| Screenshot | 1280x800 PNG | At least 1, at most 5 |
| Small promo tile | 440x280 PNG | Yes — `store/screenshots/store-promo-small.png` |
| Marquee promo tile | 1400x560 PNG | Optional |

The small promo tile is required even though the table on older docs calls it
optional. It is cut from `store/cover.png` by `dev/promo-tile.html`.

Screenshots — upload these, in this order:

1. `store/screenshots/store-01-feed.png` — a feed with about 50 bugs on it
2. `store/screenshots/store-02-settings.png` — the settings page

Both are exactly 1280x800 and contain no real accounts, people or posts. The feed is a
made-up page (`dev/store-shot.html`) with the real content script drawing the bugs on
top of it, so what you see is how the extension actually renders. To regenerate them
after a UI change:

```bash
./scripts/store-screenshots.sh
```

`store/screenshots/01-feed.png` is a capture from a real X session. It is used by the
README only; do not upload it, since it shows other people's posts and faces.

Anything captured at a different size can be converted:

```bash
python3 scripts/make-screenshot.py raw.png store/screenshots/01-feed.png \
  --crop-top 46 --mask 88,735,135,58
```

Finished images live in `store/screenshots/`, raw captures in `store/screenshots/raw/`.
