# Contributing

This is a side project with one maintainer, so replies can take a while.

Read the [design](docs/design.md) first. Open an issue before a large change. For a site that is missing or broken, the issue forms are enough.

## Set up

You need Node.js 24 and pnpm. `corepack enable` gives you the pnpm version named in `package.json`.

    pnpm install --frozen-lockfile
    pnpm build

Then load the extension:

- Chrome: open `chrome://extensions`, turn on Developer mode, "Load unpacked", pick `.output/chrome-mv3`.
- Firefox: open `about:debugging#/runtime/this-firefox`, "Load Temporary Add-on", pick `.output/firefox-mv3/manifest.json`.

To try the build of a pull request, open its CI run on GitHub and download the Chrome or Firefox ZIP under "Artifacts" (you need to be signed in). Unpack it, then load the folder as above. Read the changes first: the build runs with access to every site you visit.

## Add a site

1. Add `rules/<id>.json`. The `id` in the file is the file name. Never change it later: the answers of users are stored under it. The [design](docs/design.md#finding-the-versions) explains the format, and `rules/klm.json` is a short one to copy.
2. Give it `examples`, which are run as tests. A `cookie` switch cannot have any. List only versions that you have seen on the site.
3. A rule that sets a cookie or crosses to another domain also goes in `rules/approved.json`. Say so in the pull request.
4. Run `pnpm test` and `pnpm build`, and try it on the real site.
5. Add the site to the list in the README.

## Checks

The browser tests use their own copies of Chrome and Firefox. Download them once:

    pnpm exec puppeteer browsers install chrome
    pnpm exec puppeteer browsers install firefox

CI runs these on every pull request. They need a `pnpm build` first, `check:sources` needs `git` and `unzip`, and the browser tests need `openssl`:

    pnpm typecheck
    pnpm lint
    pnpm test
    pnpm check:firefox
    pnpm check:sources
    pnpm zip
    BROWSER=chromium pnpm test:browser
    BROWSER=firefox pnpm test:browser

## Rules for changes

- Branch from `main` and open a pull request.
- `src/core` is pure logic: no browser APIs, no WXT, and no country or language by name. Keep it flat, without subfolders.
- What users have stored must keep working. A new setting is optional and has a default.
- A new dependency needs a reason in the pull request. New versions are accepted only after 7 days, and dependency install scripts are blocked.
- Only GitHub's own Actions are allowed. They are pinned to a full commit, with the version in a comment.
- Documentation: one file per reader. README and `PRIVACY.md` for users, this file for contributors, `docs/design.md` for how it works, `docs/releasing.md` for the maintainer. Update the existing file before adding one. Plans belong in GitHub issues.
- Never put personal data in addresses, examples or test files.
