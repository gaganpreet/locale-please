// Reads the language versions that a page lists, on sites without a rule.
import { browser } from 'wxt/browser';
import { languagesOf, linkedVersion, type PageHead } from '../core/links';
import { load } from './storage';
import type { TabState } from './tab-state';

/** Runs in the page, so it can use nothing from outside of it. */
function readHead(): PageHead {
  const found = document.head?.querySelectorAll<HTMLLinkElement>(
    'link[rel~="alternate" i][hreflang][href]',
  );
  return {
    lang: document.documentElement.lang,
    // Large sites list a few hundred. More than this is not a list of languages.
    links: [...(found ?? [])]
      .slice(0, 1000)
      .map(({ hreflang, href }) => ({ lang: hreflang, address: href })),
  };
}

/** What the page in the tab lists for this user. */
export async function readLinks(
  tabId: number,
  url: string,
): Promise<{ languages: string[]; link: TabState['link'] }> {
  const nothing = { languages: [], link: { url } };
  const { settings, paused } = await load();
  if (!settings || paused) return nothing;
  try {
    const [read] = await browser.scripting.executeScript({
      target: { tabId },
      func: readHead,
      injectImmediately: true,
    });
    const head = read?.result;
    if (!head) return nothing;
    const found = linkedVersion(head, url, settings);
    return { languages: languagesOf(head, url), link: { url, ...(found && { found }) } };
  } catch {
    // A page that the browser keeps to itself, or a tab that has moved on.
    return nothing;
  }
}

/** Opens another version in place of this one, so that the Back button skips it. */
export async function replacePage(tabId: number, address: string): Promise<void> {
  await browser.scripting.executeScript({
    target: { tabId },
    func: (to: string) => location.replace(to),
    args: [address],
    injectImmediately: true,
  });
}
