// What the popup and the label on the page can do with a suggestion.
import { browser } from 'wxt/browser';
import { ruleFor } from '../core/locate';
import { type Offer, offer } from '../core/offer';
import type { Rule } from '../core/rule';
import type { Answer } from '../core/settings';
import { hasException } from './exceptions';
import { rules } from './rules';
import { load, save } from './storage';
import { readTab, writeTab } from './tab-state';

export type Suggestion = Offer & { rule: Rule };

/** Another version of the page in this tab that the user has not agreed to yet. */
export async function findOffer(
  tabId: number,
  url: string,
): Promise<Suggestion | undefined> {
  const { settings, paused, sites } = await load();
  const rule = ruleFor(rules, url);
  if (!settings || paused || !rule || sites[rule.id]) return undefined;
  if (await hasException(tabId, rule)) return undefined;
  const found = offer(rule, url, settings);
  return found && { ...found, rule };
}

/** What there is to ask the user, unless they said never to ask. */
export async function offerFor(tabId: number, url: string) {
  const { settings } = await load();
  return settings?.storeChange === 'never' ? undefined : findOffer(tabId, url);
}

/** The domain of the rule that this address is on. */
export function domainOf(rule: Rule, url: string): string {
  const { hostname } = new URL(url);
  const own = rule.domains.find((d) => hostname === d || hostname.endsWith(`.${d}`));
  return own ?? rule.domains[0] ?? hostname;
}

/** Saves or forgets the answer for a site. `sync` brings the redirect rules up to date. */
export async function remember(
  rule: Rule,
  answer: Answer | undefined,
  sync: () => Promise<unknown>,
): Promise<void> {
  const { sites } = await load();
  if (answer) sites[rule.id] = answer;
  else delete sites[rule.id];
  await save({ sites });
  await sync();
}

/** Opens what was offered. With `tell`, the new page says what happened. */
export async function take(
  tabId: number,
  url: string,
  { rule, to, address }: Suggestion,
  tell: boolean,
): Promise<void> {
  const tab = await readTab(tabId);
  tab.taken = { rule: rule.id, to, address, from: url, tell };
  await writeTab(tabId, tab);
  await browser.tabs.update(tabId, { url: address });
}
