# Store listing

The text for the add-on's page in the stores. Each release sends the summary, the description and the pictures to Mozilla, so change them here and not on Mozilla's site.

## Summary

Open websites in a language you read when they already offer it. Free, open source, and nothing leaves your browser.

## Description

Websites can greet you in a language you do not read, though they have yours too. Locale Please helps you switch.

- On many sites, a small corner button offers the same page in your language when the page links to one. One click opens it.
- Some popular sites can open straight in your language, depending on your country and language. The settings page lists them, and anyone can suggest a site.
- It asks before opening another country's shop, where prices and delivery can differ, unless you chose "always".
- One click returns to the original page. Switch it off for a site, or pause it everywhere.
- Login, account and payment pages are never redirected.
- Not a translator: sites without your language stay as they are. Its own settings and menus are in English.

Nothing is collected or sent anywhere, and settings stay in the browser. It needs access to all websites because any site can have your language. Free, open source, and not affiliated with any website: https://github.com/gaganpreet/locale-please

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

Mozilla's reviewers get the text of [SOURCE_CODE_REVIEW.md](../SOURCE_CODE_REVIEW.md) with each release.
