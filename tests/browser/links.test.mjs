// Sites without a rule, where the page itself lists its other versions (`hreflang`).
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { ASK, ELSEWHERE } from './fixtures.mjs';
import { BROWSER, startExtension, waitFor } from './harness.mjs';

const slow = { timeout: 20_000 };
const DOT = '\u2022';
const NL = 'https://www.fiets.example/nl/fietsen';
const EN = 'https://www.fiets.example/en/bikes';
/** As above, on another domain. */
const EN_AWAY = 'https://www.bike.example/bikes';

// As in label.test.mjs: a label that comes is there well within this.
const settle = () => new Promise((resolve) => setTimeout(resolve, 700));
const names = (label) => Object.keys(label.buttons).sort();

describe(`language links in ${BROWSER}`, { timeout: 120_000 }, () => {
  let extension;
  let sites;

  before(async () => {
    extension = await startExtension({ sites: true, allowPrivate: true });
    sites = extension.sites;
  });
  after(() => extension?.close());

  /** Serves a page in `lang` that lists `links`, a map of language to address. */
  const serve = (address, lang, links = {}, body = '') => {
    const { host, pathname } = new URL(address);
    const list = Object.entries(links).map(
      ([tag, href]) => `<link rel="alternate" hreflang="${tag}" href="${href}">`,
    );
    sites.routes.set(host + pathname, (_request, response) => {
      response.writeHead(200, {
        'content-type': 'text/html',
        'cache-control': 'no-store',
      });
      response.end(
        `<!doctype html><html lang="${lang}"><title>test</title>${list.join('')}<body>${body}</body>`,
      );
    });
  };

  beforeEach(async () => {
    await extension.reset();
    await extension.configure({ settings: ASK });
    const links = { nl: NL, en: EN };
    serve(NL, 'nl', links, `<a id="switch" href="${EN}">English</a>`);
    serve(EN, 'en', links, `<a id="switch" href="${NL}">Nederlands</a>`);
  });

  const answers = async () => (await extension.stored()).sites ?? {};
  const badge = (tab, text) =>
    waitFor(async () => (await tab.badge()) === text, `the badge shows "${text}"`);
  const always = async () => {
    await extension.store({ sites: { 'fiets.example': 'always' } });
    // Nothing on a page tells when it is stored: the background reads it each time.
    await settle();
  };
  const staysOn = async (tab, address) => {
    await sites.quiet();
    await tab.landsOn(address);
    assert.equal((await tab.label())?.buttons.once, undefined, 'offered again');
  };

  it('offers the listed version, opens it, and goes back', slow, async () => {
    const tab = await extension.openTab(NL);
    const label = await tab.offers();
    assert.equal(label.message, 'Read in English');
    assert.equal(label.buttons.close.name, "Don't offer this on fiets.example");
    await badge(tab, DOT);

    await tab.pressLabel('once');
    await tab.landsOn(EN);
    assert.deepEqual(names(await tab.offers(/Opened in English\./)), ['always', 'undo']);
    await badge(tab, 'EN');
    await tab.pressLabel('undo');
    await staysOn(tab, NL);
    await badge(tab, DOT);
    assert.deepEqual(await answers(), {});
  });

  it('makes the offer in the language on offer', slow, async () => {
    await extension.configure({ settings: { ...ASK, languages: ['pt-BR'], home: 'BR' } });
    serve(NL, 'nl', { nl: NL, pt: 'https://www.fiets.example/pt/bicicletas' });
    const tab = await extension.openTab(NL);
    await tab.offers(/^Ler em português/);
  });

  it('names another domain also when the versions are for countries', slow, async () => {
    const away = 'https://www.other.example/bikes';
    serve(NL, 'nl', { nl: NL, 'en-IE': EN_AWAY, 'en-GB': away });
    const tab = await extension.openTab(NL);
    assert.match(
      (await tab.offers()).message,
      /^Read in English \((bike|other)\.example\)$/,
    );
  });

  it('names another domain, and remembers the answer for the first', slow, async () => {
    serve(NL, 'nl', { nl: NL, 'en-GB': EN_AWAY });
    serve(EN_AWAY, 'en', { nl: NL, 'en-GB': EN_AWAY });
    const tab = await extension.openTab(NL);
    assert.equal((await tab.offers()).message, 'Read in English (bike.example)');
    await tab.pressLabel('once');
    await tab.landsOn(EN_AWAY);
    await tab.offers(/Opened in English\./);
    await tab.pressLabel('always');
    await tab.offers(/^fiets\.example will open in English/);
    assert.deepEqual(await answers(), { 'fiets.example': 'always' });

    const other = await extension.openTab();
    await other.visit(NL, EN_AWAY);
    const popup = await other.popup();
    const { status } = await popup.shows('original', 'again', 'never', 'pause');
    assert.match(status, /Switched from Dutch to English/);
    await popup.close();

    await tab.pressLabel('undo');
    await staysOn(tab, NL);
    assert.deepEqual(await answers(), {});
  });

  it('names the country when the page lists several', slow, async () => {
    serve(NL, 'nl', { 'en-US': EN, 'en-GB': EN_AWAY });
    const tab = await extension.openTab(NL);
    assert.equal((await tab.offers()).message, 'Read in English (United States site)');
  });

  it('waits behind a cookie window', { timeout: 40_000 }, async () => {
    const dialog = `<dialog><button id="ok">OK</button></dialog><script>
      const dialog = document.querySelector('dialog');
      dialog.showModal();
      document.getElementById('ok').onclick = () => dialog.close();
    </script>`;
    serve(NL, 'nl', { en: EN }, dialog);
    const tab = await extension.openTab();
    await tab.visit(NL);
    await tab.offers();
    await new Promise((resolve) => setTimeout(resolve, 10_000));
    await tab.click('#ok');
    await new Promise((resolve) => setTimeout(resolve, 3000));
    await tab.pressLabel('once');
    await tab.landsOn(EN);
  });

  it('switches by itself with "always", and Back skips the page', slow, async () => {
    await always();
    const tab = await extension.openTab(ELSEWHERE);
    await tab.visit(NL, EN);
    await badge(tab, 'EN');
    assert.equal(await tab.label(), null);
    await tab.page.goBack({ timeout: 5000 }).catch(() => {});
    await staysOn(tab, ELSEWHERE);
  });

  it("respects the site's own language switcher", slow, async () => {
    await always();
    const tab = await extension.openTab();
    await tab.visit(NL, EN);
    await tab.click('#switch');
    await tab.offers(/Showing the Dutch page\. ?Use English/);
    await staysOn(tab, NL);
    await tab.page.reload({ timeout: 5000 });
    await staysOn(tab, NL);
    assert.equal(await tab.label(), null, 'said again');

    const popup = await tab.popup();
    assert.match(
      (await popup.shows('back', 'never', 'pause')).status,
      /Showing the original page/,
    );
    await popup.click('back');
    await tab.landsOn(EN);
    await popup.close();
  });

  it('switches after all with the button of the label', slow, async () => {
    await always();
    const tab = await extension.openTab();
    await tab.visit(NL, EN);
    await tab.click('#switch');
    await tab.pressLabel('back');
    await tab.landsOn(EN);
    await badge(tab, 'EN');
    await tab.visit(ELSEWHERE);
    await tab.visit(NL, EN);
  });

  it('respects the switcher when the site changes its addresses', slow, async () => {
    sites.redirect('www.fiets.example/en/bikes', `${EN}/`);
    serve(`${EN}/`, 'en', {}, `<a id="switch" href="${NL}">Nederlands</a>`);
    await always();
    const tab = await extension.openTab();
    await tab.visit(NL, `${EN}/`);
    await tab.click('#switch');
    await staysOn(tab, NL);
  });

  it('asks before a search would get lost', slow, async () => {
    await always();
    const tab = await extension.openTab(`${NL}?q=red`);
    await tab.offers();
    assert.equal(await tab.url(), `${NL}?q=red`);
    await badge(tab, DOT);
    const popup = await tab.popup();
    await popup.shows('once', 'again', 'never', 'pause');
    await popup.close();
  });

  it('does not claim a switch when the site opens another page', slow, async () => {
    const HOME = 'https://www.fiets.example/nl/home';
    serve(HOME, 'nl');
    sites.redirect('www.fiets.example/en/bikes', HOME);
    await always();
    const tab = await extension.openTab();
    await tab.visit(NL, HOME);
    await badge(tab, '');
    const popup = await tab.popup();
    await popup.shows('again', 'pause');
    await popup.close();
  });

  it('"Always" counts again in a tab that showed the original', slow, async () => {
    const tab = await extension.openTab(NL);
    await tab.offers();
    await tab.pressLabel('once');
    await tab.landsOn(EN);
    const popup = await tab.popup();
    await popup.shows('original', 'always', 'never', 'pause');
    await popup.click('original');
    await tab.landsOn(NL);
    await popup.shows('once', 'always', 'never', 'pause');
    await popup.click('always');
    await tab.landsOn(EN);
    await popup.close();
    await tab.visit(ELSEWHERE);
    await tab.visit(NL, EN);
  });

  const bounces = {
    'over HTTP': () => sites.redirect('www.fiets.example/en/bikes', NL),
    'by script': () =>
      serve(EN, 'en', {}, `<script>location.replace(${JSON.stringify(NL)})</script>`),
    'to an address that changes': () => {
      let count = 0;
      sites.routes.set('www.fiets.example/nl/fietsen', (_request, response) => {
        count += 1;
        response.writeHead(200, { 'content-type': 'text/html' });
        response.end(
          `<!doctype html><html lang="nl"><link rel="alternate" hreflang="en" href="${EN}?n=${count}">`,
        );
      });
      sites.redirect('www.fiets.example/en/bikes', NL);
    },
  };
  for (const [how, bounce] of Object.entries(bounces)) {
    it(`does not loop when the site goes back ${how}`, slow, async () => {
      bounce();
      await always();
      const tab = await extension.openTab();
      await tab.page.goto(NL, { timeout: 5000 }).catch(() => {});
      await staysOn(tab, NL);
      assert.ok(sites.requests.length <= 8, `${sites.requests.length} requests`);
      await tab.offers(/Showing the Dutch page\. ?Use English/);
    });
  }

  it('says so when the site sends you back', slow, async () => {
    sites.redirect('www.fiets.example/en/bikes', NL);
    const tab = await extension.openTab(NL);
    await tab.offers();
    await tab.pressLabel('once');
    await tab.offers(/fiets\.example sent you back\./);
    const popup = await tab.popup();
    await popup.shows('once', 'never', 'pause');
    await popup.close();
  });

  it('stays silent where there is nothing to offer', slow, async () => {
    const LOGIN = 'https://www.fiets.example/nl/login';
    serve(LOGIN, 'nl', { en: EN });
    const tabs = [];
    for (const address of [EN, LOGIN, ELSEWHERE]) {
      tabs.push(await extension.openTab(address));
    }
    await (await extension.openTab(NL)).offers();
    await settle();
    for (const tab of tabs) {
      assert.equal(await tab.label(), null, await tab.url());
      assert.equal(await tab.badge(), '', await tab.url());
    }
  });

  it('forgets the offer when the address changes to another page', slow, async () => {
    for (const next of ['?id=2', '/nl/helmen']) {
      const tab = await extension.openTab(`${NL}?id=1&ref=mail`);
      await tab.offers();
      // Sites tidy up their own address, which is still the same page.
      await tab.page.evaluate(() => history.replaceState(null, '', '?id=1'));
      await settle();
      assert.equal(await tab.badge(), DOT);
      await tab.page.evaluate((to) => history.pushState(null, '', to), next);
      await badge(tab, '');
    }
  });

  it('popup offers it, turns the site off, and on again', slow, async () => {
    const tab = await extension.openTab(NL);
    await tab.offers();
    const popup = await tab.popup();
    const { status } = await popup.shows('once', 'always', 'never', 'pause');
    assert.match(status, /English is available/);
    await popup.click('never');
    await waitFor(async () => (await answers())['fiets.example'] === 'off', 'saved');
    await badge(tab, '');

    const settings = await extension.openExtensionPage('options.html');
    await waitFor(
      () =>
        settings.$eval('#answers', (e) => /fiets\.example.*Turn on/s.test(e.textContent)),
      'the settings list the site',
    );
    await settings.click('#answers button');
    await waitFor(async () => Object.keys(await answers()).length === 0, 'forgotten');
  });

  it('popup works on a page that was not read when it loaded', slow, async () => {
    await extension.store({ paused: true });
    await settle();
    const tab = await extension.openTab(NL);
    await settle();
    await extension.evaluate(() =>
      (globalThis.browser ?? chrome).storage.session.clear(),
    );
    await extension.store({ paused: false });
    const popup = await tab.popup();
    await popup.shows('once', 'always', 'never', 'pause');
    await popup.click('once');
    await tab.landsOn(EN);
    await popup.close();
  });

  it('popup shows the original of a switched page', slow, async () => {
    await always();
    const tab = await extension.openTab();
    await tab.visit(NL, EN);
    const popup = await tab.popup();
    await popup.shows('original', 'again', 'never', 'pause');
    await popup.click('original');
    await staysOn(tab, NL);
    await popup.close();
  });

  it('saves nothing from a private window', slow, async () => {
    const tab = await extension.openPrivateTab();
    await tab.visit(NL);
    await tab.offers();
    await tab.pressLabel('once');
    await tab.landsOn(EN);
    assert.deepEqual(names(await tab.offers(/Opened in English/)), ['undo']);
    assert.deepEqual(await answers(), {});
  });

  describe('on a site with a rule', () => {
    // The rule for Momondo knows its flight search, and no other page.
    const HOME = 'https://www.momondo.nl/vluchten';
    const LISTED = 'https://www.momondo.ie/cheap-flights';
    const SEARCH = 'https://www.momondo.nl/flight-search/AMS-LIS';
    const SEARCH_EN = 'https://www.momondo.ie/flight-search/AMS-LIS';

    beforeEach(() => {
      const links = { 'nl-NL': HOME, 'en-IE': LISTED };
      serve(HOME, 'nl', links, `<a id="switch" href="${LISTED}">English</a>`);
      serve(LISTED, 'en', links, `<a id="switch" href="${HOME}">Nederlands</a>`);
    });

    const set = async (answer) => {
      await extension.change({ sites: { momondo: answer } });
    };

    it('offers a listed version, opens it, and goes back', slow, async () => {
      const tab = await extension.openTab(HOME);
      const label = await tab.offers();
      assert.equal(label.message, 'Read in English (momondo.ie)');
      assert.equal(label.buttons.close.name, "Don't offer this on momondo.nl");
      await badge(tab, DOT);

      await tab.pressLabel('once');
      await tab.landsOn(LISTED);
      assert.deepEqual(names(await tab.offers(/Opened in English\./)), [
        'always',
        'undo',
      ]);
      await badge(tab, 'EN');
      await tab.page.reload({ timeout: 5000 });
      await tab.landsOn(LISTED);
      await badge(tab, 'EN');
      // The page lists a region, which is no proof of another shop.
      const popup = await tab.popup();
      const { status } = await popup.shows('original', 'always', 'never', 'pause');
      assert.match(status, /Switched from Dutch to English\.$/);
      await popup.close();
    });

    it('goes back with "Undo"', slow, async () => {
      const tab = await extension.openTab(HOME);
      await tab.offers();
      await tab.pressLabel('once');
      await tab.landsOn(LISTED);
      await tab.offers(/Opened in English/);
      await tab.pressLabel('undo');
      await staysOn(tab, HOME);
      await badge(tab, DOT);
      assert.deepEqual(await answers(), {});
    });

    it('"Always do this" counts for the rule and the listed versions', slow, async () => {
      const tab = await extension.openTab(HOME);
      await tab.offers();
      await tab.pressLabel('once');
      await tab.landsOn(LISTED);
      await tab.offers(/Opened in English/);
      await tab.pressLabel('always');
      await tab.offers(/^momondo\.nl will open in English/);
      assert.deepEqual(await answers(), { momondo: 'always' });

      const other = await extension.openTab();
      await other.visit(HOME, LISTED);
      await badge(other, 'EN');
      await other.visit(SEARCH, SEARCH_EN);
    });

    it('closing the label turns off both', slow, async () => {
      const tab = await extension.openTab(HOME);
      await tab.offers();
      await tab.pressLabel('close');
      await tab.offers(/Won't offer/);
      assert.deepEqual(await answers(), { momondo: 'off' });
      await badge(tab, '');

      const other = await extension.openTab(HOME);
      const search = await extension.openTab(SEARCH);
      await settle();
      for (const silent of [other, search]) {
        assert.equal(await silent.label(), null);
        assert.equal(await silent.badge(), '');
      }
    });

    it('takes nothing from the links where the rule knows the page', slow, async () => {
      // Never redirected: the rule knows the page, and has nothing to offer.
      const SHOP = 'https://www.apple.com/nl/shop';
      serve(SHOP, 'nl', { en: 'https://www.apple.com/elsewhere' });
      await extension.store({ sites: { apple: 'always' } });
      await settle();
      const tab = await extension.openTab(SHOP);
      await (await extension.openTab(HOME)).offers();
      await settle();
      assert.equal(await tab.url(), SHOP);
      assert.equal(await tab.label(), null);
      assert.equal(await tab.badge(), '');
      const popup = await tab.popup();
      await popup.shows('again', 'never', 'pause');
      await popup.close();
    });

    it('takes nothing from the links on a site with a cookie', slow, async () => {
      const PAGE = 'https://www.skyscanner.nl/hulp';
      serve(PAGE, 'nl', { en: LISTED });
      await extension.store({ sites: { skyscanner: 'always' } });
      await settle();
      const tab = await extension.openTab(PAGE);
      await (await extension.openTab(HOME)).offers();
      await sites.quiet();
      assert.equal(await tab.url(), PAGE);
      assert.equal(await tab.label(), null);
    });

    it('popup offers it, and the original silences both', slow, async () => {
      const tab = await extension.openTab(HOME);
      await tab.offers();
      const popup = await tab.popup();
      const { status } = await popup.shows('once', 'always', 'never', 'pause');
      assert.match(status, /English is available/);
      await popup.click('always');
      await tab.landsOn(LISTED);
      await popup.shows('original', 'again', 'never', 'pause');
      await popup.click('original');
      await staysOn(tab, HOME);
      await popup.shows('back', 'never', 'pause');
      await tab.visit(SEARCH);
      await tab.visit(HOME);
      await staysOn(tab, HOME);

      await popup.click('back');
      await tab.landsOn(LISTED);
      await popup.close();
      await tab.visit(SEARCH, SEARCH_EN);
    });

    it('still steps aside for the rule after the switcher was used', slow, async () => {
      await set('always');
      const tab = await extension.openTab();
      await tab.visit(HOME, LISTED);
      await tab.click('#switch');
      await staysOn(tab, HOME);
      sites.redirect('www.momondo.ie/flight-search/AMS-LIS', SEARCH);
      await tab.page.goto(SEARCH, { timeout: 5000 }).catch(() => {});
      await staysOn(tab, SEARCH);
    });

    it('popup has nothing to offer on a page that lists nothing', slow, async () => {
      const tab = await extension.openTab('https://www.momondo.nl/hulp');
      const popup = await tab.popup();
      const { status } = await popup.shows('never', 'pause');
      assert.match(status, /Nothing to offer/);
      await popup.close();
    });
  });

  it("popup works on the browser's own pages", slow, async () => {
    const tab = await extension.openTab(NL);
    await tab.offers();
    const own = BROWSER === 'firefox' ? 'about:robots' : 'chrome://version/';
    await tab.page.goto(own, { timeout: 5000 }).catch(() => {});
    const popup = await tab.popup();
    assert.match((await popup.shows('pause')).status, /Nothing to do here/);
    await popup.close();
  });
});
