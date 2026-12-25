import { browser } from 'wxt/browser';
import { domainOf, findOffer, remember, take } from '../../src/browser/answers';
import {
  cookieState,
  forgetCookies,
  redoCookie,
  restoreCookie,
} from '../../src/browser/cookies';
import {
  addException,
  hasException,
  removeExceptions,
} from '../../src/browser/exceptions';
import { languageOfVersion, siteName } from '../../src/browser/names';
import { rules } from '../../src/browser/rules';
import { load, save } from '../../src/browser/storage';
import { readTab, writeTab } from '../../src/browser/tab-state';
import { languageOf } from '../../src/core/choose';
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
  const url = tab?.url ?? '';
  const { settings, paused, sites } = await load();
  const rule = url ? ruleFor(rules, url) : undefined;
  const answer = rule && sites[rule.id];
  const excepted = rule !== undefined && (await hasException(tabId, rule));
  const { from, got, taken } = await readTab(tabId);
  const redirecting = settings && !paused && rule && answer !== 'off' && !excepted;
  const was = redirecting && from ? versionAt(rule, from) : undefined;
  const is = redirecting && got ? versionAt(rule, got) : undefined;
  const moved = from && was && is && was !== is ? { from, was, is } : undefined;
  const cookie = redirecting ? await cookieState(tabId, url) : undefined;
  const switched = moved ?? (cookie?.switched && { from: url, ...cookie.switched });
  // Switched because the user took a suggestion.
  const once = moved && taken?.rule === rule?.id && taken?.from === from;
  const offered = url ? await findOffer(tabId, url) : undefined;
  // Taken before, but the site opened this page instead.
  const refused = offered && taken?.refused && taken.rule === rule?.id;
  const isPrivate = tab?.incognito === true;
  return {
    tabId,
    url,
    settings,
    paused,
    rule,
    answer,
    excepted,
    switched,
    cookie,
    once,
    offered,
    refused,
    isPrivate,
  };
}

type View = Awaited<ReturnType<typeof look>>;
type Button = 'once' | 'original' | 'back' | 'always' | 'again' | 'never';

interface Shown {
  title: string;
  detail: string;
  /** The buttons and their texts, the main one first. */
  buttons: Partial<Record<Button, string>>;
}

function describe(view: View): Shown {
  const { url, settings, paused, rule, answer, excepted, switched, offered } = view;
  const shown = (title: string, detail: string, buttons: Shown['buttons'] = {}) => ({
    title,
    detail,
    buttons,
  });

  if (!settings) {
    return shown('Not set up yet', 'Choose your languages and home region in Settings.');
  }
  if (paused) return shown('Paused on every site', 'Pages open the way the sites want.');
  if (!rule) {
    return shown('Locale Please does not know this site', 'Nothing is changed here.');
  }

  const domain = domainOf(rule, url);
  const never = `Not on ${domain}`;
  const forget = answer === 'always' ? { again: `Ask me again on ${domain}` } : {};
  if (answer === 'off') {
    return shown(`${domain} is left as it is`, 'You turned Locale Please off here.', {
      again: 'Turn on for this site',
    });
  }
  const { cookie } = view;
  if (excepted || cookie?.undone) {
    return shown(
      'Showing the original page',
      excepted ? 'In this tab only.' : 'Until the browser is closed.',
      { back: 'Use my language', never },
    );
  }
  if (switched) {
    const was = languageOfVersion(switched.was);
    const is = languageOfVersion(switched.is);
    const regionOf = (version: string) => new Intl.Locale(version).region;
    const elsewhere =
      !rule.switches.every((sw) => sw.oneStore) &&
      regionOf(switched.was) !== regionOf(switched.is);
    return shown(
      `You’re reading this in ${is}`,
      `Switched from ${was} to ${is}${elsewhere ? `, on the ${siteName(switched.is)}` : ''}.`,
      {
        original: `Show the ${was} page`,
        ...(view.once && !answer && { always: `Always on ${domain}` }),
        ...forget,
        never,
      },
    );
  }
  if (offered) {
    const refusedAll = settings.storeChange === 'never';
    const language = languageOfVersion(offered.to);
    const here = versionAt(rule, url);
    if (view.refused) {
      return shown(
        `${domain} sent you back`,
        `It has ${language} on the ${siteName(offered.to)}, but opened this page instead.`,
        { once: `Try ${language} again`, never },
      );
    }
    return shown(
      `${language} is available, on the ${siteName(offered.to)}`,
      `${here ? `You’re on the ${languageOfVersion(here)} page. ` : ''}${refusedAll ? 'You chose never to open the sites of other countries.' : `The ${language} one is for another country, so prices and delivery can differ.`}`,
      { once: `Switch to ${language}`, always: `Always on ${domain}`, never },
    );
  }
  const here = cookie?.here ?? versionAt(rule, url);
  const reads = settings.languages.some(
    (tag) =>
      here && languageOf(new Intl.Locale(tag)) === languageOf(new Intl.Locale(here)),
  );
  return here && reads
    ? shown(
        `This page is in ${languageOfVersion(here)}`,
        'That is one of your languages.',
        {
          ...forget,
          never,
        },
      )
    : shown(
        'Nothing to offer on this page',
        'No version that you read was found, or it is a page that is left alone, such as login or payment.',
        { ...forget, never },
      );
}

