// Follows what each tab asks for and gets, shows that on the toolbar button, and steps
// aside when the site or the user does not want a switch.
import { type Browser, browser } from 'wxt/browser';
import { samePage } from '../core/links';
import { ruleFor, versionAt } from '../core/locate';
import type { Rule } from '../core/rule';
import { offerFor, siteOf } from './answers';
import { applyCookie, forgetPrivateCookies, switchedByCookie } from './cookies';
import { addException, hasException, removeExceptions } from './exceptions';
import { showLabel } from './label';
import { look, toggle } from './page';
import { queue } from './queue';
import { rules } from './rules';
import { load } from './storage';
import { isLabelMessage, labelAnswer, MARK, pageReady } from './suggest';
import { forgetTab, readTab, switchedAgain, writeTab } from './tab-state';

// A redirect loop, as Chromium names it and as Firefox numbers it (NS_ERROR_REDIRECT_LOOP).
const LOOP_ERRORS = ['net::ERR_TOO_MANY_REDIRECTS', 'Error code 2152398879'];

/** The rule for this address, unless redirects are off for it. */
async function activeRule(url: string): Promise<Rule | undefined> {
  const { settings, paused, sites } = await load();
  const rule = ruleFor(rules, url);
  return settings && !paused && rule && sites[rule.id] !== 'off' ? rule : undefined;
}

/** The version that the tab was switched to, if it was switched. */
function switchedTo(rule: Rule, asked: string, got: string): string | undefined {
  if (ruleFor(rules, asked) !== rule) return undefined;
  const from = versionAt(rule, asked);
  const to = versionAt(rule, got);
  // An address without a version, such as the bare home page, is sent on by the site.
  return from !== undefined && from !== to ? to : undefined;
}

const languageCode = (version: string | undefined) =>
  version ? new Intl.Locale(version).language.toUpperCase() : '';

/** Opens the address as the site has it. Once per tab and site, so it cannot loop. */
async function stepAside(tabId: number, rule: Rule, address: string) {
  if (await hasException(tabId, rule)) return false;
  await addException(tabId, rule);
  await browser.tabs.update(tabId, { url: address });
  return true;
}

async function arrived(
  tabId: number,
  url: string,
  transition: string,
  isLatest: () => boolean,
) {
  const tab = await readTab(tabId);
  const { asked, got: before, from: switchedFrom } = tab;
  const pending = tab.taken?.arrived || tab.taken?.refused ? undefined : tab.taken;
  delete tab.asked;
  delete tab.from;
  delete tab.link;
  // Where a rule knows the page there is nothing to read, also if the address changes.
  if (siteOf(url)?.links === false) tab.link = { url };
  tab.got = url;
  tab.came = { asked, before, form: transition === 'form_submit' };
  let badge = '';

  const rule = await activeRule(url);
  const version = asked && rule ? switchedTo(rule, asked, url) : undefined;
  if (pending && samePage(asked, pending.address)) {
    // The user's own choice. If the site sends the tab elsewhere, leave it at that.
    if (pending.was) {
      // Only the page itself can tell its language, once it is there: see `pageReady`.
      pending.arrived = true;
      pending.at = url;
      tab.from = pending.from;
      badge = languageCode(pending.to);
    } else if (rule && versionAt(rule, url) === pending.to) {
      pending.arrived = true;
      tab.from = pending.from;
      badge = languageCode(pending.to);
    } else if (rule?.id === pending.site) {
      pending.refused = true;
    }
  } else if (switchedFrom && samePage(before, url) && samePage(asked, url)) {
    // A reload of a switched page.
    const listed = tab.taken?.was && tab.taken.from === switchedFrom;
    const version = listed ? tab.taken?.to : rule && versionAt(rule, url);
    if (version) tab.from = switchedFrom;
    badge = languageCode(version);
  } else if (asked && rule && version) {
    // Back where the tab was: the site, or the user on the site, undid the switch.
    const undone = samePage(before, url);
    // Asking again for the address in the tab is a reload, which is the user's own
    // doing. Firefox does not always call it one.
    const again = !samePage(before, asked) && switchedAgain(tab, asked);

    if ((undone || again) && (await stepAside(tabId, rule, asked))) {
      tab.stepped = { site: rule.id, was: versionAt(rule, asked), to: version };
    } else {
      tab.from = asked;
      badge = languageCode(version);
    }
  }

  // Loading the result of a form again would send the form twice. That page can also be
  // the next one, already on its way.
  const mayReload = () => transition !== 'form_submit' && isLatest();
  const byCookie = rule && (await applyCookie(tabId, url, rule, mayReload));
  if (byCookie) badge = languageCode(byCookie);

  // A suggestion that was taken, and then not followed.
  if (pending && !pending.arrived && !pending.refused) delete tab.taken;
  // What a page without a rule offers is known when its content is there.
  if (rule && (await offerFor(tabId, url))) badge = MARK;

  await writeTab(tabId, tab);
  await browser.action.setBadgeText({ tabId, text: badge });
}

