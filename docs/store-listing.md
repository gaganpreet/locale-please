# Store listing

The text for the add-on's page in the stores. Each release sends everything above "Forms" to Mozilla, so change it here and not on Mozilla's site.

## Summary

Open webpages in your language when offered by the provider. Open source and completely free (with no tracking).

## Description

Websites often don't respect the browser language setting and default to localized pages even when they have, say, an English version available.

Locale Please helps you to navigate to your preferred language (English or otherwise) rather than having to figure out where the language switcher is hidden on the page.

How it works:

- A small corner button offers the same page in your language
- Some sites can open straight in your language, depending on your country and language.
- **Not a translation app**: Sites that don't offer your language stay as they are.

Nothing is collected or tracked. Access to all sites is requested to enable redirect of all supported pages.

## Support email

gaganpreet.arora@gmail.com

## What is new

The first version in the store.

## Notes for reviewers

Locale Please is written in TypeScript and built with WXT, which uses Vite.

Needed: Linux or macOS, and Node.js 24. It is made on Ubuntu 24.04 (x86-64). Corepack, which comes with Node.js 24, gives you the exact pnpm version that `package.json` names:

    corepack enable
    pnpm install --frozen-lockfile
    pnpm build:firefox

The extension is then in `.output/firefox-mv3`, with the same files as the uploaded one.

To try it:

1. After installing, the settings page opens. Choose English as the language and the Netherlands as the country.
2. Open <https://www.ikea.com/nl/nl/>. It opens in English.
3. Open <https://www.apple.com/nl/iphone/>. A small label in the bottom left corner offers English.

No account is needed.

## Pictures

1280 by 800 pixels, in `assets/store/`:

1. `settings.png`: The settings page lists popular sites for your country and language.
2. `label.png`: A small corner button, also shown enlarged, offers the travel page in your language.
3. `popup.png`: Switch it off for a site or pause it everywhere from the toolbar.

## Forms

Privacy policy: https://github.com/gaganpreet/locale-please/blob/main/PRIVACY.md

Chrome's summary is the `description` in `package.json`. Chrome also asks for:

- **Single purpose:** Show a website in the user's preferred language, using the language versions that the site itself has.
- **Host permission, all websites:** Any website can have a version in the user's language. The extension has to see which page is open to offer or open that version.
- **declarativeNetRequestWithHostAccess:** Opens the user's language version of known sites before the page loads.
- **webNavigation:** Notices when a page has arrived, to offer another version and to stop if the site or the user went back.
- **scripting:** Reads which language versions a page links to, and shows the small label on the page.
- **cookies:** Some sites keep the chosen language in a cookie. The extension changes only the language in it.
- **storage:** Keeps the settings and the answers per site in the browser.
- **Remote code:** None.
