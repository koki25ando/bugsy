# Bugsy — Privacy Policy

Last updated: 2026-08-02

## Short version

Bugsy makes no network requests. There is no server, no analytics, no tracking, and no
account. Everything it knows stays inside your own browser, with one narrow exception:
if you have Chrome Sync switched on, Chrome carries your Pro license key between your
own devices for you. Details below.

## What Bugsy stores

Bugsy keeps four things in Chrome's local extension storage on your own device:

1. **Your settings** — which of the supported sites are enabled, the timing values,
   and the display options you chose on the settings page.
2. **A timer** — for each supported site, how many seconds you have been on it
   continuously, and how many separate visits you have made to it today. The visit
   counter resets every day. The seconds counter resets whenever you leave the site.
3. **A daily total per site** — how many seconds you spent on each watched site each
   day, which is what the stats view in the settings page reads. Entries older than
   60 days are deleted automatically, and the "Erase history" button on the settings
   page deletes all of it immediately.
4. **Your license key**, if you bought Bugsy Pro. The key is checked against a
   signature on your own machine. Activating it contacts nothing and works offline.
   This one value is also written to Chrome's synced storage so that the same key
   works on your other computers without retyping it. If you have Chrome Sync turned
   on, Chrome itself carries that value between your devices through your Google
   account; that is Chrome's own mechanism, not a request made by Bugsy. If Chrome
   Sync is off, the key never leaves the machine. Nothing else Bugsy stores is synced.

Bugsy stores the site's domain name (for example `youtube.com`) alongside those
numbers, because that is how it knows which timer belongs to which site. It does not
store page URLs, page titles, search terms, page content, or anything you type.

## What Bugsy does not do

- It does not transmit any data to us or to anyone else. Bugsy issues no network
  requests of any kind.
- It does not contain any analytics, telemetry, advertising, or third-party code.
- It does not read, modify, or collect the content of the pages you visit. It only
  draws an overlay on top of them.
- It does not sell or share data, because it never receives any.
- Paying for Pro happens on the payment provider's own site. Bugsy never sees, asks
  for, or stores payment details.

## Which sites Bugsy can see

At install time Bugsy asks for access only to the social sites it ships with:
x.com, twitter.com, youtube.com, instagram.com, tiktok.com, facebook.com, reddit.com,
threads.com, threads.net, and linkedin.com.

You can add sites of your own on the settings page. When you do, Chrome shows its own
permission prompt for that one site, and Bugsy gains access to it only if you approve.
Removing the site on the same page revokes that access again. Bugsy never asks for
access to a site you have not typed in yourself, and it cannot see any site you have
not approved.

## Deleting your data

Removing the extension from Chrome deletes everything Bugsy stored. There is nothing
left behind and nothing to request from us, because we never had it.

## Contact

koki.25.ando@gmail.com
