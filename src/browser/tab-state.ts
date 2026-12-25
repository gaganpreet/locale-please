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
}

const key = (tabId: number) => `tab:${tabId}`;

export async function readTab(tabId: number): Promise<TabState> {
  const stored = await browser.storage.session.get(key(tabId));
  return (stored[key(tabId)] as TabState | undefined) ?? { recent: [], aside: [] };
}

export const writeTab = (tabId: number, state: TabState) =>
  browser.storage.session.set({ [key(tabId)]: state });

export const forgetTab = (tabId: number) => browser.storage.session.remove(key(tabId));
