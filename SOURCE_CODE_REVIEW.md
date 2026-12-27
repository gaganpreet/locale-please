# Building from source

Locale Please is written in TypeScript and built with WXT, which uses Vite.

Needed: Linux or macOS, and Node.js 24. It is made on Ubuntu 24.04 (x86-64). Corepack, which comes with Node.js 24, gives you the exact pnpm version that `package.json` names:

    corepack enable
    pnpm install --frozen-lockfile
    pnpm build:firefox

The extension is then in `.output/firefox-mv3`, with the same files as the uploaded one.

## Trying it

1. After installing, the settings page opens. Choose English as the language and the Netherlands as the country.
2. Open <https://www.ikea.com/nl/nl/>. It opens in English.
3. Open <https://www.apple.com/nl/iphone/>. A small label in the bottom left corner offers English.

No account is needed.
