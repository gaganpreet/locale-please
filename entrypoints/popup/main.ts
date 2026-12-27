import { browser } from 'wxt/browser';
import {
  findOffer,
  linkOn,
  placeOf,
  remember,
  siteOf,
  stillAt,
  take,
} from '../../src/browser/answers';
import {
  cookieState,
  forgetCookies,
  loadAgain,
  redoCookie,
  restoreCookie,
  restoreCookies,
} from '../../src/browser/cookies';
import {
  addException,
  hasException,
  removeExceptions,
} from '../../src/browser/exceptions';
import { readLinks } from '../../src/browser/links';
import { languageOfVersion, siteName } from '../../src/browser/names';
import { load, save } from '../../src/browser/storage';
import { readTab, writeTab } from '../../src/browser/tab-state';
import { languageOf } from '../../src/core/choose';
import { versionAt } from '../../src/core/locate';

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
  const state = await readTab(tabId);
  const { from, got, taken } = state;
  const here = siteOf(url);
  if (here?.links && !state.link) {
    // The page was there before the extension, or came back with the Back button.
    // Not saved: the background may be writing about this tab at the same time.
    state.link = (await readLinks(tabId, url)).link;
  }
  // Switched to a version that the page before listed, which can be on another domain.
  const linked = from && taken?.was && taken.from === from ? taken : undefined;
  const site = linked ? siteOf(linked.from) : here;
  const rule = site?.rule;
  const answer = site && sites[site.id];
  const link = here?.links ? linkOn(state, url) : undefined;
  const excepted =
    (rule !== undefined && (await hasException(tabId, rule))) ||
    (answer === 'always' && link !== undefined && state.aside.includes(site?.id ?? ''));
  const redirecting = settings && !paused && rule && answer !== 'off' && !excepted;
  const was = redirecting && from ? versionAt(rule, from) : undefined;
  const is = redirecting && got ? versionAt(rule, got) : undefined;
  const moved = from && was && is && was !== is ? { from, was, is } : undefined;
  const cookie = redirecting ? await cookieState(tabId, url) : undefined;
  const switched =
    linked?.was && !paused && answer !== 'off'
      ? { from: linked.from, was: linked.was, is: linked.to }
      : (moved ?? (cookie?.switched && { from: url, ...cookie.switched }));
  // Switched because the user took a suggestion.
  const once = linked ?? (moved && taken?.site === rule?.id && taken?.from === from);
  const offered = url ? await findOffer(tabId, url, state) : undefined;
  // Taken before, but the site opened this page instead.
  const refused = offered && taken?.refused && taken.site === site?.id;
  const isPrivate = tab?.incognito === true;
  return {
    tabId,
    url,
    settings,
    paused,
    site,
    rule,
    link,
    // Firefox does not tell the address of its own pages.
    stale: url !== '' && state.link !== undefined && !stillAt(state.link.url, url),
    answer,
    excepted,
    switched,
    listed: linked !== undefined,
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
  const { url, settings, paused, site, rule, answer, excepted, switched, offered } = view;
  const shown = (title: string, detail: string, buttons: Shown['buttons'] = {}) => ({
    title,
    detail,
    buttons,
  });

  if (!settings) {
    return shown('Not set up yet', 'Choose your languages and home region in Settings.');
  }
  if (paused) return shown('Paused on every site', 'Pages open the way the sites want.');
  if (!site) {
    return shown('Nothing to do here', 'This is not a page of a website.');
  }

  const { domain } = site;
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
    // The region that a page lists for a version says little about the store.
    const elsewhere =
      rule &&
      !view.listed &&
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
  // Listed by the page itself.
  if (offered?.was) {
    const language = languageOfVersion(offered.to);
    const place = placeOf(offered, url);
    return shown(
      view.refused ? `${domain} sent you back` : `${language} is available`,
      view.refused
        ? `It lists this page in ${language}, but opened another one instead.`
        : `This page lists a version in ${language}${place ? `, on ${offered.store ? 'the ' : ''}${place}` : ''}.`,
      {
        once: view.refused ? `Try ${language} again` : `Switch to ${language}`,
        ...(!view.refused && !answer && { always: `Always on ${domain}` }),
        ...forget,
        never,
      },
    );
  }
  if (offered) {
    const refusedAll = settings.storeChange === 'never';
    const language = languageOfVersion(offered.to);
    const here = rule && versionAt(rule, url);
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
  if (!rule || site.links) {
    return shown(
      'Nothing to offer on this page',
      view.stale
        ? 'It changed since it was loaded. Reload it to look again.'
        : 'It lists no other version that suits you better.',
      // A rule can still switch other pages of its site.
      { ...forget, ...(rule && { never }) },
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

/** Notes whether the extension keeps out of a site in this tab. */
async function setAside(tabId: number, id: string, on: boolean) {
  const tab = await readTab(tabId);
  const others = tab.aside.filter((other) => other !== id);
  await writeTab(tabId, { ...tab, aside: on ? [...others, id] : others });
}

const sync = () => browser.runtime.sendMessage({ type: 'sync' });

const actions: Record<string, (view: View) => Promise<unknown>> = {
  async once({ tabId, url, offered }) {
    if (offered) await take(tabId, url, offered, false);
  },
  async always({ tabId, url, site, offered }) {
    if (!site) return;
    await remember(site.id, 'always', sync);
    await setAside(tabId, site.id, false);
    if (offered) await take(tabId, url, offered, false);
  },
  async original({ tabId, url, site, rule, switched, cookie }) {
    if (!site || !switched) return;
    if (cookie?.switched) {
      await restoreCookie(tabId, url);
      await loadAgain(tabId);
      return;
    }
    if (rule) await addException(tabId, rule);
    else await setAside(tabId, site.id, true);
    await browser.tabs.update(tabId, { url: switched.from });
  },
  async back({ tabId, url, site, rule, link, cookie }) {
    if (!site) return;
    if (cookie?.undone) {
      await redoCookie(tabId, url);
      await loadAgain(tabId);
      return;
    }
    // The extension may step aside again, or a site that loops would show an error.
    await setAside(tabId, site.id, false);
    if (rule) await removeExceptions(tabId, rule);
    if (site.links) {
      if (link) await take(tabId, url, { ...link, site }, false);
      else if (rule) await browser.tabs.reload(tabId);
      return;
    }
    // Without a redirect for this site, the user has just answered the question.
    const offered = await findOffer(tabId, url);
    if (offered) await take(tabId, url, offered, false);
    else await browser.tabs.reload(tabId);
  },
  async again({ tabId, site, rule }) {
    if (!site) return;
    await remember(site.id, undefined, sync);
    if (rule) await forgetCookies(rule);
    await loadAgain(tabId);
  },
  async never({ tabId, url, site, rule, switched, cookie }) {
    if (!site) return;
    await remember(site.id, 'off', sync);
    if (rule && cookie) {
      await restoreCookies(rule, url);
      await loadAgain(tabId);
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
