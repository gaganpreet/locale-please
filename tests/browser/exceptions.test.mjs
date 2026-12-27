import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { ELSEWHERE, ENGLISH, ikea, NETFLIX_EN, NETFLIX_NL } from './fixtures.mjs';
import { BROWSER, startExtension, waitFor } from './harness.mjs';

const slow = { timeout: 20_000 };
const firefox = BROWSER === 'firefox';

/** Clicks a button in the popup of a tab, and waits for the tab to arrive. */
async function press(tab, button, shown, arrivesAt) {
  const popup = await tab.popup();
  // Whether "Not on this site" is also offered next to "Use my language" is open.
  await popup.holds(shown, button === 'back' ? ['never'] : []);
  await popup.click(button);
  if (arrivesAt) await tab.landsOn(arrivesAt);
  return popup;
}

describe(`exceptions in ${BROWSER}`, { timeout: 120_000 }, () => {
  let extension;
  let sites;

  before(async () => {
    extension = await startExtension({ sites: true });
    sites = extension.sites;
  });
  after(() => extension?.close());
  beforeEach(async () => {
    await extension.reset();
    await extension.configure({ settings: ENGLISH });
  });

  const switched = async (rest) => {
    const tab = await extension.openTab();
    await tab.visit(ikea('nl', rest), ikea('en', rest));
    return tab;
  };

  it('"Show original" opens the asked address, in this tab only', slow, async () => {
    const rest = 'a/b?q=1&r=2#part';
    const tab = await switched(rest);

    const popup = await tab.popup();
    const { body } = await popup.shows('original', 'never', 'pause');
    assert.match(body, /Dutch/);
    assert.match(body, /English/);
    await popup.click('original');
    await tab.landsOn(ikea('nl', rest));
    await popup.close();
    assert.equal(await tab.badge(), '');

    const [rule, ...more] = await extension.sessionRules();
    assert.deepEqual(more, []);
    assert.equal(rule.action.type, 'allow');
    assert.deepEqual(rule.condition.tabIds, [tab.id]);
    assert.deepEqual(rule.condition.resourceTypes, ['main_frame']);

    await tab.visit(ikea('nl', 'other'));
    const after = await tab.popup();
    await after.holds(['back', 'pause'], ['never']);
    assert.match(await after.text('back'), /my language/i);
    await after.close();

    // Only this site, and only this tab.
    await tab.visit(NETFLIX_NL, NETFLIX_EN);
    const other = await extension.openTab();
    await other.visit(ikea('nl', rest), ikea('en', rest));
  });

  it('"Use my language" switches this tab again', slow, async () => {
    const tab = await switched('p?q=1');
    await (
      await press(tab, 'original', ['original', 'never', 'pause'], ikea('nl', 'p?q=1'))
    ).close();
    await (await press(tab, 'back', ['back', 'pause'], ikea('en', 'p?q=1'))).close();
    assert.deepEqual(await extension.sessionRules(), []);
    await tab.visit(ikea('nl', 'next'), ikea('en', 'next'));
  });

  it('forgets an exception when its tab closes', slow, async () => {
    const tab = await switched('p');
    await (
      await press(tab, 'original', ['original', 'never', 'pause'], ikea('nl', 'p'))
    ).close();
    assert.equal((await extension.sessionRules()).length, 1);
    await tab.page.close();
    await waitFor(
      async () => (await extension.sessionRules()).length === 0,
      'the exception is removed',
    );
  });

  it(
    '"Not on this site" turns one site off everywhere, until turned on',
    slow,
    async () => {
      const tab = await switched('p');
      const popup = await tab.popup();
      await popup.shows('original', 'never', 'pause');
      assert.match(await popup.text('never'), /not on/i);
      await popup.click('never');
      await tab.landsOn(ikea('nl', 'p'));
      await popup.close();
      assert.deepEqual((await extension.stored()).sites, { ikea: 'off' });

      const other = await extension.openTab();
      await other.visit(ikea('nl', 'q'));
      await other.visit(NETFLIX_NL, NETFLIX_EN);

      const off = await tab.popup();
      const { status, shown } = await off.read();
      assert.ok(status && !shown.includes('original'), status);
      await off.turnOn();
      await tab.landsOn(ikea('en', 'p'));
      await off.close();
      assert.deepEqual((await extension.stored()).sites ?? {}, {});
      await other.visit(ikea('nl', 'r'), ikea('en', 'r'));
    },
  );

  it('keeps a site off that had no rule when it was turned off', slow, async () => {
    await extension.change({ sites: { 'ikea.com': 'off' } });
    const tab = await extension.openTab();
    await tab.visit(ikea('nl', 'p'));
    await sites.quiet();
    assert.equal(await tab.url(), ikea('nl', 'p'));
    const popup = await tab.popup();
    await popup.turnOn();
    await tab.landsOn(ikea('en', 'p'));
    await popup.close();
    assert.deepEqual((await extension.stored()).sites ?? {}, {});
  });

  it('"Pause everywhere" stops all switching, until resumed', slow, async () => {
    const tab = await switched('p');
    const popup = await tab.popup();
    await popup.shows('original', 'never', 'pause');
    assert.match(await popup.text('pause'), /pause/i);
    await popup.click('pause');
    await waitFor(async () => (await extension.dynamicRules()).length === 0, 'no rules');
    await popup.close();
    assert.equal((await extension.stored()).paused, true);

    const other = await extension.openTab();
    await other.visit(ikea('nl', 'q'));
    await other.visit(NETFLIX_NL);

    const paused = await other.popup();
    await waitFor(async () => /resume/i.test(await paused.text('pause')), '"Resume"');
    assert.match((await paused.read()).status, /paus/i);
    await paused.click('pause');
    await waitFor(async () => (await extension.dynamicRules()).length > 0, 'rules');
    await paused.close();
    assert.equal((await extension.stored()).paused, false);
    await other.visit(ikea('nl', 'r'), ikea('en', 'r'));
  });

  it("respects the site's own language switcher", slow, async () => {
    // The address that the tab is on has a part after "#"; the link does not.
    sites.page('www.ikea.com/nl/en/x', `<a id="nl" href="${ikea('nl')}">Nederlands</a>`);
    sites.page(
      'www.ikea.com/nl/nl/x',
      `<a id="more" href="${ikea('nl', 'more')}">meer</a>`,
    );
    const tab = await extension.openTab();
    await tab.visit(ikea('nl', 'x#top'), ikea('en', 'x#top'));
    await tab.click('#nl');
    await tab.landsOn(ikea('nl'));
    // The tab stays in Dutch from here on.
    await tab.click('#more');
    await tab.landsOn(ikea('nl', 'more'));
    const popup = await tab.popup();
    await popup.holds(['back', 'pause'], ['never']);
    await popup.close();

    const other = await extension.openTab();
    await other.visit(ikea('nl', 'more'), ikea('en', 'more'));
  });

  it('says so when an address that is typed again stays as it is', slow, async () => {
    const tab = await switched('p');
    await tab.visit(ikea('nl', 'p'));
    const label = await tab.offers(/Showing the Dutch page\. ?Use English/);
    assert.deepEqual(Object.keys(label.buttons), ['back']);
    await tab.pressLabel('back');
    await tab.landsOn(ikea('en', 'p'));
    assert.deepEqual(await extension.sessionRules(), []);
    await tab.visit(ikea('nl', 'next'), ikea('en', 'next'));
  });

  it('does not say so on a page in yet another language', slow, async () => {
    const tab = await switched('p');
    // The site itself sends the original on to the other version.
    sites.redirect('www.ikea.com/nl/nl/p', ikea('en', 'p'));
    await tab.page.goto(ikea('nl', 'p'), { timeout: 5000 }).catch(() => {});
    await tab.landsOn(ikea('en', 'p'));
    await sites.quiet();
    assert.equal((await extension.sessionRules()).length, 1, 'did not step aside');
    await tab.visit('https://www.ikea.com/de/de/');
    await new Promise((resolve) => setTimeout(resolve, 700));
    assert.equal(await tab.label(), null);
  });

  it(
    'does not say so without suggestions, or when the user asked for it',
    slow,
    async () => {
      const asked = await switched('p');
      await (
        await press(asked, 'original', ['original', 'never', 'pause'], ikea('nl', 'p'))
      ).close();
      await extension.store({ settings: { ...ENGLISH, suggestions: false } });
      const quiet = await switched('q');
      await quiet.visit(ikea('nl', 'q'));
      await sites.quiet();
      await new Promise((resolve) => setTimeout(resolve, 700));
      assert.equal(await asked.label(), null);
      assert.equal(await quiet.label(), null);
    },
  );

  it('is not confused by a home page without a language', slow, async () => {
    sites.redirect('www.netflix.com/', 'https://www.netflix.com/nl/');
    sites.page(
      'www.netflix.com/nl-en/',
      '<a id="home" href="https://www.netflix.com/">home</a>',
    );
    const tab = await extension.openTab();
    await tab.visit('https://www.netflix.com/nl/', 'https://www.netflix.com/nl-en/');
    sites.requests.length = 0;
    await tab.click('#home');
    await waitFor(() => sites.requests.length > 1, 'the home page is asked for');
    await sites.quiet();
    assert.equal(await tab.url(), 'https://www.netflix.com/nl-en/');
    assert.deepEqual(await extension.sessionRules(), []);
  });

  it('follows a site that changes its address without loading', slow, async () => {
    const tab = await switched('p');
    // Only the query: still the page that was switched.
    await tab.page.evaluate(() => history.replaceState(null, '', '?clean=1'));
    await tab.landsOn(ikea('en', 'p?clean=1'));
    let popup = await tab.popup();
    assert.match(
      (await popup.shows('original', 'never', 'pause')).body,
      /Dutch.*English|English.*Dutch/,
    );
    await popup.close();

    for (const path of ['/nl/en/other', '/nl/nl/other', '/elsewhere']) {
      await tab.page.evaluate((to) => history.pushState(null, '', to), path);
      await waitFor(async () => (await tab.badge()) === '', 'no badge');
      popup = await tab.popup();
      assert.match(
        (await popup.shows('never', 'pause')).body,
        /nothing|page is in English/i,
        path,
      );
      await popup.close();
    }
  });

  it('offers "Use my language" only where it helps', slow, async () => {
    const tab = await switched('p');
    await (
      await press(tab, 'original', ['original', 'never', 'pause'], ikea('nl', 'p'))
    ).close();
    await extension.change({ paused: true });
    const popup = await tab.popup();
    await popup.holds(['pause'], ['never']);
    await popup.close();
  });

  it(
    'steps aside again after "Use my language" on a site that sends you back',
    slow,
    async () => {
      sites.redirect('www.ikea.com/nl/en/x', ikea('nl'));
      const tab = await extension.openTab();
      await tab.visit(ikea('nl'));
      sites.requests.length = 0;
      const popup = await press(tab, 'back', ['back', 'pause']);
      await waitFor(() => sites.requests.length > 1, 'the switch is tried');
      await sites.quiet();
      await popup.close();
      assert.equal(await tab.text(), ikea('nl'));
    },
  );

  it('"Use my language" is about this site only', slow, async () => {
    const tab = await switched('p');
    await (
      await press(tab, 'original', ['original', 'never', 'pause'], ikea('nl', 'p'))
    ).close();
    await tab.visit(NETFLIX_NL, NETFLIX_EN);
    await (
      await press(tab, 'original', ['original', 'never', 'pause'], NETFLIX_NL)
    ).close();
    await (await press(tab, 'back', ['back', 'pause'], NETFLIX_EN)).close();
    await tab.visit(ikea('nl', 'p'));
  });

  it('keeps switching after a reload', slow, async () => {
    const tab = await switched('p');
    for (let i = 0; i < 4; i++) {
      await tab.page.reload({ timeout: 5000 });
      await tab.landsOn(ikea('en', 'p'));
    }
    await waitFor(async () => (await tab.badge()) === 'EN', 'the badge is still there');
    const popup = await tab.popup();
    await popup.shows('original', 'never', 'pause');
    await popup.close();
    assert.deepEqual(await extension.sessionRules(), []);
    await tab.visit(ikea('nl', 'q'), ikea('en', 'q'));
  });

  const bounces = {
    'over HTTP': () => sites.redirect('www.ikea.com/nl/en/x', ikea('nl', 'x?q=1')),
    'by script': () =>
      sites.page(
        'www.ikea.com/nl/en/x',
        `<script>location.replace(${JSON.stringify(ikea('nl', 'x?q=1'))})</script>`,
      ),
  };
  for (const [how, bounce] of Object.entries(bounces)) {
    it(
      `ends on a readable original when the site sends you back ${how}`,
      slow,
      async () => {
        bounce();
        const tab = await extension.openTab();
        await tab.visit(ikea('nl', 'x?q=1'));
        await sites.quiet();
        assert.equal(await tab.url(), ikea('nl', 'x?q=1'));
        assert.equal(await tab.text(), ikea('nl', 'x?q=1'));
        // A browser gives up on a loop after about 20 requests.
        assert.ok(sites.requests.length <= 25, `${sites.requests.length} requests`);
      },
    );
  }

  it(
    'gives up on an address that it switched three times in ten seconds',
    slow,
    async () => {
      const tab = await extension.openTab();
      for (const expected of [ikea('en'), ikea('en'), ikea('nl')]) {
        await tab.visit(ELSEWHERE);
        await tab.visit(ikea('nl'), expected);
      }
      await tab.visit(ikea('nl', 'more'));
      const other = await extension.openTab();
      await other.visit(ikea('nl'), ikea('en'));
    },
  );

  // Firefox cannot be told to stop a background script, only to do it when idle,
  // which is why it has a browser of its own here.
  it('keeps exceptions when the background script is stopped', {
    timeout: 40_000,
  }, async () => {
    const own = await startExtension({
      sites: true,
      prefs: { 'extensions.background.idle.timeout': 1000 },
    });
    try {
      await own.configure({ settings: ENGLISH });
      const tab = await own.openTab();
      await tab.visit(ikea('nl', 'p'), ikea('en', 'p'));
      await (
        await press(tab, 'original', ['original', 'never', 'pause'], ikea('nl', 'p'))
      ).close();
      const other = await own.openTab();
      await other.visit(ikea('nl', 'o'), ikea('en', 'o'));
      // Shown once the switch is noted. A browser does not stop a script before that.
      await waitFor(async () => (await other.badge()) === 'EN', 'the switch is noted');

      await (firefox ? untilSuspended(own) : stopWorker(own));

      await tab.visit(ikea('nl', 'q'));
      const popup = await tab.popup();
      await popup.holds(['back', 'pause'], ['never']);
      await popup.close();
      const still = await other.popup();
      await still.shows('original', 'never', 'pause');
      await still.click('original');
      await other.landsOn(ikea('nl', 'o'));
      await still.close();
    } finally {
      await own.close();
    }
  });
});

async function stopWorker({ browser, base }) {
  const isWorker = (t) => t.type() === 'service_worker' && t.url().startsWith(base);
  const target = await browser.waitForTarget(isWorker, { timeout: 5000 });
  await (await target.worker()).close();
  await waitFor(() => !browser.targets().includes(target), 'the worker is gone');
}

/** Marks the background page, and waits for Firefox to replace it by a fresh one. */
async function untilSuspended({ openPopup }) {
  const page = await openPopup();
  await page.evaluate(async () => {
    (await browser.runtime.getBackgroundPage()).marked = true;
  });
  // Asking for the page wakes it and keeps it awake, so leave it alone for a while.
  for (let attempt = 0; ; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 2500));
    const marked = await page.evaluate(
      async () => (await browser.runtime.getBackgroundPage()).marked === true,
    );
    if (!marked) break;
    assert.ok(attempt < 3, 'the background script was not stopped');
  }
  await page.close();
}
