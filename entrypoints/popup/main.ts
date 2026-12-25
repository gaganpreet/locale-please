import { browser } from 'wxt/browser';
import {
  addException,
  hasException,
  removeExceptions,
} from '../../src/browser/exceptions';
import { languageName } from '../../src/browser/names';
import { rules } from '../../src/browser/rules';
import { load, save } from '../../src/browser/storage';
import { readTab, writeTab } from '../../src/browser/tab-state';
import { ruleFor, versionAt } from '../../src/core/locate';

const element = (id: string) => document.getElementById(id) as HTMLElement;

async function currentTab() {
  const asked = new URLSearchParams(location.search).get('tab');
  if (asked !== null) return browser.tabs.get(Number(asked));
  const [active] = await browser.tabs.query({ active: true, currentWindow: true });
  return active;
}

/** Everything the popup shows and acts on, about one tab. */
async function look() {
  const tab = await currentTab();
  const tabId = tab?.id ?? -1;
  const { settings, paused, off } = await load();
  const rule = tab?.url ? ruleFor(rules, tab.url) : undefined;
  const isOff = rule !== undefined && off.includes(rule.id);
  const excepted = rule !== undefined && (await hasException(tabId, rule));
  const { from, got } = await readTab(tabId);
  const redirecting = settings && !paused && rule && !isOff && !excepted;
  const was = redirecting && from ? versionAt(rule, from) : undefined;
  const is = redirecting && got ? versionAt(rule, got) : undefined;
  const switched = from && was && is && was !== is ? { from, was, is } : undefined;
  const isPrivate = tab?.incognito === true;
  return { tabId, settings, paused, off, rule, isOff, excepted, switched, isPrivate };
}

type View = Awaited<ReturnType<typeof look>>;

function sentence(view: View): string {
  const { settings, paused, rule, isOff, excepted, switched } = view;
  if (!settings) return 'Not set up yet. Choose your languages in Settings.';
  if (paused) return 'Paused everywhere.';
  if (!rule) return 'Locale Please does not know this site.';
  if (isOff) return 'Turned off for this site.';
  if (excepted) return 'Showing the original page.';
  if (!switched) return 'Nothing to change on this page.';
  return `Switched from ${languageName(switched.was)} to ${languageName(switched.is)}.`;
}

let view: View;

async function show() {
  view = await look();
  const { settings, paused, rule, isOff, excepted, switched, isPrivate } = view;
  element('status').textContent = sentence(view);
  element('original').hidden = !switched;
  element('back').hidden = !excepted || paused || isOff;
  element('never').hidden = !rule || isPrivate;
  element('never').textContent = isOff ? 'Turn on for this site' : 'Never on this site';
  element('pause').hidden = !settings || isPrivate;
  element('pause').textContent = paused ? 'Resume' : 'Pause everywhere';
}

const actions: Record<string, (view: View) => Promise<unknown>> = {
  async original({ tabId, rule, switched }) {
    if (!rule || !switched) return;
    await addException(tabId, rule);
    await browser.tabs.update(tabId, { url: switched.from });
  },
  async back({ tabId, rule }) {
    if (!rule) return;
    await removeExceptions(tabId, rule);
    // The extension may step aside again, or a site that loops would show an error.
    const tab = await readTab(tabId);
    await writeTab(tabId, { ...tab, aside: tab.aside.filter((id) => id !== rule.id) });
    await browser.tabs.reload(tabId);
  },
  async never({ tabId, rule, isOff, off, switched }) {
    if (!rule) return;
    await save({ off: isOff ? off.filter((id) => id !== rule.id) : [...off, rule.id] });
    await browser.runtime.sendMessage({ type: 'sync' });
    if (!isOff && switched) await browser.tabs.update(tabId, { url: switched.from });
    else await browser.tabs.reload(tabId);
  },
  pause: ({ paused }) => save({ paused: !paused }),
  settings: () => browser.runtime.openOptionsPage(),
};

for (const [id, act] of Object.entries(actions)) {
  element(id).addEventListener('click', async () => {
    await act(view);
    await show();
  });
}

element('version').textContent = browser.runtime.getManifest().version;
// The page in the tab can change while the popup is open.
browser.storage.onChanged.addListener(show);
show();
