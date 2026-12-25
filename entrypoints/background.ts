import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { defaultSettings } from '../src/browser/defaults';
import { syncRedirects } from '../src/browser/redirects';
import { load, save } from '../src/browser/storage';
import { trackTabs } from '../src/browser/tracking';
import { parseSettings } from '../src/core/settings';

/** Makes the extension work right away. The settings page shows what was filled in. */
async function welcome() {
  const settings = parseSettings(defaultSettings());
  if (settings && !(await load()).settings) await save({ settings });
  await browser.runtime.openOptionsPage();
}

export default defineBackground(() => {
  trackTabs();

  browser.storage.local.onChanged.addListener(() => {
    syncRedirects();
  });
  browser.runtime.onStartup.addListener(() => {
    syncRedirects();
  });
  browser.runtime.onInstalled.addListener(({ reason }) => {
    syncRedirects();
    if (reason === 'install') welcome();
  });

  browser.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
    switch ((message as { type?: unknown } | null)?.type) {
      case 'ping':
        sendResponse({ type: 'pong', version: browser.runtime.getManifest().version });
        return;
      // Lets the popup wait for the rules before it loads a page again.
      case 'sync':
        syncRedirects().then(() => sendResponse({ type: 'synced' }));
        return true;
      // Unknown messages get no reply.
    }
  });
});
