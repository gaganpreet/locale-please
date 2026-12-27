// The label that offers another country's site on the page itself.
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import {
  APPLE_NL,
  ASK,
  ELSEWHERE,
  ENGLISH,
  GODADDY_EN,
  GODADDY_NL,
  ikea,
} from './fixtures.mjs';
import { BROWSER, startExtension, waitFor } from './harness.mjs';

const slow = { timeout: 20_000 };
const firefox = BROWSER === 'firefox';
const DOT = '\u2022';

/**
 * For showing that a label does not come: there is nothing to wait for. A label that
 * does come is there well within this.
 */
const settle = () => new Promise((resolve) => setTimeout(resolve, 700));

const names = (label) => Object.keys(label.buttons).sort();

describe(`label in ${BROWSER}`, { timeout: 150_000 }, () => {
  let extension;
  let sites;

  before(async () => {
    extension = await startExtension({ sites: true, allowPrivate: true });
    sites = extension.sites;
  });
  after(() => extension?.close());
  beforeEach(async () => {
    await extension.reset();
    await extension.configure({ settings: ASK });
  });

  const stored = async () => (await extension.stored()).sites ?? {};
  const dot = (tab) =>
    waitFor(async () => (await tab.badge()) === DOT, 'the badge shows a dot');

  /** A new tab on the Dutch page, once its label is there. */
  const offered = async (options) => {
    const tab = await extension.openTab(GODADDY_NL, options);
    await tab.offers();
    return tab;
  };
  /** Switched with "Read in English", with the confirmation showing. */
  const switched = async () => {
    const tab = await offered();
    await tab.pressLabel('once');
    await tab.landsOn(GODADDY_EN);
    await tab.offers(/Opened in English\./);
    return tab;
  };
  /** The page stays as it is: not redirected, and no label again. */
  const leftAlone = async (tab, address) => {
    await tab.landsOn(address);
    await sites.quiet();
    assert.equal(await tab.url(), address);
    assert.equal((await tab.label())?.buttons.once, undefined, 'offered again');
  };

  it('offers the other site in a corner, and leaves the page alone', slow, async () => {
    sites.page(
      'www.godaddy.com/nl/domains',
      '<input id="name" autofocus><p id="text">Domeinen</p>',
    );
    const other = await extension.openTab(ELSEWHERE);
    const tab = await extension.openTab(GODADDY_NL);
    const label = await tab.offers();
    assert.match(label.all, /Read in English ?\(Ireland site\)/);
    assert.deepEqual(names(label), ['close', 'once']);
    assert.equal(label.buttons.close.name, "Don't offer this on godaddy.com");
    await dot(tab);
    assert.equal(await other.badge(), '');
    assert.equal(await tab.url(), GODADDY_NL);

    const [focus, height] = await tab.page.evaluate(() => [
      document.activeElement.id,
      innerHeight,
    ]);
    assert.equal(focus, 'name', 'the label took focus');
    assert.ok(label.buttons.once.left < 80, 'not on the left');
    assert.ok(label.buttons.once.bottom > height - 80, 'not at the bottom');
    const where = () =>
      tab.page.evaluate(() => {
        const { x, y } = document.getElementById('text').getBoundingClientRect();
        return [x, y, document.documentElement.scrollHeight];
      });
    const withLabel = await where();
    await tab.page.evaluate(() => document.querySelector('locale-please').remove());
    assert.deepEqual(await where(), withLabel, 'the label moves the page');
  });

  it('stays usable on a page with hostile styles, 320px wide', slow, async () => {
    sites.page(
      'www.godaddy.com/nl/domains',
      `<style>
         *:not(html, head, body, style) {
           display: none !important; visibility: hidden !important;
           opacity: 0 !important; pointer-events: none !important;
           transform: translateX(-3000px) !important; font-size: 90px !important;
           position: static !important; width: 3000px !important;
         }
         html, body { font-size: 90px !important; }
         button, span { color: transparent !important; }
       </style>hallo`,
    );
    const tab = await extension.openTab();
    await tab.page.setViewport({ width: 320, height: 640 });
    await tab.visit(GODADDY_NL);
    const { buttons } = await tab.offers();
    for (const [name, box] of Object.entries(buttons)) {
      assert.ok(box.left >= 0 && box.right <= 320, `${name} is off the screen`);
      assert.ok(box.top >= 0 && box.bottom <= 640, `${name} is off the screen`);
      assert.ok(box.bottom - box.top < 80, `${name} took the page's font size`);
    }
    // A real click lands, so nothing of the page's styles is in the way.
    await tab.pressLabel('once');
    await tab.landsOn(GODADDY_EN);
  });

  it('cannot be triggered by a script', slow, async () => {
    const tab = await offered();
    // What the page itself can do with the label.
    const reached = await tab.page.evaluate(() => {
      const host = document.querySelector('locale-please');
      for (const type of ['pointerdown', 'mousedown', 'mouseup', 'click']) {
        host.dispatchEvent(new MouseEvent(type, { bubbles: true, composed: true }));
      }
      return { root: Boolean(host.shadowRoot), children: host.childElementCount };
    });
    assert.deepEqual(reached, { root: false, children: 0 });
    // Events that no person made are ignored, even on the button itself.
    await tab.label('once');
    await tab.label('close');
    await settle();
    assert.equal(await tab.url(), GODADDY_NL);
    assert.deepEqual(await stored(), {});
    assert.deepEqual(names(await tab.label()), ['close', 'once']);
  });

  it('offers a country that is not listed, also without "ask"', slow, async () => {
    for (const storeChange of ['ask', 'always']) {
      await extension.store({ settings: { ...ASK, fallback: [], storeChange } });
      await settle();
      const tab = await extension.openTab(GODADDY_NL);
      assert.match((await tab.offers()).all, /\(Ireland site\)/);
    }
    // The answer allows that country for this site.
    const tab = await switched();
    await tab.pressLabel('always');
    await tab.offers(/will open in English/);
    await (await extension.openTab()).visit(GODADDY_NL, GODADDY_EN);
  });

  it('does not come where there is nothing to offer', slow, async () => {
    sites.page('start.example/', `<iframe src="${GODADDY_NL}"></iframe>`);
    const addresses = [
      // The same store: switched without a question.
      [ikea('nl'), ikea('en'), 'EN'],
      [ELSEWHERE],
      // Pages that are never redirected.
      ['https://www.godaddy.com/nl/login'],
      ['https://www.apple.com/nl/shop/buy-iphone'],
    ];
    const tabs = [];
    for (const [from, to = from, badge = ''] of addresses) {
      const tab = await extension.openTab();
      await tab.visit(from, to);
      tabs.push([tab, to, badge]);
    }
    // By the time a later page has its label, the others would have theirs.
    await offered();
    await settle();
    for (const [tab, address, badge] of tabs) {
      assert.equal(await tab.label(), null, address);
      assert.equal(await tab.badge(), badge, address);
    }
    // Nor inside the frame on the other page.
    const frame = tabs[1][0].page.frames().find((f) => f.url() === GODADDY_NL);
    assert.ok(frame, 'the frame did not load');
    assert.equal(await frame.$('locale-please'), null);
  });

  for (const [when, values] of [
    ['the setting is "never"', { settings: { ...ASK, storeChange: 'never' } }],
    ['paused', { paused: true }],
  ]) {
    it(`does not come when ${when}`, slow, async () => {
      await extension.store(values);
      // Rules change or go, and nothing on a page tells when they have.
      await settle();
      const tab = await extension.openTab(GODADDY_NL);
      await settle();
      assert.equal(await tab.label(), null);
      assert.equal(await tab.badge(), '');
    });
  }

  it('does not come with suggestions off, but the badge says so', slow, async () => {
    await extension.store({ settings: { ...ASK, suggestions: false } });
    const tab = await extension.openTab(GODADDY_NL);
    await dot(tab);
    await settle();
    assert.equal(await tab.label(), null);
  });

  it('does not come on a site that is off', slow, async () => {
    // With "ask" there are no redirect rules for this site to watch.
    await extension.store({ sites: { godaddy: 'off' } });
    await settle();
    const tab = await extension.openTab(GODADDY_NL);
    const control = await extension.openTab(APPLE_NL);
    await control.offers();
    await settle();
    assert.equal(await tab.label(), null);
    assert.equal(await tab.badge(), '');
  });

  it('does not come when the site is set to "always"', slow, async () => {
    await extension.change({ sites: { godaddy: 'always' } });
    const tab = await extension.openTab();
    await tab.visit(GODADDY_NL, GODADDY_EN);
    await settle();
    assert.equal(await tab.label(), null);
  });

  it('comes once per tab and site', slow, async () => {
    const tab = await offered();
    for (const again of [
      () => tab.visit('https://www.godaddy.com/nl/email'),
      () => tab.page.reload({ timeout: 5000 }),
    ]) {
      await again();
      await dot(tab);
      await settle();
      assert.equal(await tab.label(), null);
    }
    await tab.visit(APPLE_NL);
    await tab.offers();
    await offered();
  });

  it('"Read in English" switches this once, and "Undo" goes back', slow, async () => {
    const tab = await switched();
    const label = await tab.label();
    assert.equal(label.message, 'Opened in English.');
    assert.deepEqual(names(label), ['always', 'undo']);
    assert.match(label.buttons.always.name, /Always do this/);
    assert.deepEqual(await stored(), {});

    await tab.pressLabel('undo');
    await leftAlone(tab, GODADDY_NL);
    await tab.page.reload({ timeout: 5000 });
    await leftAlone(tab, GODADDY_NL);
    await dot(tab);
    // Nothing was remembered.
    await offered();
    assert.deepEqual(await stored(), {});
  });

  it('"Always do this" is remembered, and can be undone', slow, async () => {
    const tab = await switched();
    await tab.pressLabel('always');
    const label = await tab.offers(/will open in English/);
    assert.equal(label.message, 'godaddy.com will open in English.');
    assert.deepEqual(names(label), ['undo']);
    assert.deepEqual(await stored(), { godaddy: 'always' });
    const other = await extension.openTab();
    await other.visit(GODADDY_NL, GODADDY_EN);

    await tab.pressLabel('undo');
    await leftAlone(tab, GODADDY_NL);
    assert.deepEqual(await stored(), {});
    await offered();
  });

  it('the close button turns the site off, and can be undone', slow, async () => {
    const tab = await offered();
    await tab.pressLabel('close');
    const label = await tab.offers(/Won't offer/);
    assert.equal(label.message, "Won't offer this on godaddy.com.");
    assert.deepEqual(names(label), ['undo']);
    assert.deepEqual(await stored(), { godaddy: 'off' });
    assert.equal(await tab.url(), GODADDY_NL);
    await waitFor(async () => (await tab.badge()) === '', 'no dot');

    await tab.pressLabel('undo');
    await waitFor(async () => !(await stored()).godaddy, 'the answer is taken back');
    await leftAlone(tab, GODADDY_NL);
    await offered();
  });

  const bounces = {
    'over HTTP': () => sites.redirect('www.godaddy.com/en/domains', GODADDY_NL),
    'by script': () =>
      sites.page(
        'www.godaddy.com/en/domains',
        `<script>location.replace(${JSON.stringify(GODADDY_NL)})</script>`,
      ),
  };
  for (const [how, bounce] of Object.entries(bounces)) {
    it(`does not loop when the site sends you back ${how}`, slow, async () => {
      bounce();
      const tab = await offered();
      sites.requests.length = 0;
      await tab.pressLabel('once');
      await waitFor(() => sites.requests.length > 0, 'the switch is tried');
      await sites.quiet();
      await leftAlone(tab, GODADDY_NL);
      assert.equal(await tab.text(), GODADDY_NL);
      assert.ok(sites.requests.length <= 4, `${sites.requests.length} requests`);
    });
  }

  it('says so when the site sends you back', slow, async () => {
    sites.redirect('www.godaddy.com/en/domains', GODADDY_NL);
    const tab = await offered();
    await tab.pressLabel('once');
    const label = await tab.offers(/godaddy\.com sent you back\./);
    assert.deepEqual(names(label), []);
    const popup = await tab.popup();
    assert.match((await popup.shows('once', 'never', 'pause')).body, /sent you back/);
    await popup.close();
  });

  it('waits in a tab that is not in view', { timeout: 30_000 }, async () => {
    const tab = await offered();
    const front = await extension.openTab(ELSEWHERE);
    await front.page.bringToFront();
    await new Promise((resolve) => setTimeout(resolve, 9000));
    assert.ok(await tab.label(), 'gone before it was seen');
  });

  // Windows of their own, so that each one counts down while the others are in use.
  it('goes after 8 seconds, but not while hovered or focused', {
    timeout: 45_000,
  }, async () => {
    const window = { window: true };
    const idle = await offered(window);
    const since = Date.now();

    const confirmed = await offered(window);
    await confirmed.pressLabel('once');
    await confirmed.mouseAway();
    await confirmed.landsOn(GODADDY_EN);
    await confirmed.offers(/Opened in English/);

    const hovered = await offered(window);
    const { x, y } = (await hovered.label()).buttons.once;
    await hovered.page.mouse.move(x, y);

    const focused = await offered(window);
    await focused.page.bringToFront();
    await focused.page.keyboard.press('Tab');
    await waitFor(
      async () => (await focused.label())?.focused,
      'the keyboard reaches the label',
    );
    const held = Date.now();

    await idle.noLabel(11_000);
    const lasted = Date.now() - since;
    assert.ok(lasted > 6500 && lasted < 11_000, `lasted ${lasted} ms`);
    await confirmed.noLabel(11_000);

    // Nothing to wait for: the other two must still be there after their 8 seconds.
    await new Promise((resolve) => setTimeout(resolve, held + 9500 - Date.now()));
    assert.ok(await hovered.label(), 'gone while hovered');
    assert.ok(await focused.label(), 'gone while it has focus');

    await hovered.page.bringToFront();
    await hovered.mouseAway();
    await focused.page.bringToFront();
    await focused.page.mouse.click(500, 100);
    await Promise.all([hovered.noLabel(11_000), focused.noLabel(11_000)]);
    // Gone, and still on offer in the toolbar.
    await dot(hovered);
  });

  // Puppeteer can print-style a page only in Chromium.
  it('is not printed', { ...slow, skip: firefox }, async () => {
    const tab = await offered();
    await tab.page.emulateMediaType('print');
    await tab.noLabel();
    await tab.page.emulateMediaType();
  });

  it('saves nothing from a private window', slow, async () => {
    const tab = await extension.openPrivateTab();
    await tab.visit(GODADDY_NL);
    const label = await tab.offers();
    assert.deepEqual(names(label), ['close', 'once']);
    assert.equal(label.buttons.close.name, 'Close');

    await tab.pressLabel('once');
    await tab.landsOn(GODADDY_EN);
    const after = await tab.offers(/Opened in English/);
    assert.deepEqual(names(after), ['undo'], 'no "Always do this"');
    await tab.pressLabel('undo');
    await leftAlone(tab, GODADDY_NL);

    const other = await extension.openPrivateTab();
    await other.visit(GODADDY_NL);
    await other.offers();
    await other.pressLabel('close');
    await other.noLabel();
    assert.equal(await other.url(), GODADDY_NL);
    assert.deepEqual(await stored(), {});
  });

  it('does not come after a switch that needed no question', slow, async () => {
    await extension.change({ settings: ENGLISH });
    const tab = await extension.openTab();
    await tab.visit(APPLE_NL, 'https://www.apple.com/ie/iphone/');
    await settle();
    assert.equal(await tab.label(), null);
    assert.equal(await tab.badge(), 'EN');
  });

  // Only Chromium lets a test act as a phone.
  it('waits on a phone until the page is touched', {
    timeout: 40_000,
    skip: firefox,
  }, async () => {
    const tab = await extension.openTab();
    await tab.page.setViewport({
      width: 400,
      height: 800,
      isMobile: true,
      hasTouch: true,
    });
    await tab.visit(GODADDY_NL);
    await tab.offers();
    await new Promise((resolve) => setTimeout(resolve, 10_000));
    assert.ok(await tab.label(), 'gone before the page was touched');
    await tab.page.touchscreen.tap(200, 300);
    await settle();
    assert.ok(await tab.label(), 'gone right after the touch');
    await tab.noLabel(11_000);
  });

  it('shows the page after a choice in the popup on a phone', {
    ...slow,
    skip: firefox,
  }, async () => {
    const tab = await extension.openTab();
    await tab.visit(GODADDY_NL);
    await tab.offers();
    const popup = await tab.popup();
    await popup.page.setViewport({
      width: 400,
      height: 800,
      isMobile: true,
      hasTouch: true,
    });
    await popup.click('pause');
    await settle();
    assert.equal(popup.page.isClosed(), false, 'closed by "Pause everywhere"');
    await popup.click('pause');
    await popup.shows('once', 'always', 'never', 'pause');
    // The page can be gone before the click is answered.
    await popup.click('once').catch(() => {});
    await tab.landsOn(GODADDY_EN);
    await settle();
    assert.equal(popup.page.isClosed(), true, 'still covers the page');
  });

  // Test tools cannot press a shortcut of the browser itself, and only Chromium lets a test
  // send the command in its place.
  it('switches there and back with the shortcut', {
    ...slow,
    skip: firefox,
  }, async () => {
    const target = await extension.browser.waitForTarget(
      (one) => one.type() === 'service_worker',
    );
    const worker = await target.worker();
    const press = (tab) =>
      worker.evaluate(async (id) => {
        chrome.commands.onCommand.dispatch('switch', await chrome.tabs.get(id));
      }, tab.id);

    const tab = await offered();
    await press(tab);
    await tab.landsOn(GODADDY_EN);
    await press(tab);
    await tab.landsOn(GODADDY_NL);
    await press(tab);
    await tab.landsOn(GODADDY_EN);

    await tab.visit(ELSEWHERE);
    await press(tab);
    await tab.offers(/^No other language to offer here/);

    await extension.store({ sites: { godaddy: 'off' } });
    await tab.visit(GODADDY_NL);
    await press(tab);
    await tab.offers(/^Turned off on godaddy\.com/);
    assert.equal(await tab.url(), GODADDY_NL);
  });
});
