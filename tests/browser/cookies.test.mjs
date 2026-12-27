// Sites that keep the language in a cookie, against local pages.
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { ENGLISH } from './fixtures.mjs';
import { BROWSER, startExtension, waitFor } from './harness.mjs';

const slow = { timeout: 20_000 };

const ALI = 'https://www.aliexpress.com/';
const ALI_LOGIN = 'https://www.aliexpress.com/account/index.html';
const AMAZON = 'https://www.amazon.nl/';

describe(`cookie switches in ${BROWSER}`, { timeout: 90_000 }, () => {
  let extension;

  before(async () => {
    extension = await startExtension({ sites: true });
  });
  after(() => extension?.close());
  beforeEach(async () => {
    // The redirect rules tell reset() that nothing is left over; there are none here.
    await extension.reset();
    await extension.evaluate(async () => {
      const { cookies, storage } = globalThis.browser ?? chrome;
      for (const cookie of await cookies.getAll({})) {
        const url = `https://${cookie.domain.replace(/^\./, '')}${cookie.path}`;
        await cookies.remove({ url, name: cookie.name });
      }
      await storage.session.clear();
    });
    await extension.store({ settings: ENGLISH });
  });

  /** A page that shows the cookie it was asked with, and sets one if there is none. */
  const site = (address, name, initial) => {
    extension.sites.routes.set(address, (request, response) => {
      const sent = request.headers.cookie?.split('; ') ?? [];
      const value = sent.find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);
      response.writeHead(200, {
        'content-type': 'text/html',
        'cache-control': 'no-store',
        ...(value === undefined &&
          initial && {
            'set-cookie': `${name}=${initial}; Domain=.aliexpress.com; Path=/; Max-Age=3600`,
          }),
      });
      response.end(
        `<!doctype html><title>shop</title><body>${value ?? initial ?? 'none'}
         <form method="post" action="/"><button>send</button></form></body>`,
      );
    });
  };

  const NL = 'site=nld&b_locale=nl_NL&ups_d=0|0|0|0';
  const EN = 'site=nld&b_locale=en_US&ups_d=0|0|0|0';
  const aliexpress = () => {
    for (const address of [
      'www.aliexpress.com/',
      'www.aliexpress.com/account/index.html',
    ]) {
      site(address, 'aep_usuc_f', NL);
    }
  };

  const cookie = (url, name) =>
    extension.evaluate(
      async (u, n) =>
        (await (globalThis.browser ?? chrome).cookies.get({ url: u, name: n })) ?? null,
      url,
      name,
    );
  const shows = (tab, text) =>
    waitFor(async () => (await tab.text()).includes(text), `the page shows ${text}`);
  const loads = (url) => extension.sites.urls().filter((u) => u === url).length;

  const press = async (tab, button, value) => {
    const popup = await tab.popup();
    await waitFor(() => popup.text(button), `the popup has "${button}"`);
    await popup.click(button);
    await shows(tab, value);
    await popup.close();
  };

  it('changes one field on the first visit, and loads once more', slow, async () => {
    aliexpress();
    const tab = await extension.openTab(ALI);
    await shows(tab, EN);
    await extension.sites.quiet();
    assert.equal(loads(ALI), 2);
    assert.equal((await cookie(ALI, 'aep_usuc_f')).value, EN);
    await waitFor(async () => (await tab.badge()) === 'EN', 'the badge shows EN');
  });

  it('leaves a language picked on the site later alone', slow, async () => {
    aliexpress();
    const tab = await extension.openTab(ALI);
    await shows(tab, EN);
    await tab.page.evaluate((value) => {
      // biome-ignore lint/suspicious/noDocumentCookie: as a site would.
      document.cookie = `aep_usuc_f=${value}; domain=.aliexpress.com; path=/; max-age=3600`;
    }, NL);
    extension.sites.requests.length = 0;
    await tab.visit(ALI);
    await extension.sites.quiet();
    assert.equal(loads(ALI), 1);
    assert.equal((await cookie(ALI, 'aep_usuc_f')).value, NL);
  });

  it('goes back to the original and stays there, until asked again', slow, async () => {
    aliexpress();
    const tab = await extension.openTab(ALI);
    await shows(tab, EN);
    await press(tab, 'original', NL);
    await tab.visit(ALI);
    await extension.sites.quiet();
    assert.equal((await cookie(ALI, 'aep_usuc_f')).value, NL);
    await press(tab, 'back', EN);
  });

  it('does not load a login or account page again', slow, async () => {
    aliexpress();
    const tab = await extension.openTab(ALI_LOGIN);
    await waitFor(
      async () => (await cookie(ALI, 'aep_usuc_f'))?.value === EN,
      'the cookie is changed',
    );
    await extension.sites.quiet();
    assert.equal(loads(ALI_LOGIN), 1);
    // The page is still as it was, and the popup must not say otherwise.
    const popup = await tab.popup();
    const { body } = await popup.shows('never', 'pause');
    assert.doesNotMatch(body, /English/);
    await popup.close();
  });

  it('does not send a form again', slow, async () => {
    aliexpress();
    await extension.store({ paused: true });
    const tab = await extension.openTab(ALI);
    // Otherwise the page itself may be switched, and loaded again during the click.
    await waitFor(
      () =>
        extension.evaluate(
          async (key, url) => {
            const { session } = (globalThis.browser ?? chrome).storage;
            return (await session.get(key))[key]?.got === url;
          },
          `tab:${tab.id}`,
          ALI,
        ),
      'the extension has seen the page',
    );
    await extension.store({ paused: false });
    extension.sites.requests.length = 0;
    await tab.click('button');
    await waitFor(
      async () => (await cookie(ALI, 'aep_usuc_f'))?.value === EN,
      'the cookie is changed',
    );
    await extension.sites.quiet();
    assert.deepEqual(
      extension.sites.requests.map((r) => r.method),
      ['POST'],
    );
  });

  it(
    'does not send a form again that is sent while the cookie changes',
    slow,
    async () => {
      const { requests, routes } = extension.sites;
      let pages = 0;
      routes.set('www.aliexpress.com/', (request, response) => {
        const sent = request.method === 'POST';
        response.writeHead(200, {
          'content-type': 'text/html',
          ...(!sent && {
            'set-cookie': `aep_usuc_f=${NL}; Domain=.aliexpress.com; Path=/; Max-Age=3600`,
          }),
        });
        response.end(
          `<!doctype html><body>${sent ? 'sent' : ''}<form method="post" action="/">
           <input type="hidden" name="page" value="${++pages}"></form>
         ${sent ? '' : '<script>document.forms[0].submit()</script>'}</body>`,
        );
      });
      for (let i = 1; i <= 10; i++) {
        await extension.evaluate(() =>
          (globalThis.browser ?? chrome).storage.session.clear(),
        );
        requests.length = 0;
        const tab = await extension.openTab();
        await tab.page.goto(ALI, { waitUntil: [] }).catch(() => {});
        await waitFor(
          async () => (await tab.text()).includes('sent'),
          'the form is sent',
        );
        await extension.sites.quiet();
        // If the page of the form is loaded again, it sends a new form by itself. The same
        // form twice is the browser repeating one.
        const forms = requests.filter((r) => r.method === 'POST').map((r) => r.body);
        assert.deepEqual(forms, [...new Set(forms)], `attempt ${i}`);
      }
    },
  );

  it('does nothing on a site that is off', slow, async () => {
    aliexpress();
    await extension.store({ sites: { aliexpress: 'off' } });
    await extension.openTab(ALI);
    await extension.sites.quiet();
    assert.equal(loads(ALI), 1);
    assert.equal((await cookie(ALI, 'aep_usuc_f')).value, NL);
  });

  it('switches again after "Turn on" in the settings', slow, async () => {
    aliexpress();
    const tab = await extension.openTab(ALI);
    await shows(tab, EN);
    await press(tab, 'never', NL);
    const options = await extension.openTab();
    await options.visit(`${extension.base}/options.html`);
    await waitFor(() => options.page.$('#answers li button'), 'the answer is listed');
    await options.page.click('#answers li button');
    await waitFor(async () => !(await options.page.$('#answers li')), 'it is gone');
    await tab.visit(ALI);
    await shows(tab, EN);
  });

  it('adds a cookie that is absent, and "Not on" takes it away', slow, async () => {
    site('www.amazon.nl/', 'lc-acbnl');
    const tab = await extension.openTab(AMAZON);
    await shows(tab, 'en_GB');
    const { value, domain, secure, expirationDate } = await cookie(AMAZON, 'lc-acbnl');
    assert.deepEqual([value, domain, secure], ['en_GB', '.amazon.nl', true]);
    assert.ok(expirationDate > Date.now() / 1000 + 300 * 24 * 60 * 60);
    await press(tab, 'never', 'none');
    assert.equal(await cookie(AMAZON, 'lc-acbnl'), null);
  });

  // What Puppeteer calls a browser context is a container in Firefox.
  it('"Not on" a site counts in every container', {
    ...slow,
    skip: BROWSER !== 'firefox',
  }, async () => {
    site('www.amazon.nl/', 'lc-acbnl');
    const context = await extension.browser.createBrowserContext();
    const contained = await extension.openTab(AMAZON, { context });
    const shows = (tab, text) =>
      waitFor(async () => (await tab.text()).includes(text), `the page shows ${text}`);
    await shows(contained, 'en_GB');
    // Not switched along: each has its own cookies.
    assert.equal(await cookie(AMAZON, 'lc-acbnl'), null);
    const plain = await extension.openTab(AMAZON);
    await shows(plain, 'en_GB');

    const popup = await plain.popup();
    await popup.shows('original', 'never', 'pause');
    await popup.click('never');
    await shows(plain, 'none');
    await popup.close();
    await contained.visit(AMAZON);
    await shows(contained, 'none');
    await context.close();
  });
});
