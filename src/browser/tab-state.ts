import { browser } from 'wxt/browser';
import type { LinkedVersion } from '../core/links';

export interface TabState {
  /** The address asked for by a navigation that has not arrived yet. */
  asked?: string;
  /** The address of the page in the tab. */
  got?: string;
  /** The address asked for, when the page in the tab is another version of it. */
  from?: string;
  /** Recent switches, to notice one that keeps coming back. */
  recent: { url: string; at: number }[];
  /**
   * What the page lists by itself, on a site without a rule. Without `found`, it has
   * been read and there is nothing for this user.
   */
  link?: { url: string; found?: LinkedVersion };
  /** How the tab came to this page: the address asked for, and the page before. */
  came?: { asked?: string; before?: string; form: boolean };
  /** Ids of the sites for which the extension has stepped aside by itself. */
  aside: string[];
  /** Stepped aside just now, which the page still has to say. */
  stepped?: { site: string; was?: string; to?: string };
  /** Ids of the sites for which a suggestion has been shown. */
  offered: string[];
  /** A suggestion that the user took, now or with "always" on a site without a rule. */
  taken?: {
    /** The id of the site that it was offered on. */
    site: string;
    /** The locale before, if the page itself listed the version on offer. */
    was?: string;
    /** The locale on offer, and its address. */
    to: string;
    address: string;
    /** The address before. */
    from: string;
    /** Whether the offered page has been reached. */
    arrived?: boolean;
    /** Where the tab arrived, if the page itself listed the version on offer. */
    at?: string;
    /** Whether the site opened another version instead. */
    refused?: boolean;
    /** Whether the page has to say what happened. */
    tell: boolean;
  };
}

const REPEAT_MS = 10_000;
const REPEAT_COUNT = 3;

/** Notes a switch, and says whether this address keeps being asked for. */
export function switchedAgain(tab: TabState, asked: string): boolean {
  const now = Date.now();
  const url = asked.split('#', 1)[0] ?? '';
  tab.recent = tab.recent.filter((s) => now - s.at < REPEAT_MS);
  tab.recent.push({ url, at: now });
  return tab.recent.filter((s) => s.url === url).length >= REPEAT_COUNT;
}

const key = (tabId: number) => `tab:${tabId}`;

export async function readTab(tabId: number): Promise<TabState> {
  const stored = await browser.storage.session.get(key(tabId));
  return {
    recent: [],
    aside: [],
    offered: [],
    ...(stored[key(tabId)] as Partial<TabState> | undefined),
  };
}

export const writeTab = (tabId: number, state: TabState) =>
  browser.storage.session.set({ [key(tabId)]: state });

export const forgetTab = (tabId: number) => browser.storage.session.remove(key(tabId));
