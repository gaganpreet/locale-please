// Sites that keep the language in a cookie: it is changed once, in the cookie store of the
// tab, and the page is loaded again.
import { type Browser, browser } from 'wxt/browser';
import { isPrivatePage } from '../core/compile';
import { cookieValue, readValue, versionOf, writeValue } from '../core/cookie';
import { ruleFor } from '../core/locate';
import type { CookieSwitch, Rule } from '../core/rule';
import { rules } from './rules';
import { load } from './storage';

const YEAR = 365 * 24 * 60 * 60;
const PREFIX = 'cookie:';

/** What was done for one site in one cookie store, kept until the browser closes. */
interface Memory {
  /** The languages it was decided for. Other languages are decided anew. */
  languages: string;
  /** The values before and after a switch. Without `from`, there was no cookie. */
  from?: string;
  to?: string;
  /** The user went back to the original. */
  undone?: boolean;
  incognito: boolean;
}

/** The cookie switch of the rule for this page, with all that is needed to use it. */
async function findIn(storeId: string, url: string, rule: Rule) {
  const { hostname } = new URL(url);
  const sw = rule.switches.find((s): s is CookieSwitch => {
    if (s.type !== 'cookie') return false;
    const domain = s.domain.replace(/^\./, '');
    return hostname === domain || hostname.endsWith(`.${domain}`);
  });
  if (!sw) return undefined;
  const key = `${PREFIX}${rule.id}:${storeId}`;
  const stored = await browser.storage.session.get(key);
  const cookie = await browser.cookies.get({ url, name: sw.name, storeId });
  return {
    sw,
    url,
    storeId,
    key,
    memory: stored[key] as Memory | undefined,
    cookie: cookie ?? undefined,
  };
}

/** As `findIn`, for the cookie store of a tab. */
async function find(tabId: number, url: string, rule: Rule) {
  const stores = await browser.cookies.getAllCookieStores();
  const storeId = stores.find((store) => store.tabIds.includes(tabId))?.id;
  // The tab may be closed by now.
  return storeId === undefined ? undefined : findIn(storeId, url, rule);
}

type Found = NonNullable<Awaited<ReturnType<typeof find>>>;

const keep = (key: string, memory: Memory) =>
  browser.storage.session.set({ [key]: memory });

/**
 * Loads the page again, past the caches and the service worker of the site. AliExpress
 * would otherwise show its stored copy, still in the old language.
 */
export const loadAgain = (tabId: number) =>
  browser.tabs.reload(tabId, { bypassCache: true });

/** Writes the cookie as the site had it, with a new value. Says whether it was stored. */
async function write({ sw, url, storeId, cookie }: Found, value: string) {
  const { hostname } = new URL(url);
  const at = cookie
    ? {
        ...(!cookie.hostOnly && { domain: cookie.domain }),
        path: cookie.path,
        secure: cookie.secure,
        httpOnly: cookie.httpOnly,
        sameSite: cookie.sameSite,
        expirationDate: cookie.expirationDate,
      }
    : {
        domain: sw.domain,
        path: '/',
        secure: true,
        expirationDate: Math.floor(Date.now() / 1000) + YEAR,
      };
  const host = cookie?.domain.replace(/^\./, '') ?? hostname;
  const address = `https://${host}${at.path}`;
  try {
    await browser.cookies.set({ ...at, url: address, name: sw.name, value, storeId });
  } catch (error) {
    console.warn('The cookie was not stored.', error);
  }
  const stored = await browser.cookies.get({ url, name: sw.name, storeId });
  return stored?.value === value;
}

/** Whether the cookie still holds what it was switched to. */
function holdsSwitch({ sw, memory, cookie }: Found): boolean {
  if (!memory || memory.undone || memory.to === undefined) return false;
  return readValue(sw, cookie?.value) === memory.to;
}

/**
 * Called for every page of a site. Switches at most once, so that a language picked on
 * the site stays, and so that there can be no loop. Returns the locale that the page
 * was switched to, if it was. `mayReload` is asked at the last moment.
 */
