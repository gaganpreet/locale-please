import { defineConfig } from 'wxt';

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
    // For light-dark() in the styles.
    ...(browser === 'chrome' && { minimum_chrome_version: '123' }),
    ...(browser === 'firefox' && {
      browser_specific_settings: {
        gecko: {
          id: 'locale-please@gaganpreet.github.io',
          // The first versions that know data_collection_permissions.
          strict_min_version: '140.0',
          data_collection_permissions: { required: ['none'] },
        },
        gecko_android: { strict_min_version: '142.0' },
      },
    }),
  }),
  // The polyfill calls fetch(), and both target browsers preload modules natively.
  vite: () => ({ build: { modulePreload: { polyfill: false } } }),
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
