import { browser } from 'wxt/browser';

export interface TabState {
  /** The address asked for by a navigation that has not arrived yet. */
  asked?: string;
  /** The address of the page in the tab. */
  got?: string;
  /** The address asked for, when the page in the tab is another version of it. */
  from?: string;
  /** Recent switches, to notice one that keeps coming back. */
  recent: { url: string; at: number }[];
  /** Ids of the rules for which the extension has stepped aside by itself. */
  aside: string[];
  /** Ids of the rules for which a suggestion has been shown. */
  offered: string[];
  /** A suggestion that the user took. */
  taken?: {
    rule: string;
    /** The locale on offer, and its address. */
    to: string;
    address: string;
    /** The address before. */
    from: string;
    /** Whether the offered page has been reached. */
    arrived?: boolean;
    /** Whether the site opened another version instead. */
    refused?: boolean;
    /** Whether the page has to say what happened. */
    tell: boolean;
  };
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
