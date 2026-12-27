// What the popup and the label on the page can do with a suggestion.
import { browser } from 'wxt/browser';
import { leftToLinks, ruleFor } from '../core/locate';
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
  /** Whether the page's own language links count at this address. */
  links: boolean;
}

export type Suggestion = Offer & {
  site: Site;
  /** The locale of the page, if the page itself lists the version on offer. */
  was?: string;
  /** Whether the locale tells the store. Always so when a rule offers it. */
  store: boolean;
};

export function siteOf(url: string): Site | undefined {
  if (!/^https?:/.test(url)) return undefined;
  const { hostname } = new URL(url);
  const rule = ruleFor(rules, url);
  if (rule) {
    const own = rule.domains.find((d) => hostname === d || hostname.endsWith(`.${d}`));
    const links = leftToLinks(rule, url);
    return { id: rule.id, domain: own ?? hostname, rule, links };
  }
  const domain = hostname.replace(/^www\./, '');
  return domain.includes('.') ? { id: domain, domain, links: true } : undefined;
}

/**
 * Whether this is still the page at `read`. Sites tidy up their address, which only
 * leaves something out. Anything else can be another page, loaded by a script.
 */
export function stillAt(read: string, url: string): boolean {
  const [before, now] = [new URL(read), new URL(url)];
  const had = before.search.slice(1).split('&');
  const has = now.search.slice(1).split('&').filter(Boolean);
  return (
    before.origin + before.pathname === now.origin + now.pathname &&
    has.every((part) => had.includes(part))
  );
}

/** What the page lists. */
export const linkOn = ({ link }: TabState, url: string) =>
  link && stillAt(link.url, url) ? link.found : undefined;

/** Another version of the page in this tab that the user has not agreed to yet. */
export async function findOffer(
  tabId: number,
  url: string,
  tab?: TabState,
): Promise<Suggestion | undefined> {
  const { settings, paused, sites } = await load();
  const site = siteOf(url);
  if (!settings || paused || !site) return undefined;
  const answer = sites[site.id];
  // "Show the original" silences the rule and the page's links alike.
  const excepted = async () => site.rule && (await hasException(tabId, site.rule));
  if (site.links) {
    const state = tab ?? (await readTab(tabId));
    // With "always", a page that is not switched by itself is still worth asking about.
    if (answer === 'off' || (answer && state.aside.includes(site.id))) return undefined;
    if (await excepted()) return undefined;
    const found = linkOn(state, url);
    return found && { ...found, site };
  }
  if (!site.rule || answer || (await excepted())) return undefined;
  const found = offer(site.rule, url, settings);
  return found && { ...found, site, store: true };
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

/** Where the version on offer is: on another address, or the site of its country. */
export type Place = { host: string } | 'country';

/** Undefined when it is in the same place as the page. */
export function placeOf(
  { address, was, store }: Suggestion,
  url: string,
): Place | undefined {
  const { hostname } = new URL(address);
  const elsewhere = hostname !== new URL(url).hostname;
  // A page can list any address, so the user has to see where it leads.
  if (was && elsewhere) return { host: hostname.replace(/^www\./, '') };
  return store ? 'country' : undefined;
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
