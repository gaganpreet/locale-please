# Design

How Locale Please works and why.

## The problem

Many sites choose a language from your location, or from the link you followed, and ignore the language your browser asks for. Most of them do have a version you can read, at another address or behind a cookie. Changing what the browser reports does not help. Going to the right version does.

## Choosing a version

Settings: languages in order, a home region, and fallback regions in order. No country or language is built in. A new user gets the languages of the browser and the region of the computer's time zone, so nothing has to be set up.

1. If the page is already in the best available language, do nothing.
2. The same store in a preferred language.
3. The home region.
4. The fallback regions, in order.
5. A global version.

Any other region is offered, and never opened without asking. If the store would change, a setting decides: ask (the default), always for the listed regions, or never. With never, only the popup tells what there is. The answer for one site, always or off, comes before the setting.

The user can show the original once, turn a site off, or pause everything. Choosing a language with the site's own switcher is respected.

## Finding the versions

1. **A site rule**, if there is one. It works before the page loads.
2. **The page's own language links** (`hreflang`), for every other site, and for a page of a ruled site whose version the rule cannot tell from the address. A `cookie` switch covers its whole site. It works after the page loads, and always asks first: of the sites that list an English version, few say which country it is for, and some name the wrong one. After "always" for a site, its pages switch by themselves.

A site rule is a data file in `rules/`, one per service. It lists the versions a site has, without a direction, so any of them can be the start or the target:

    {
      "id": "apple",
      "domains": ["apple.com"],
      "switches": [
        {
          "type": "prefix",
          "versions": { "nl-NL": "www.apple.com/nl", "en-IE": "www.apple.com/ie" },
          "except": ["shop"]
        }
      ],
      "examples": [
        {
          "prefer": "en-IE",
          "from": "https://www.apple.com/nl/iphone/",
          "to": "https://www.apple.com/ie/iphone/"
        }
      ]
    }

The examples are tests. `prefer` is the visitor: here somebody who reads English and lives in Ireland.

| Type | What decides the version | Fields, besides `versions` | See |
|---|---|---|---|
| `prefix` | The start of the address | `except`: paths after it that stay as they are | `ikea` |
| `pages` | An exact page, for sites that translate only some pages | `pages` instead of `versions`: a list with the versions of each page | `abnamro` |
| `query` | A parameter | `on`: where it counts, as starts of addresses. `param`: its name. `default`: the version shown without it | `trip` |
| `suffix` | The end of the path, such as `.en-gb.html` | `on`: as above | `booking` |
| `cookie` | A cookie | `name` and `domain` of the cookie. `field`: the one part of it that changes. `default`: the version shown without it | `amazon` |

The region in a locale is the store: `en-GB` is the site for the United Kingdom. With `"oneStore": true` it is only a dialect, which a `cookie` switch requires.

Rules contain no code and no regular expressions. They hold only versions that the site publishes or that somebody has seen. They ship inside a release and are never downloaded.

Contributed rules are limited. Checked in CI, and again when the extension loads them:
- https only, and targets stay inside the site's listed domains.
- Cookies for sessions and logins are refused.

Checked in CI only: a rule that sets a cookie or crosses to another domain needs the maintainer's explicit approval, in `rules/approved.json`.

## In the browser

| Need | How |
|---|---|
| Redirects | The browser's own redirect rules (`declarativeNetRequest`), generated from the site rules and settings |
| Exceptions | For one tab, a higher-priority "allow" rule. For a site that is off, its rules are left out |
| Cookies | Set in the tab's own cookie store when a page arrives, read back, then one reload at most, past the site's cache |
| Asking | A small label, injected (`scripting`) only into a page that has something to ask. The badge and the popup ask too |
| Language links | Read by a small injected function (`scripting`) when a page that no site rule knows has loaded |

- **Redirect rules run in the browser, before the request.** The Back button stays clean and form posts are not touched. If a site sends the visitor straight back, the browser stops with an error, and an "allow" rule for that tab opens the original.
- **A cookie is changed once per browser session and cookie store**, so that a language picked on the site later stays. A page that came from a form, and a login, account or payment page, is not loaded again.
- **Try once.** If a change is undone, by the user on the site, by the site or by another add-on, open the original, leave that tab alone and say so in the label and the popup, with a button to switch after all. Typing the first address again looks the same as undoing. A suggestion that the site undoes is not repeated.
- **The only interface inside a page is that label.** With "ask" and nothing on the page, people did not learn that a version they can read exists. It is shown once per tab and site, goes by itself (but waits while a cookie window covers it, and on a phone until the page is touched), can be turned off, sits in a closed shadow root and acts only on the user's own clicks. Blockers could still hide it, so the popup offers the same. On a phone the popup covers the page, so it closes after a choice. The label sends no address: the background reads that from the tab.
- **The shortcut does what the main button of the popup does,** and uses the same code. If there is nothing to switch, the label says so, as a key gives no other sign.
- **With language links, "always" replaces the page,** so that the Back button skips it. A page whose search or filter would get lost is offered instead. If the listed version leads straight back, or the user goes back on the site, that tab is left alone.
- **A site has one answer and one exception,** for its rule and its pages' links alike.
- **An answer for a site without a rule is kept by host name.** The label names a country only when the page lists the language for more than one, and otherwise the other domain, if there is one.
- **For a site rule, what is asked is read from the redirect rules:** what they would do with every region accepted, where they do nothing now.
- **Login, account and payment pages are never redirected.** A language cookie may still apply there.
- **A cookie value that the rule does not know is left alone.** With `field`, nothing else in the cookie changes, and a missing cookie or field is not made up.
- **Nothing from a private window is saved.**

## Code

    rules/          one data file per site
    src/core/       pure logic: no browser APIs, no framework
    src/browser/    applies the results in the browser
    entrypoints/    background, popup, options
    tests/          unit tests, and browser tests against local pages

The core stays independent of WXT, the build framework, so that it can be tested without a browser and WXT can be replaced.

## Not planned

Page translation, regular expressions in rules, remote rule updates, sync.
