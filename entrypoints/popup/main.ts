import { browser } from 'wxt/browser';
import { placeOf, remember, take } from '../../src/browser/answers';
import { forgetCookies, loadAgain, restoreCookies } from '../../src/browser/cookies';
import { languageOfVersion, siteName } from '../../src/browser/names';
import { back, look, original, setAside, type View } from '../../src/browser/page';
import { save } from '../../src/browser/storage';
import { languageOf } from '../../src/core/choose';
import { versionAt } from '../../src/core/locate';

const element = (id: string) => document.getElementById(id) as HTMLElement;

async function currentTab() {
  const asked = new URLSearchParams(location.search).get('tab');
  if (asked !== null) return browser.tabs.get(Number(asked));
  const [active] = await browser.tabs.query({ active: true, currentWindow: true });
  return active;
}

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
    const where = place === 'country' ? `the ${siteName(offered.to)}` : place?.host;
    return shown(
      view.refused ? `${domain} sent you back` : `${language} is available`,
      view.refused
        ? `It lists this page in ${language}, but opened another one instead.`
        : `This page lists a version in ${language}${where ? `, on ${where}` : ''}.`,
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
  view = await look(await currentTab());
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
  async always({ tabId, url, site, offered }) {
    if (!site) return;
    await remember(site.id, 'always', sync);
    await setAside(tabId, site.id, false);
    if (offered) await take(tabId, url, offered, false);
  },
  original,
  back,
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
    // On a phone the popup covers the page that the button changed.
    if (id !== 'pause' && matchMedia('(pointer: coarse)').matches) window.close();
    else await show();
  });
}

element('version').textContent = browser.runtime.getManifest().version;
// The page in the tab can change while the popup is open.
browser.storage.onChanged.addListener(show);
show();
