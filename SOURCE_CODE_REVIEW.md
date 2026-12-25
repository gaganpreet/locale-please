# Building from source

Locale Please is written in TypeScript and built with WXT, which uses Vite.

Needed: Node.js 24 and pnpm 11 (the exact version is in `packageManager` in `package.json`).

    pnpm install --frozen-lockfile
    pnpm build:firefox

The extension is then in `.output/firefox-mv3`.
