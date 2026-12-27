import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'wxt';

const FLAGS = 'node_modules/country-flag-icons';

export default defineConfig({
  imports: false,
  manifest: ({ browser }) => ({
    name: 'Locale Please',
    permissions: [
      'declarativeNetRequestWithHostAccess',
      'storage',
      'cookies',
      'webNavigation',
      'scripting',
    ],
    host_permissions: ['*://*/*'],
    commands: {
      switch: {
        // Ctrl+Shift+L belongs to Bitwarden. On a Mac, Alt types characters.
        suggested_key: { default: 'Alt+Shift+L', mac: 'MacCtrl+Shift+L' },
        description: 'Switch between your language and the original',
      },
      // Opens the popup. Without a key until the user picks one.
      _execute_action: {},
    },
    // The first versions that tell the time zones of a region, for the home of a new user.
    ...(browser === 'chrome' && { minimum_chrome_version: '130' }),
    ...(browser === 'firefox' && {
      browser_specific_settings: {
        gecko: {
          id: 'locale-please@gaganpreet.github.io',
          strict_min_version: '153.0',
          data_collection_permissions: { required: ['none'] },
        },
        gecko_android: { strict_min_version: '153.0' },
      },
    }),
  }),
  // The polyfill calls fetch(), and both target browsers preload modules natively.
  vite: () => ({ build: { modulePreload: { polyfill: false } } }),
  hooks: {
    // Images, because fonts draw flags differently or not at all.
    'build:publicAssets': (_, files) => {
      const add = (from: string, to: string) =>
        files.push({ absoluteSrc: resolve(FLAGS, from), relativeDest: `flags/${to}` });
      add('LICENSE', 'LICENSE');
      for (const name of readdirSync(resolve(FLAGS, '3x2'))) {
        if (/^[A-Z]{2}\.svg$/.test(name)) add(`3x2/${name}`, name);
      }
    },
  },
  zip: {
    // An allowlist, because by default the source ZIP holds the whole folder.
    includeSources: [
      'LICENSE',
      'SOURCE_CODE_REVIEW.md',
      'package.json',
      'pnpm-lock.yaml',
      'pnpm-workspace.yaml',
      'tsconfig.json',
      'wxt.config.ts',
      'entrypoints/**',
      'public/**',
      'rules/**',
      'src/**',
    ],
  },
});
