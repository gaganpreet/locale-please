// Follows what each tab asks for and gets, shows that on the toolbar button, and steps
// aside when the site or the user does not want a switch.
import { type Browser, browser } from 'wxt/browser';
import { ruleFor, versionAt } from '../core/locate';
import type { Rule } from '../core/rule';
import { addException, removeExceptions } from './exceptions';
import { queue } from './queue';
import { rules } from './rules';
import { load } from './storage';
import { forgetTab, readTab, type TabState, writeTab } from './tab-state';

const REPEAT_MS = 10_000;
const REPEAT_COUNT = 3;
// A redirect loop, as Chromium names it and as Firefox numbers it (NS_ERROR_REDIRECT_LOOP).
const LOOP_ERRORS = ['net::ERR_TOO_MANY_REDIRECTS', 'Error code 2152398879'];

const withoutFragment = (url: string) => url.split('#', 1)[0] ?? '';
const samePage = (a: string | undefined, b: string) =>
  a !== undefined && withoutFragment(a) === withoutFragment(b);

/** The rule for this address, unless redirects are off for it. */
async function activeRule(url: string): Promise<Rule | undefined> {
  const { settings, paused, off } = await load();
  const rule = ruleFor(rules, url);
  return settings && !paused && rule && !off.includes(rule.id) ? rule : undefined;
}

/** The version that the tab was switched to, if it was switched. */
function switchedTo(rule: Rule, asked: string, got: string): string | undefined {
  if (ruleFor(rules, asked) !== rule) return undefined;
  const version = versionAt(rule, got);
  return version === versionAt(rule, asked) ? undefined : version;
}

/** Notes a switch, and says whether this address keeps being asked for. */
function switchedAgain(tab: TabState, asked: string): boolean {
  const now = Date.now();
  const url = withoutFragment(asked);
  tab.recent = tab.recent.filter((s) => now - s.at < REPEAT_MS);
  tab.recent.push({ url, at: now });
  return tab.recent.filter((s) => s.url === url).length >= REPEAT_COUNT;
}

/** Opens the address as the site has it. Once per tab and site, so it cannot loop. */
async function stepAside(tabId: number, tab: TabState, rule: Rule, address: string) {
  if (tab.aside.includes(rule.id)) return false;
  tab.aside.push(rule.id);
  await addException(tabId, rule);
  await browser.tabs.update(tabId, { url: address });
  return true;
}

async function arrived(tabId: number, url: string) {
  const tab = await readTab(tabId);
  const { asked, got: before } = tab;
  delete tab.asked;
  delete tab.from;
  tab.got = url;
  let badge = '';

  const rule = await activeRule(url);
  const version = asked && rule ? switchedTo(rule, asked, url) : undefined;
  if (asked && rule && version) {
    // Back where the tab was: the site, or the user on the site, undid the switch.
    const undone = samePage(before, url);
    // Asking again for the address in the tab is a reload, which is the user's own
    // doing. Firefox does not always call it one.
    const again = !samePage(before, asked) && switchedAgain(tab, asked);

    if (!((undone || again) && (await stepAside(tabId, tab, rule, asked)))) {
      tab.from = asked;
      badge = new Intl.Locale(version).language.toUpperCase();
    }
  }

  await writeTab(tabId, tab);
  await browser.action.setBadgeText({ tabId, text: badge });
}

async function looped(tabId: number, url: string) {
  const rule = await activeRule(url);
  if (!rule) return;
  const tab = await readTab(tabId);
  const asked = tab.asked ?? url;
  // Firefox shows an error page next, which must not count as arriving.
  delete tab.asked;
  delete tab.from;
  await stepAside(tabId, tab, rule, asked);
  await writeTab(tabId, tab);
}

async function change(tabId: number, values: Partial<TabState>) {
  await writeTab(tabId, { ...(await readTab(tabId)), ...values });
}

/** A page that the user sees: not a frame, and not loaded ahead of time. */
function isPage(details: { frameId: number; documentLifecycle?: string }) {
  return details.frameId === 0 && details.documentLifecycle !== 'prerender';
}

export function trackTabs() {
  const inOrder = queue();
  const { webNavigation } = browser;

  webNavigation.onBeforeNavigate.addListener((details) => {
    if (!isPage(details)) return;
    inOrder(() => change(details.tabId, { asked: details.url }));
  });
  webNavigation.onCommitted.addListener((details) => {
    if (!isPage(details)) return;
    inOrder(() => arrived(details.tabId, details.url));
  });
  // Sites that change the address without loading a page.
  webNavigation.onHistoryStateUpdated.addListener((details) => {
    if (!isPage(details)) return;
    inOrder(() => change(details.tabId, { got: details.url }));
  });
  webNavigation.onErrorOccurred.addListener(
    (details: Browser.webNavigation.WebNavigationFramedErrorCallbackDetails) => {
      if (!isPage(details) || !LOOP_ERRORS.includes(details.error)) return;
      inOrder(() => looped(details.tabId, details.url));
    },
  );
  browser.tabs.onRemoved.addListener((tabId) => {
    inOrder(async () => {
      await removeExceptions(tabId);
      await forgetTab(tabId);
    });
  });
}
