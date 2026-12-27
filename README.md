# Locale Please

Shows a website in the language you prefer, when the site offers it. For Chrome, Firefox and Firefox for Android.

![The settings page: your languages, your country, other countries you prefer, and what happens on each site](assets/store/settings.png)

On other sites, a small label in the corner offers your language, in that language (enlarged here):

![Airbnb in German with a small label in the corner, also shown enlarged: Read in English (airbnb.com)](assets/store/label.png)

## Install

- **Firefox, also on Android:** add it from [Mozilla's store](https://addons.mozilla.org/firefox/addon/locale-please/). If it is not there yet, Mozilla is still checking it. Until then, open the `.xpi` file of [version 0.1.5](https://github.com/gaganpreet/locale-please/releases/tag/v0.1.5).
- **Chrome:** it is not in the store yet, so it does not update itself. Download the `-chrome.zip` file from the [latest release](https://github.com/gaganpreet/locale-please/releases/latest) and unpack it. Open `chrome://extensions`, turn on "Developer mode", choose "Load unpacked" and pick the folder.

Or [build it yourself](CONTRIBUTING.md#set-up).

## What it does

- It starts with the languages of your browser and the region of your time zone. You can change both, and list other regions you prefer.
- On a site with a version that suits you better, it takes you there, using the site's own language versions.
- If only another country's site has your language, your setting decides: ask (with a small label on the page), always or never.
- You can show the original, turn it off for a site, or pause it.
- The settings and menus are in English.
- **Alt+Shift+L** (Ctrl+Shift+L on a Mac) switches a page between your language and the original. Browsers let you change it with their other extension shortcuts.

## Which sites

- **Sites with a rule** open in your language right away, or ask first if that means another country's site: ABN AMRO and Rabobank (main pages), AliExpress, amazon.nl, Apple, Booking.com, Etihad, Expedia.nl, Flight Network, GoDaddy, Gotogate, Hostelworld (hostel pages), IKEA, Kayak, KLM, Momondo (flight search), Mytrip, Netflix, Ryanair (main pages and booking), Singapore Airlines, Skyscanner.nl and Trip.com. Apple, Booking.com, Hostelworld, IKEA, Kayak, Netflix, Ryanair and Trip.com cover many countries and languages. Most of the other [rules](rules/) know only the Dutch and English versions so far.
- **On any other site**, it offers the version in your language if the page links to one. The same goes for most pages of the sites above that their rule does not cover.

A site is broken or missing? [Open an issue](https://github.com/gaganpreet/locale-please/issues/new/choose), or [add it yourself](CONTRIBUTING.md#add-a-site).

## What it does not do

- It does not translate pages.
- It cannot add a language that a site does not offer.
- It does not redirect login, account or payment pages.

The [design](docs/design.md) explains how and why.

## Privacy

It collects nothing and makes no network requests of its own. Settings stay in your browser. Nothing from a private window is saved. See the [privacy policy](PRIVACY.md).

It asks for access to all websites, because it has to recognise and redirect pages on any of them. It also asks for cookies (some sites keep the language in one), redirect rules, navigation events, local storage, and scripting, to read which languages a page links to and to put the label on it.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). To report a security problem, see [SECURITY.md](SECURITY.md).

[MIT licence](LICENSE).
