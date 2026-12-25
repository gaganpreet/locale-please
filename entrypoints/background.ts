import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { syncRedirects } from '../src/browser/redirects';
import { trackTabs } from '../src/browser/tracking';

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
    if (reason === 'install') browser.runtime.openOptionsPage();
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