let view: View;

async function show() {
  view = await look();
  const { settings, paused, isPrivate } = view;
  const { title, detail, buttons } = describe(view);
  element('name').textContent = /^https?:/.test(view.url)
    ? new URL(view.url).hostname
    : 'Locale Please';
  element('title').textContent = title;
  element('detail').textContent = detail;

  const main = document.querySelectorAll<HTMLButtonElement>('main button');
  for (const button of main) {
    const id = button.id as Button;
    const text = buttons[id];
    // What would be saved is not offered in a private window.
    const saves = id === 'always' || id === 'again' || id === 'never';
    button.hidden = text === undefined || (isPrivate && saves);
    button.textContent = text ?? '';
    button.classList.toggle('primary', id !== 'never' && id === Object.keys(buttons)[0]);
  }
  element('pause').hidden = !settings || isPrivate;
  element('pause').textContent = paused ? 'Resume' : 'Pause everywhere';
}

const sync = () => browser.runtime.sendMessage({ type: 'sync' });

const actions: Record<string, (view: View) => Promise<unknown>> = {
  async once({ tabId, url, offered }) {
    if (offered) await take(tabId, url, offered, false);
  },
  async always({ tabId, url, rule, offered }) {
    if (!rule) return;
    await remember(rule, 'always', sync);
    if (offered) await take(tabId, url, offered, false);
  },
  async original({ tabId, url, rule, switched, cookie }) {
    if (!rule || !switched) return;
    if (cookie?.switched) {
      await restoreCookie(tabId, url);
      await browser.tabs.reload(tabId);
      return;
    }
    await addException(tabId, rule);
    await browser.tabs.update(tabId, { url: switched.from });
  },
  async back({ tabId, url, rule, cookie }) {
    if (!rule) return;
    if (cookie?.undone) {
      await redoCookie(tabId, url);
      await browser.tabs.reload(tabId);
      return;
    }
    await removeExceptions(tabId, rule);
    // The extension may step aside again, or a site that loops would show an error.
    const tab = await readTab(tabId);
    await writeTab(tabId, { ...tab, aside: tab.aside.filter((id) => id !== rule.id) });
    // Without a redirect for this site, the user has just answered the question.
    const offered = await findOffer(tabId, url);
    if (offered) await take(tabId, url, offered, false);
    else await browser.tabs.reload(tabId);
  },
  async again({ tabId, rule }) {
    if (!rule) return;
    await remember(rule, undefined, sync);
    await forgetCookies(rule);
    await browser.tabs.reload(tabId);
  },
  async never({ tabId, url, rule, switched, cookie }) {
    if (!rule) return;
    await remember(rule, 'off', sync);
    if (cookie?.switched) {
      await restoreCookie(tabId, url);
      await browser.tabs.reload(tabId);
    } else if (switched) await browser.tabs.update(tabId, { url: switched.from });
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
