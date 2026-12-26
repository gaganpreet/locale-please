# Locale Please

Shows a website in the language you prefer, when the site offers it. For Chrome, Firefox and Firefox for Android.

![A Dutch web shop with a small label in the corner: Read in English](assets/label.png)

**Early version.** It is not in any store yet: to try it, [build it yourself](CONTRIBUTING.md#set-up). It has not been tried on Android yet.

## What it does

- It starts with the languages of your browser and the region of your time zone. You can change both, and list other regions you prefer.
- On a site with a version that suits you better, it takes you there, using the site's own language versions.
- If the switch would change the shop you are buying from, your setting decides: ask (with a small label on the page), always or never.
- You can show the original, turn it off for a site, or pause it.

## Which sites

- **Sites with a rule** open in your language right away, or ask first if the shop would change: ABN AMRO and Rabobank (main pages), AliExpress, amazon.nl, Apple, Booking.com, Expedia.nl, GoDaddy, IKEA, Kayak, KLM and Netflix. Most of these [rules](rules/) know only the Dutch and English versions so far.
- **On any other site**, it offers the version in your language if the page links to one.

A site is broken or missing? [Open an issue](https://github.com/gaganpreet/locale-please/issues/new/choose), or [add it yourself](CONTRIBUTING.md#add-a-site).

## What it does not do

- It does not translate pages.
- It cannot add a language that a site does not offer.
- It does not redirect login, account or payment pages.

The [design](docs/design.md) explains how and why.

## Privacy

It collects nothing and makes no network requests of its own. Settings stay in your browser. Nothing from a private window is saved.

It asks for access to all websites, because it has to recognise and redirect pages on any of them. It also asks for cookies (some sites keep the language in one), redirect rules, navigation events, local storage, and scripting, to read which languages a page links to and to put the label on it.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). To report a security problem, see [SECURITY.md](SECURITY.md).

[MIT licence](LICENSE).