/** The address changed without loading a page. */
async function moved(tabId: number, url: string) {
  const tab = await readTab(tabId);
  const path = (address: string) => address.split(/[?#]/, 1)[0];
  if (tab.from && tab.got && path(tab.got) !== path(url)) {
    // The address asked for was that of another page.
    delete tab.from;
  }
  if (await offerFor(tabId, url)) {
    await browser.action.setBadgeText({ tabId, text: MARK });
  } else if (!tab.from && !(await switchedByCookie(tabId, url))) {
    await browser.action.setBadgeText({ tabId, text: '' });
  }
  tab.got = url;
  await writeTab(tabId, tab);
}

async function looped(tabId: number, url: string) {
  const rule = await activeRule(url);
  if (!rule) return;
  const tab = await readTab(tabId);
  const asked = tab.asked ?? url;
  // Firefox shows an error page next, which must not count as arriving.
  delete tab.asked;
  delete tab.from;
  if (await stepAside(tabId, rule, asked)) {
    tab.stepped = { site: rule.id, was: versionAt(rule, asked) };
  }
  await writeTab(tabId, tab);
}

async function asks(tabId: number, url: string) {
  await writeTab(tabId, { ...(await readTab(tabId)), asked: url });
}

/** Puts the mark on the tabs that have an offer, and only on those. */
async function markTabs() {
  for (const { id, url } of await browser.tabs.query({})) {
    if (id === undefined || !url) continue;
    const marked = (await browser.action.getBadgeText({ tabId: id })) === MARK;
    const offered = (await offerFor(id, url)) !== undefined;
    if (marked === offered) continue;
    await browser.action
      .setBadgeText({ tabId: id, text: offered ? MARK : '' })
      // The tab may be closed by now.
      .catch(() => {});
  }
}

/** The keyboard shortcut. Says so if it can do nothing, as a key gives no other sign. */
async function switchPage(tab: Browser.tabs.Tab | undefined) {
  const view = await look(tab);
  if (!view.site || (await toggle(view))) return;
  let text = 'No other language to offer here.';
  if (view.paused) text = 'Paused on every site.';
  else if (view.answer === 'off') text = `Turned off on ${view.site.domain}.`;
  showLabel(view.tabId, { kind: 'done', text });
}

/** A page that the user sees: not a frame, and not loaded ahead of time. */
function isPage(details: { frameId: number; documentLifecycle?: string }) {
  return details.frameId === 0 && details.documentLifecycle !== 'prerender';
}

export function trackTabs() {
  const inOrder = queue();
  const { webNavigation } = browser;
  // Counted as it happens, and not in order: how often each tab started to load a page.
  const starts = new Map<number, number>();

  webNavigation.onBeforeNavigate.addListener((details) => {
    if (!isPage(details)) return;
    starts.set(details.tabId, (starts.get(details.tabId) ?? 0) + 1);
    inOrder(() => asks(details.tabId, details.url));
  });
  webNavigation.onCommitted.addListener((details) => {
    if (!isPage(details)) return;
    const { tabId, url, transitionType } = details;
    const start = starts.get(tabId);
    const isLatest = () => starts.get(tabId) === start;
    inOrder(() => arrived(tabId, url, transitionType, isLatest));
  });
  webNavigation.onDOMContentLoaded.addListener((details) => {
    if (!isPage(details)) return;
    inOrder(() => pageReady(details.tabId, details.url));
  });
  // The buttons of the label. Only a page itself has one, not its frames.
  browser.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
    const type = (message as { type?: unknown } | null)?.type;
    const { id, url, incognito } = sender.tab ?? {};
    if (!isLabelMessage(type) || sender.frameId !== 0) return;
    if (id === undefined || url === undefined) return;
    inOrder(() => labelAnswer(type, { id, url, incognito: incognito === true })).then(
      (label) => sendResponse(label ?? null),
    );
    return true;
  });
  // Firefox for Android has no shortcuts.
  browser.commands?.onCommand.addListener((command, tab) => {
    if (command === 'switch') inOrder(() => switchPage(tab));
  });
  // Sites that change the address without loading a page.
  webNavigation.onHistoryStateUpdated.addListener((details) => {
    if (!isPage(details)) return;
    inOrder(() => moved(details.tabId, details.url));
  });
  webNavigation.onErrorOccurred.addListener(
    (details: Browser.webNavigation.WebNavigationFramedErrorCallbackDetails) => {
      if (!isPage(details) || !LOOP_ERRORS.includes(details.error)) return;
      inOrder(() => looped(details.tabId, details.url));
    },
  );
  browser.storage.local.onChanged.addListener(() => {
    inOrder(markTabs);
  });
  browser.tabs.onRemoved.addListener((tabId) => {
    starts.delete(tabId);
    inOrder(async () => {
      await removeExceptions(tabId);
      await forgetTab(tabId);
      await forgetPrivateCookies();
    });
  });
}
