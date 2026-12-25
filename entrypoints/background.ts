import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';

export default defineBackground(() => {
  browser.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
    // Unknown messages get no reply.
    if ((message as { type?: unknown } | null)?.type !== 'ping') return;
    sendResponse({ type: 'pong', version: browser.runtime.getManifest().version });
  });
});
