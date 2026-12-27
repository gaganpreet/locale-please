// What can be said and done about the page in a tab.
import { type Browser, browser } from 'wxt/browser';
import { versionAt } from '../core/locate';
import { findOffer, linkOn, siteOf, stillAt, take } from './answers';
import { cookieState, loadAgain, redoCookie, restoreCookie } from './cookies';
import { addException, hasException, removeExceptions } from './exceptions';
import { readLinks } from './links';
import { load } from './storage';
import { readTab, writeTab } from './tab-state';

/** Everything the popup and the shortcut act on, about one tab. */
export async function look(tab: Browser.tabs.Tab | undefined) {
  const tabId = tab?.id ?? -1;
  const url = tab?.url ?? '';
  const { settings, paused, sites } = await load();
  const state = await readTab(tabId);
  const { from, got, taken } = state;
  const here = siteOf(url);
  if (here?.links && !state.link) {
    // The page was there before the extension, or came back with the Back button.
    // Not saved: the background may be writing about this tab at the same time.
    state.link = (await readLinks(tabId, url)).link;
  }
  // Switched to a version that the page before listed, which can be on another domain.
  const linked = from && taken?.was && taken.from === from ? taken : undefined;
  const site = linked ? siteOf(linked.from) : here;
  const rule = site?.rule;
  const answer = site && sites[site.id];
  const link = here?.links ? linkOn(state, url) : undefined;
  const excepted =
    (rule !== undefined && (await hasException(tabId, rule))) ||
    (answer === 'always' && link !== undefined && state.aside.includes(site?.id ?? ''));
  const redirecting = settings && !paused && rule && answer !== 'off' && !excepted;
  const was = redirecting && from ? versionAt(rule, from) : undefined;
  const is = redirecting && got ? versionAt(rule, got) : undefined;
  const moved = from && was && is && was !== is ? { from, was, is } : undefined;
  const cookie = redirecting ? await cookieState(tabId, url) : undefined;
  const switched =
    linked?.was && !paused && answer !== 'off'
      ? { from: linked.from, was: linked.was, is: linked.to }
      : (moved ?? (cookie?.switched && { from: url, ...cookie.switched }));
  // Switched because the user took a suggestion.
  const once = linked ?? (moved && taken?.site === rule?.id && taken?.from === from);
  const offered = url ? await findOffer(tabId, url, state) : undefined;
  // Taken before, but the site opened this page instead.
  const refused = offered && taken?.refused && taken.site === site?.id;
  const isPrivate = tab?.incognito === true;
  return {
    tabId,
    url,
    settings,
    paused,
    site,
    rule,
    link,
    // Firefox does not tell the address of its own pages.
    stale: url !== '' && state.link !== undefined && !stillAt(state.link.url, url),
    answer,
    excepted,
    switched,
    listed: linked !== undefined,
    cookie,
    once,
    offered,
    refused,
    isPrivate,
  };
}

export type View = Awaited<ReturnType<typeof look>>;
/** Notes whether the extension keeps out of a site in this tab. */
export async function setAside(tabId: number, id: string, on: boolean) {
  const tab = await readTab(tabId);
  const others = tab.aside.filter((other) => other !== id);
  await writeTab(tabId, { ...tab, aside: on ? [...others, id] : others });
}

/** Opens the page as the site had it, and keeps out of the site in this tab. */
export async function original({ tabId, url, site, rule, switched, cookie }: View) {
  if (!site || !switched) return;
  if (cookie?.switched) {
    await restoreCookie(tabId, url);
    await loadAgain(tabId);
    return;
  }
  if (rule) await addException(tabId, rule);
  else await setAside(tabId, site.id, true);
  await browser.tabs.update(tabId, { url: switched.from });
}

/** The user's language again, after `original`. */
export async function back({ tabId, url, site, rule, link, cookie }: View) {
  if (!site) return;
  if (cookie?.undone) {
    await redoCookie(tabId, url);
    await loadAgain(tabId);
    return;
  }
  // The extension may step aside again, or a site that loops would show an error.
  await setAside(tabId, site.id, false);
  if (rule) await removeExceptions(tabId, rule);
  if (site.links) {
    if (link) await take(tabId, url, { ...link, site }, false);
    else if (rule) await browser.tabs.reload(tabId);
    return;
  }
  // Without a redirect for this site, the user has just answered the question.
  const offered = await findOffer(tabId, url);
  if (offered) await take(tabId, url, offered, false);
  else await browser.tabs.reload(tabId);
}

/** Goes to the other language: that of the user, or that of the original page. */
export async function toggle(view: View): Promise<boolean> {
  const { tabId, url, paused, answer, excepted, switched, cookie, offered } = view;
  if (paused || answer === 'off') return false;
  if (excepted || cookie?.undone) await back(view);
  else if (switched) await original(view);
  else if (offered) await take(tabId, url, offered, true);
  else return false;
  return true;
}
