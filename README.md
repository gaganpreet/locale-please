# Locale Please

**Early version.** It switches the sites in [rules/](rules/), which keep their language in the address or in a cookie. On other sites, it offers the version in your language if the page links to one. It is not in any store yet: to try it, [build it yourself](CONTRIBUTING.md#set-up). What is still missing is in the [milestones](https://github.com/gaganpreet/locale-please/milestones).

The goal is a browser extension that shows a website in the language you prefer, when the site offers it. It is meant for Chrome, Firefox and Firefox for Android.

## What it is meant to do

- It starts with the languages of your browser and the region of your time zone. You can change both, and list other regions you prefer.
- On a site with a version that suits you better, it takes you there, using the site's own language versions.
- If the switch would change the shop you are buying from, your setting decides: ask (with a small label on the page), always or never.
- You can show the original, turn it off for a site, or pause it.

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
