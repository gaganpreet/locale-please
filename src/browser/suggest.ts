// When the label appears, and what its buttons do.
import { browser } from 'wxt/browser';
import { ruleFor, versionAt } from '../core/locate';
import { domainOf, offerFor, remember, take } from './answers';
import { type Label, showLabel } from './label';
import { languageOfVersion, siteName } from './names';
import { syncRedirects } from './redirects';
import { rules } from './rules';
import { load } from './storage';
import { readTab, writeTab } from './tab-state';

export const MARK = '•';

const TYPES = ['once', 'always', 'off', 'undo'] as const;
type Type = (typeof TYPES)[number];
export const isLabelMessage = (type: unknown): type is Type =>
  TYPES.includes(type as Type);

/** Shows what there is to say about a page whose content has just arrived. */
export async function pageReady(tabId: number, url: string): Promise<void> {
  const tab = await readTab(tabId);
  const { taken } = tab;
  if (taken?.tell && (taken.arrived || taken.refused)) {
    taken.tell = false;
    await writeTab(tabId, tab);
    const rule = ruleFor(rules, url);
    const there = rule?.id === taken.rule && versionAt(rule, url) === taken.to;
    if (rule && taken.refused) {
      const text = `${domainOf(rule, url)} sent you back.`;
      showLabel(tabId, { kind: 'done', text });
      return;
    }
    // The tab can have moved on before the page was ready.
    if (there) {
      const { incognito } = await browser.tabs.get(tabId);
      const text = `Opened in ${languageOfVersion(taken.to)}.`;
      showLabel(tabId, { kind: 'done', text, always: !incognito, undo: true });
      return;
    }
  }

  const found = await offerFor(tabId, url);
  const { settings } = await load();
  if (!found || !settings?.suggestions || tab.offered.includes(found.rule.id)) return;
  tab.offered.push(found.rule.id);
  await writeTab(tabId, tab);
  const { incognito } = await browser.tabs.get(tabId);
  showLabel(tabId, {
    kind: 'offer',
    text: `Read in ${languageOfVersion(found.to)}`,
    site: siteName(found.to),
    close: incognito ? 'Close' : `Don't offer this on ${domainOf(found.rule, url)}`,
  });
}

/**
 * Acts on a button of the label and returns what it shows next. The page supplies no
 * address: everything comes from the tab itself and from what was noted about it.
 */
export async function labelAnswer(
  type: Type,
  { id, url, incognito }: { id: number; url: string; incognito: boolean },
): Promise<Label | null> {
  const rule = ruleFor(rules, url);
  if (!rule) return null;
  const tab = await readTab(id);
  const taken = tab.taken?.rule === rule.id ? tab.taken : undefined;
  const badge = (text: string) => browser.action.setBadgeText({ tabId: id, text });

  if (type === 'undo') {
    if (!incognito && (await load()).sites[rule.id]) {
      await remember(rule, undefined, syncRedirects);
    }
    if (taken) {
      delete tab.taken;
      await writeTab(id, tab);
      await browser.tabs.update(id, { url: taken.from });
    } else if (await offerFor(id, url)) {
      await badge(MARK);
    }
    return null;
  }

  const found = await offerFor(id, url);
  if (type === 'once') {
    if (found) await take(id, url, found, true);
    return null;
  }
  // "Always do this" comes after "once", on a page that has nothing left to offer.
  if (incognito || !(found || (type === 'always' && taken))) return null;
  const domain = domainOf(rule, url);
  await remember(rule, type, syncRedirects);
  if (type === 'off') {
    await badge('');
    return { kind: 'done', text: `Won't offer this on ${domain}.`, undo: true };
  }
  const to = found?.to ?? taken?.to ?? '';
  if (found) await take(id, url, found, false);
  const text = `${domain} will open in ${languageOfVersion(to)}.`;
  return { kind: 'done', text, undo: true };
}
