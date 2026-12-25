import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { DUTCH, ELSEWHERE, ENGLISH, ikea, NETFLIX_EN, NETFLIX_NL } from './fixtures.mjs';
import { BROWSER, startExtension, waitFor } from './harness.mjs';

const slow = { timeout: 30_000 };

describe(`redirects in ${BROWSER}`, { timeout: 120_000 }, () => {
  let extension;
  let sites;

  before(async () => {
    extension = await startExtension({ sites: true });
    sites = extension.sites;
  });
  after(() => extension?.close());
  beforeEach(() => extension.reset());

  it('does nothing before it is set up', slow, async () => {
    sites.page(
      'start.example/',
      `<a id="link" href="${ikea('nl')}">link</a>
       <a id="new" href="${NETFLIX_NL}" target="_blank">new tab</a>`,
    );
    const tab = await extension.openTab(ikea('nl'));
    await tab.visit(ELSEWHERE);
    await tab.click('#link');
    await tab.landsOn(ikea('nl'));
    await tab.visit(ELSEWHERE);
    await tab.click('#new');
    await extension.findTab(NETFLIX_NL);
    assert.deepEqual(await extension.dynamicRules(), []);
    assert.equal(await tab.badge(), '');
  });

  it('opens a typed address in the preferred version', slow, async () => {
    await extension.configure({ settings: ENGLISH });
    const table = [
      [
        ikea('nl', 'cat/a%20b?q=1&r=%2Fnl%2F#part'),
        ikea('en', 'cat/a%20b?q=1&r=%2Fnl%2F#part'),
      ],
      [NETFLIX_NL, NETFLIX_EN],
      ['https://www.klm.nl/information?x=1', 'https://www.klm.nl/en/information?x=1'],
      ['https://www.apple.com/nl/iphone/', 'https://www.apple.com/ie/iphone/'],
      ['https://www.kayak.nl/flights#f', 'https://www.kayak.ie/flights#f'],
      [
        'https://www.rabobank.nl/particulieren/betalen',
        'https://www.rabobank.nl/en/personal/payments',
      ],
      [
        'https://www.expedia.nl/Hotels?a=1#f',
        'https://www.expedia.nl/Hotels?a=1&langid=2057#f',
      ],
      [
        'https://www.booking.com/x.nl.html?a=1',
        'https://www.booking.com/x.en-gb.html?a=1',
      ],
    ];
    const tab = await extension.openTab();
    for (const [from, to] of table) {
      sites.requests.length = 0;
      await tab.visit(from, to);
      // The original never reaches the site. The part after "#" is never sent.
      assert.deepEqual(sites.urls(), [to.split('#')[0]], from);
    }
  });

  it('opens a followed link and a new tab in the preferred version', slow, async () => {
    sites.page(
      'start.example/',
      `<a id="link" href="${ikea('nl', 'a?b=1#c')}">link</a>
       <a id="new" href="${NETFLIX_NL}" target="_blank">new tab</a>`,
    );
    await extension.configure({ settings: ENGLISH });
    const tab = await extension.openTab(ELSEWHERE);
    await tab.click('#new');
    await extension.findTab(NETFLIX_EN);
    await tab.click('#link');
    await tab.landsOn(ikea('en', 'a?b=1#c'));
    assert.ok(!sites.urls().includes(NETFLIX_NL), 'the original was asked for');
    assert.ok(!sites.urls().includes(ikea('nl', 'a?b=1')), 'the original was asked for');
  });

  it('goes back to the page before, not to the original', slow, async () => {
    sites.page('start.example/', `<a id="link" href="${ikea('nl')}">link</a>`);
    await extension.configure({ settings: ENGLISH });
    const tab = await extension.openTab(ELSEWHERE);
    await tab.click('#link');
    await tab.landsOn(ikea('en'));
    sites.requests.length = 0;
    await tab.page.goBack({ timeout: 5000 }).catch(() => {});
    await tab.landsOn(ELSEWHERE);
    await sites.quiet();
    assert.equal(await tab.url(), ELSEWHERE);
    assert.ok(!sites.urls().includes(ikea('nl')));
  });

  it('leaves a form post alone', slow, async () => {
    const action = ikea('nl', 'search?x=1');
    sites.page(
      'start.example/',
      `<form method="post" action="${action}">
         <input name="q" value="chair"><button id="send">send</button></form>`,
    );
    await extension.configure({ settings: ENGLISH });
    const tab = await extension.openTab(ELSEWHERE);
    sites.requests.length = 0;
    await tab.click('#send');
    await tab.landsOn(action);
    assert.deepEqual(sites.requests, [{ url: action, method: 'POST', body: 'q=chair' }]);
  });

  it(
    'leaves login, account and shop pages, frames and unknown sites alone',
    slow,
    async () => {
      await extension.configure({ settings: ENGLISH });
      const tab = await extension.openTab();
      for (const address of [
        ikea('nl', 'login?next=%2F'),
        'https://www.klm.nl/account/bookings',
        'https://www.kayak.nl/signin',
        'https://www.apple.com/nl/shop/buy-iphone',
        'https://www.ikea.com.example/nl/nl/x',
      ]) {
        await tab.visit(address);
        assert.equal(await tab.badge(), '', address);
      }

      sites.page('start.example/', `<iframe src="${ikea('nl', 'frame')}"></iframe>`);
      sites.requests.length = 0;
      await tab.visit(ELSEWHERE);
      await waitFor(() => sites.requests.length > 1, 'the frame is asked for');
      assert.deepEqual(sites.urls(), [ELSEWHERE, ikea('nl', 'frame')]);
      assert.equal(await tab.badge(), '');
    },
  );

  it('follows a change of the settings without a restart', slow, async () => {
    await extension.configure({ settings: ENGLISH });
    const tab = await extension.openTab();
    await tab.visit(NETFLIX_NL, NETFLIX_EN);

    await extension.change({ settings: DUTCH });
    const other = await extension.openTab();
    await other.visit(NETFLIX_EN, NETFLIX_NL);

    await extension.store({ settings: null });
    await waitFor(async () => (await extension.dynamicRules()).length === 0, 'no rules');
    await other.visit(NETFLIX_EN);
  });

  for (const storeChange of ['never', 'ask']) {
    it(`stays in the same shop when the setting is "${storeChange}"`, slow, async () => {
      await extension.configure({ settings: { ...ENGLISH, storeChange } });
      const tab = await extension.openTab();
      await tab.visit(ikea('nl'), ikea('en'));
      await tab.visit('https://www.kayak.nl/flights');
      await tab.visit('https://www.apple.com/nl/iphone/');
    });
  }

  it('ends in the last state after quick changes', slow, async () => {
    for (let i = 0; i < 10; i++) {
      await extension.store({ settings: i % 2 ? DUTCH : ENGLISH, paused: i % 3 === 0 });
    }
    await extension.store({
      settings: ENGLISH,
      paused: false,
      sites: { ikea: 'off' },
    });
    // Long enough for every change that is still waiting its turn.
    await new Promise((resolve) => setTimeout(resolve, 700));
    const tab = await extension.openTab();
    await tab.visit(ikea('nl'));
    await tab.visit(NETFLIX_NL, NETFLIX_EN);
  });

  const invalid = [
    'nonsense',
    42,
    [],
    {},
    { ...ENGLISH, languages: 'en' },
    { ...ENGLISH, languages: ['not a language!'] },
    { ...ENGLISH, home: 7 },
    { ...ENGLISH, fallback: 'IE' },
    { ...ENGLISH, storeChange: 'maybe' },
  ];

  it('treats settings that are not valid as not set up', slow, async () => {
    const tab = await extension.openTab();
    for (const settings of invalid) {
      await extension.configure({ settings: ENGLISH });
      await extension.store({ settings });
      await waitFor(
        async () => (await extension.dynamicRules()).length === 0,
        `no rules for ${JSON.stringify(settings)}`,
      );
    }
    await tab.visit(ikea('nl'));
    const popup = await tab.popup();
    const { body } = await popup.holds([], ['never', 'pause']);
    assert.match(body, /set.?up|language/i);
    await popup.close();

    await extension.configure({ settings: ENGLISH });
    await tab.visit(NETFLIX_NL, NETFLIX_EN);
  });

  it('keeps working with other stored nonsense', slow, async () => {
    for (const values of [
      { sites: 'ikea' },
      { sites: ['ikea'] },
      { sites: { ikea: true, netflix: 'sometimes', 'no-such-site': 'off' } },
      // The key of an earlier version means nothing now.
      { off: ['ikea'], paused: 'nonsense' },
    ]) {
      await extension.store({ paused: false, sites: {}, settings: null });
      await waitFor(async () => (await extension.dynamicRules()).length === 0, 'reset');
      await extension.store({ settings: ENGLISH, ...values });
      // Whether a "paused" that is not a boolean pauses is not specified.
      if (values.paused !== undefined) await extension.store({ paused: false });
      await waitFor(async () => (await extension.dynamicRules()).length > 0, 'rules');
      // A new tab each time: switching one address thrice in a tab makes it give up.
      const tab = await extension.openTab();
      await tab.visit(ikea('nl'), ikea('en'));
      const popup = await tab.popup();
      await popup.shows('original', 'never', 'pause');
      await popup.close();
    }
  });
});