export async function applyCookie(
  tabId: number,
  url: string,
  rule: Rule,
  mayReload: () => boolean,
): Promise<string | undefined> {
  const { settings } = await load();
  const found = await find(tabId, url, rule);
  if (!settings || !found) return undefined;
  const { sw, key, memory, cookie } = found;
  const languages = settings.languages.join();
  if (memory?.undone) return undefined;
  if (memory?.languages === languages) {
    return holdsSwitch(found) ? versionOf(sw, memory.to) : undefined;
  }
  const from = readValue(sw, cookie?.value);
  // The site has not set it yet. The next page may have it.
  if (sw.field && from === undefined) return undefined;

  const next = cookieValue(sw, cookie?.value, settings);
  const { incognito } = await browser.tabs.get(tabId);
  const done = next === undefined ? memory : { from, to: readValue(sw, next) };
  // Noted first: whatever happens next, this is not tried again.
  await keep(key, { ...done, languages, incognito });
  if (next === undefined || !(await write(found, next))) return undefined;
  // Loading again would disturb a login or a payment.
  if (!isPrivatePage(url) && mayReload()) {
    await loadAgain(tabId);
  }
  return undefined;
}

async function findFor(tabId: number, url: string) {
  const rule = ruleFor(rules, url);
  return rule && find(tabId, url, rule);
}

export async function switchedByCookie(tabId: number, url: string): Promise<boolean> {
  const found = await findFor(tabId, url);
  return found !== undefined && holdsSwitch(found);
}

/** For the popup: the locale of the page, and that before and after a switch. */
export async function cookieState(tabId: number, url: string) {
  const found = await findFor(tabId, url);
  if (!found) return undefined;
  const { sw, memory, cookie } = found;
  const undone = memory?.undone === true;
  // Not loaded again after the change, so the cookie does not tell what the page shows.
  if (isPrivatePage(url)) return { undone };
  const here = versionOf(sw, readValue(sw, cookie?.value));
  const was = memory?.to === undefined ? undefined : versionOf(sw, memory.from);
  return {
    here,
    switched: holdsSwitch(found) && was && here ? { was, is: here } : undefined,
    undone,
  };
}

async function restore(found: Found | undefined): Promise<void> {
  if (!found?.memory || !holdsSwitch(found)) return;
  const { sw, url, storeId, key, memory, cookie } = found;
  if (memory.from === undefined) {
    await browser.cookies.remove({ url, name: sw.name, storeId });
  } else {
    const value = writeValue(sw, cookie?.value, memory.from);
    if (value !== undefined) await write(found, value);
  }
  await keep(key, { ...memory, undone: true });
}

/** Puts back what the site had, and leaves it that way. */
export const restoreCookie = async (tabId: number, url: string): Promise<void> =>
  restore(await findFor(tabId, url));

/** The same in every cookie store: a private window or a container has its own. */
export async function restoreCookies(rule: Rule, url: string): Promise<void> {
  const start = `${PREFIX}${rule.id}:`;
  for (const key of Object.keys(await browser.storage.session.get(null))) {
    if (!key.startsWith(start)) continue;
    try {
      await restore(await findIn(key.slice(start.length), url, rule));
    } catch (error) {
      // Its last window may be closed.
      console.warn('The cookie was not put back.', error);
    }
  }
}

/** The user's language again, after `restoreCookie`. */
export async function redoCookie(tabId: number, url: string): Promise<void> {
  const found = await findFor(tabId, url);
  if (!found?.memory?.to) return;
  const { sw, key, memory, cookie } = found;
  const value = writeValue(sw, cookie?.value, found.memory.to);
  if (value !== undefined) await write(found, value);
  await keep(key, { ...memory, undone: false });
}

async function forget(which: (key: string, memory: Memory) => boolean) {
  const all: Record<string, unknown> = await browser.storage.session.get(null);
  const keys = Object.entries(all)
    .filter(([key, value]) => key.startsWith(PREFIX) && which(key, value as Memory))
    .map(([key]) => key);
  await browser.storage.session.remove(keys);
}

/** Lets a site be switched again, after it was turned on. */
export const forgetCookies = (rule: Rule) =>
  forget((key) => key.startsWith(`${PREFIX}${rule.id}:`));

/** The next private window starts with an empty cookie store, so also without memory. */
export async function forgetPrivateCookies(): Promise<void> {
  const tabs: Browser.tabs.Tab[] = await browser.tabs.query({});
  if (!tabs.some((tab) => tab.incognito)) await forget((_, memory) => memory.incognito);
}
