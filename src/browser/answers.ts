// What the popup and the label on the page can do with a suggestion.
import { browser } from 'wxt/browser';
import { ruleFor } from '../core/locate';
import { type Offer, offer } from '../core/offer';
import type { Rule } from '../core/rule';
import type { Answer } from '../core/settings';
import { hasException } from './exceptions';
import { rules } from './rules';
import { load, save } from './storage';
import { readTab, type TabState, writeTab } from './tab-state';

/** What an answer is about: the sites of a rule, or a host name. */
export interface Site {
  /** The id of the rule, or the host name. Only a host name has a dot. */
  id: string;
  domain: string;
  rule?: Rule;
}

export type Suggestion = Offer & {
  site: Site;
  /** The locale of the page, if the page itself lists the version on offer. */
  was?: string;
};

export function siteOf(url: string): Site | undefined {
  if (!/^https?:/.test(url)) return undefined;
  const { hostname } = new URL(url);
  const rule = ruleFor(rules, url);
  if (rule) {
    const own = rule.domains.find((d) => hostname === d || hostname.endsWith(`.${d}`));
    return { id: rule.id, domain: own ?? hostname, rule };
  }
  const domain = hostname.replace(/^www\./, '');
  return domain.includes('.') ? { id: domain, domain } : undefined;
}

const pathOf = (url: string) => url.split(/[?#]/, 1)[0];

/** What the page lists. Sites change the query or fragment without another page. */
export const linkOn = ({ link }: TabState, url: string) =>
  link && pathOf(link.url) === pathOf(url) ? link.found : undefined;

/** Another version of the page in this tab that the user has not agreed to yet. */
export async function findOffer(
  tabId: number,
  url: string,
  tab?: TabState,
): Promise<Suggestion | undefined> {
  const { settings, paused, sites } = await load();
  const site = siteOf(url);
  if (!settings || paused || !site || sites[site.id]) return undefined;
  if (!site.rule) {
    const found = linkOn(tab ?? (await readTab(tabId)), url);
    return found && { ...found, site };
  }
  if (await hasException(tabId, site.rule)) return undefined;
  const found = offer(site.rule, url, settings);
  return found && { ...found, site };
}

/** What there is to ask the user, unless they said never to ask. */
export async function offerFor(tabId: number, url: string) {
  const { settings } = await load();
  return settings?.storeChange === 'never' ? undefined : findOffer(tabId, url);
}

/** Saves or forgets the answer for a site. `sync` brings the redirect rules up to date. */
export async function remember(
  id: string,
  answer: Answer | undefined,
  sync: () => Promise<unknown>,
): Promise<void> {
  const { sites } = await load();
  if (answer) sites[id] = answer;
  else delete sites[id];
  await save({ sites });
  await sync();
}

/** Opens what was offered. With `tell`, the new page says what happened. */
export async function take(
  tabId: number,
  url: string,
  { site, to, address, was }: Suggestion,
  tell: boolean,
): Promise<void> {
  const tab = await readTab(tabId);
  tab.taken = { site: site.id, was, to, address, from: url, tell };
  await writeTab(tabId, tab);
  await browser.tabs.update(tabId, { url: address });
}
