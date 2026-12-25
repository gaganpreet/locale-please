# Design

How Locale Please works and why. Parts that are not built yet are in the [milestones](https://github.com/gaganpreet/locale-please/milestones).

## The problem

Many sites choose a language from your location, or from the link you followed, and ignore the language your browser asks for. Most of them do have a version you can read, at another address or behind a cookie. Changing what the browser reports does not help. Going to the right version does.

## Choosing a version

Settings: languages in order, a home region, and fallback regions in order. No country or language is built in.

1. If the page is already in the best available language, do nothing.
2. The same store in a preferred language.
3. The home region.
4. The fallback regions, in order.
5. A global version.

Any other region is only offered in the popup. If the store would change, a setting decides: ask, always or never.

The user can show the original once, turn a site off, or pause everything. Choosing a language with the site's own switcher is respected.

## Finding the versions

1. **A site rule**, if there is one. It works before the page loads.
2. **The page's own language links** (`hreflang`), for every other site. It works after the page loads.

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

| Type | What decides the version |
|---|---|
| `prefix` | The start of the address |
| `pages` | An exact page, for sites that translate only some pages |
| `query` | A parameter. `default` is the version shown without it |
| `suffix` | The end of the path |
| `cookie` | A cookie |

The region in a locale is the store: `en-GB` is the shop for the United Kingdom. With `"oneStore": true` it is only a dialect.

Rules contain no code and no regular expressions. They hold only versions that the site publishes or that somebody has seen. They ship inside a release and are never downloaded.

Contributed rules are limited, in CI and again when loaded:
- https only, and targets stay inside the site's listed domains.
- A rule that sets a cookie or crosses to another domain needs the maintainer's explicit approval.
- Cookies for sessions and logins are refused.

## In the browser

| Need | How |
|---|---|
| Redirects | The browser's own redirect rules (`declarativeNetRequest`), generated from the site rules and settings |
| Exceptions | For one tab, a higher-priority "allow" rule. For a site that is off, its rules are left out |
| Cookies | Set in the tab's own cookie store, read back, then one reload at most |
| Language links | A content script |

- **Redirect rules run in the browser, before the request.** The Back button stays clean and form posts are not touched. If a site sends the visitor straight back, the browser stops with an error, and an "allow" rule for that tab opens the original.
- **Try once.** If a change is undone, by the user on the site, by the site or by another add-on, open the original, leave that tab alone and say so in the popup.
- **No interface inside web pages.** Blockers could hide or click it.
- **Login, account and payment pages are never redirected.** A language cookie may still apply there.
- **A cookie that already holds another region or currency is left alone.**
- **Nothing from a private window is saved.**

## Code

    rules/          one data file per site
    src/core/       pure logic: no browser APIs, no framework
    src/browser/    applies the results in the browser
    entrypoints/    background, content script, popup, options
    tests/          unit tests, and browser tests against local pages

The core stays independent of WXT, the build framework, so that it can be tested without a browser and WXT can be replaced.

## Not planned

Page translation, regular expressions in rules, remote rule updates, sync.
