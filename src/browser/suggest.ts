// When the label appears, and what its buttons do.
import { browser } from 'wxt/browser';
import { samePage, speaks } from '../core/links';
import { ruleFor, versionAt } from '../core/locate';
import { offerFor, remember, type Suggestion, siteOf, take } from './answers';
import { type Label, showLabel } from './label';
import { readLinks, replacePage } from './links';
import { languageOfVersion, siteName } from './names';
import { syncRedirects } from './redirects';
import { rules } from './rules';
import { load } from './storage';
import { readTab, switchedAgain, type TabState, writeTab } from './tab-state';

export const MARK = '•';

const TYPES = ['once', 'always', 'off', 'undo'] as const;
type Type = (typeof TYPES)[number];
export const isLabelMessage = (type: unknown): type is Type =>
  TYPES.includes(type as Type);

/**
 * Reads what a page lists, on a site without a rule. Opens the other version if the user
 * chose "always" for the site, and then returns true.
 */
async function linksReady(tabId: number, tab: TabState, url: string, id: string) {
  const { languages, link } = await readLinks(tabId, url);
  tab.link = link;
  const { taken, came } = tab;
  if (taken?.was && taken.arrived && taken.tell && !samePage(url, taken.address)) {
    // The site opened something else than what it listed.
    if (languages.length && !speaks(languages, taken.to)) {
      taken.arrived = false;
      taken.refused = true;
      delete tab.from;
    }
  }

  const found = link?.found;
  const { sites } = await load();
  const always = found && sites[id] === 'always' && !tab.aside.includes(id);
  if (always && !came?.form) {
    // Back from that version: the site, or the user on the site, undid the switch.
    const undone =
      samePage(found.address, came?.asked) || samePage(found.address, came?.before);
    if (undone || switchedAgain(tab, url)) {
      tab.aside.push(id);
    } else {
      tab.taken = { site: id, ...found, from: url, tell: false };
      await writeTab(tabId, tab);
      await replacePage(tabId, found.address);
      return true;
    }
  }
  await writeTab(tabId, tab);
  if (!tab.from) {
    const text = (await offerFor(tabId, url)) ? MARK : '';
    await browser.action.setBadgeText({ tabId, text });
  }
  return false;
}

/** What to call the place that has the version on offer. */
function placeOf({ site, to, address }: Suggestion, url: string): string | undefined {
  if (site.rule) return siteName(to);
  // The region that a page names says little, but another address is a fact.
  const { hostname } = new URL(address);
  return hostname === new URL(url).hostname ? undefined : hostname.replace(/^www\./, '');
}

/** Shows what there is to say about a page whose content has just arrived. */
export async function pageReady(tabId: number, url: string): Promise<void> {
  const site = siteOf(url);
  if (!site) return;
  const tab = await readTab(tabId);
  if (!site.rule && (await linksReady(tabId, tab, url, site.id))) return;
  const { taken } = tab;
  if (taken?.tell && (taken.arrived || taken.refused)) {
    taken.tell = false;
    await writeTab(tabId, tab);
    const rule = ruleFor(rules, url);
    const there = taken.was
      ? taken.arrived
      : rule?.id === taken.site && versionAt(rule, url) === taken.to;
    if (taken.refused && (taken.was || rule)) {
      const text = `${siteOf(taken.from)?.domain ?? site.domain} sent you back.`;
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
  if (!found || !settings?.suggestions || tab.offered.includes(found.site.id)) return;
  tab.offered.push(found.site.id);
  await writeTab(tabId, tab);
  const { incognito } = await browser.tabs.get(tabId);
  showLabel(tabId, {
    kind: 'offer',
    text: `Read in ${languageOfVersion(found.to)}`,
    site: placeOf(found, url),
    close: incognito ? 'Close' : `Don't offer this on ${found.site.domain}`,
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
  const here = siteOf(url);
  if (!here) return null;
  const tab = await readTab(id);
  // What the page listed can be on another domain than the page.
  const taken =
    tab.taken?.site === here.id || (tab.taken?.was && tab.from) ? tab.taken : undefined;
  const found = await offerFor(id, url);
  const site = found?.site ?? (taken && siteOf(taken.from)) ?? here;
  const badge = (text: string) => browser.action.setBadgeText({ tabId: id, text });

  if (type === 'undo') {
    if (!incognito && (await load()).sites[site.id]) {
      await remember(site.id, undefined, syncRedirects);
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

  if (type === 'once') {
    if (found) await take(id, url, found, true);
    return null;
  }
  // "Always do this" comes after "once", on a page that has nothing left to offer.
  if (incognito || !(found || (type === 'always' && taken))) return null;
  await remember(site.id, type, syncRedirects);
  if (type === 'off') {
    await badge('');
    return { kind: 'done', text: `Won't offer this on ${site.domain}.`, undo: true };
  }
  const to = found?.to ?? taken?.to ?? '';
  if (found) await take(id, url, found, false);
  const text = `${site.domain} will open in ${languageOfVersion(to)}.`;
  return { kind: 'done', text, undo: true };
}
