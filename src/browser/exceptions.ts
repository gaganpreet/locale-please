// An exception lets one tab see one site as it is. The browser's session rules are
// the only record of them, so they survive the background script being stopped.
import { browser } from 'wxt/browser';
import type { Rule } from '../core/rule';

// Above everything that `compile` produces.
const PRIORITY = 1_000_000;

async function find(tabId: number, rule?: Rule) {
  const all = await browser.declarativeNetRequest.getSessionRules();
  return all.filter(
    ({ condition }) =>
      condition.tabIds?.includes(tabId) &&
      (!rule || condition.requestDomains?.includes(rule.domains[0] ?? '')),
  );
}

export async function hasException(tabId: number, rule: Rule): Promise<boolean> {
  return (await find(tabId, rule)).length > 0;
}

export async function addException(tabId: number, rule: Rule): Promise<void> {
  if (await hasException(tabId, rule)) return;
  const all = await browser.declarativeNetRequest.getSessionRules();
  await browser.declarativeNetRequest.updateSessionRules({
    addRules: [
      {
        id: Math.max(0, ...all.map((r) => r.id)) + 1,
        priority: PRIORITY,
        condition: {
          tabIds: [tabId],
          requestDomains: rule.domains,
          resourceTypes: ['main_frame'],
        },
        action: { type: 'allow' },
      },
    ],
  });
}

/** Without a rule, removes all exceptions of the tab. */
export async function removeExceptions(tabId: number, rule?: Rule): Promise<void> {
  const found = await find(tabId, rule);
  await browser.declarativeNetRequest.updateSessionRules({
    removeRuleIds: found.map((r) => r.id),
  });
}
