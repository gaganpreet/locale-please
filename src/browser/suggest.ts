// When the label appears, and what its buttons do.
import { browser } from 'wxt/browser';
import { samePage, speaks } from '../core/links';
import { ruleFor, versionAt } from '../core/locate';
import { offerFor, placeOf, remember, type Site, siteOf, take } from './answers';
import { hasException } from './exceptions';
import { type Label, showLabel } from './label';
import { readLinks, replacePage } from './links';
import { languageOfVersion, siteName } from './names';
import { back, look } from './page';
import { syncRedirects } from './redirects';
import { rules } from './rules';
import { load } from './storage';
import { readTab, switchedAgain, type TabState, writeTab } from './tab-state';

export const MARK = '•';

const TYPES = ['once', 'always', 'off', 'undo', 'back'] as const;
type Type = (typeof TYPES)[number];
export const isLabelMessage = (type: unknown): type is Type =>
  TYPES.includes(type as Type);

/** Whether the site, or the user on the site, went back from the listed version. */
function wentBack({ came, taken }: TabState, url: string, listed: string): boolean {
  if (samePage(listed, came?.asked)) return true;
  if (!came?.before || samePage(came.before, url)) return false;
  // The site can add to the address that it listed, or change it.
  const path = (address: string) => address.split(/[?#]/, 1)[0]?.replace(/\/$/, '');
  return (
    path(came.before) === path(listed) ||
    (samePage(came.before, taken?.at) && samePage(listed, taken?.address))
  );
}

/** Says that the page is left as the site has it, and how to change that. */
function steppedLabel({ was, to }: NonNullable<TabState['stepped']>): Label {
  const from = was && languageOfVersion(was);
  const language = to && languageOfVersion(to);
  if (to && from === language) {
    // Only the country differs.
    return {
      kind: 'done',
      text: 'Showing the original page.',
      back: `Use the ${siteName(to)}`,
    };
  }
  return {
    kind: 'done',
    text: `Showing the ${from ?? 'original'} page.`,
    back: `Use ${language ?? 'my language'}`,
  };
}

/**
 * Reads what a page lists, if no rule knows the page or if it was opened as a listed
 * version. Opens the other version if the user chose "always" for the site, and then
 * returns true.
 */
async function linksReady(tabId: number, tab: TabState, url: string, site: Site) {
  const { id, rule, links } = site;
  const { languages, link } = await readLinks(tabId, url);
  // Where a rule knows the page, only the page's own language is of interest.
  tab.link = links ? link : { url };
  // From a page that the rule knows, and that the tab never reached.
  if (links) delete tab.stepped;
  const { taken } = tab;
  const other = taken?.was && taken.arrived && samePage(url, taken.at);
  if (other && !samePage(url, taken.address)) {
    // The site opened something else than what it listed.
    if (languages.length && !speaks(languages, taken.to)) {
      taken.arrived = false;
      taken.refused = true;
      delete tab.from;
      if (!taken.tell && !tab.aside.includes(id)) {
        tab.aside.push(id);
        if (samePage(url, taken.from)) {
          tab.stepped = { site: id, was: taken.was, to: taken.to };
        }
      }
    }
  }

  const found = tab.link?.found;
  const { sites } = await load();
  const excepted = rule && (await hasException(tabId, rule));
  if (found && sites[id] === 'always' && !tab.aside.includes(id) && !excepted) {
    // Without asking, nothing that the user typed or searched for may get lost.
    const loses = new URL(url).search !== '' && new URL(found.address).search === '';
    const { was, to, address } = found;
    if (wentBack(tab, url, address)) {
      tab.aside.push(id);
      tab.stepped = { site: id, was, to };
    } else if (!tab.came?.form && !loses) {
      if (switchedAgain(tab, url)) {
        tab.aside.push(id);
        tab.stepped = { site: id, was, to };
      } else {
        tab.taken = { site: id, was, to, address, from: url, tell: false };
        await writeTab(tabId, tab);
        await replacePage(tabId, address);
        return true;
      }
    }
  }
  await writeTab(tabId, tab);
  if (!tab.from) {
    const text = (await offerFor(tabId, url)) ? MARK : '';
    await browser.action.setBadgeText({ tabId, text });
  }
  return false;
}

/** Shows what there is to say about a page whose content has just arrived. */
export async function pageReady(tabId: number, url: string): Promise<void> {
  const site = siteOf(url);
  if (!site) return;
  const tab = await readTab(tabId);
  const { taken } = tab;
  // Only the page itself can tell whether it is the listed version that was taken.
  const listed = taken?.was && taken.arrived && samePage(url, taken.at);
  if ((site.links || listed) && (await linksReady(tabId, tab, url, site))) return;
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

  const { settings } = await load();
  const { stepped } = tab;
  const version = site.rule && versionAt(site.rule, url);
  // The switched page can still be on its way out.
  if (stepped && !(version && version === stepped.to)) {
    delete tab.stepped;
    await writeTab(tabId, tab);
    // The site can have opened yet another version.
    const there = site.links || !stepped.was || version === stepped.was;
    if (there && stepped.site === site.id && settings?.suggestions) {
      showLabel(tabId, steppedLabel(stepped));
      return;
    }
  }

  const found = await offerFor(tabId, url);
  if (!found || !settings?.suggestions || tab.offered.includes(found.site.id)) return;
  tab.offered.push(found.site.id);
  await writeTab(tabId, tab);
  const { incognito } = await browser.tabs.get(tabId);
  showLabel(tabId, {
    kind: 'offer',
    text: `Read in ${languageOfVersion(found.to)}`,
    site: placeOf(found, url)?.replace(/^the /, ''),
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
  if (type === 'back') {
    await back(await look(await browser.tabs.get(id)));
    return null;
  }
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
  if (type === 'always' && tab.aside.includes(site.id)) {
    tab.aside = tab.aside.filter((other) => other !== site.id);
    await writeTab(id, tab);
  }
  if (type === 'off') {
    await badge('');
    return { kind: 'done', text: `Won't offer this on ${site.domain}.`, undo: true };
  }
  const to = found?.to ?? taken?.to ?? '';
  if (found) await take(id, url, found, false);
  const text = `${site.domain} will open in ${languageOfVersion(to)}.`;
  return { kind: 'done', text, undo: true };
}
