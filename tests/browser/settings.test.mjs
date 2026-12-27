// The settings page, which saves each change by itself.
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { ASK, ENGLISH, NETFLIX_EN, NETFLIX_NL } from './fixtures.mjs';
import { BROWSER, startExtension, waitFor } from './harness.mjs';

const slow = { timeout: 20_000 };

describe(`settings in ${BROWSER}`, { timeout: 90_000 }, () => {
  let extension;

  before(async () => {
    extension = await startExtension({ sites: true });
  });
  after(() => extension?.close());
  beforeEach(() => extension.reset());

  const openSettings = async () => {
    const page = await extension.openExtensionPage('options.html');
    await page.waitForFunction(
      () => document.querySelector('#home')?.options.length > 100,
      { timeout: 5000, polling: 50 },
    );
    return page;
  };
  /** The page showing what is stored. */
  const openStored = async (settings, more = {}) => {
    await extension.store({ settings, ...more });
    const page = await openSettings();
    await waitFor(
      () => page.$eval('#home', (e, home) => e.value === home, settings.home),
      'the stored settings are shown',
    );
    return page;
  };
  const settings = async () => (await extension.stored()).settings;
  /** Without `suggestions`, which may be left out when it is on. */
  const chosen = async () => {
    const { suggestions, ...rest } = (await settings()) ?? {};
    return rest;
  };
  /** Waits until what is stored matches `expected`. */
  const saved = (expected) =>
    waitFor(
      async () => {
        assert.deepEqual(await chosen(), expected);
        return true;
      },
      `stored ${JSON.stringify(expected)}`,
    );
  const says = (page, pattern) =>
    waitFor(
      async () => pattern.test(await page.$eval('#message', (e) => e.textContent)),
      `the status line matches ${pattern}`,
    );
  it(
    'leaves stored settings that it cannot read until the user changes them',
    slow,
    async () => {
      const unknown = { ...ENGLISH, languages: ['not a language!'] };
      await extension.store({ settings: unknown });
      const page = await openSettings();
      await says(page, /check these settings/);
      assert.equal(await page.$eval('#meaning', (e) => e.checkVisibility()), false);
      assert.deepEqual(await settings(), unknown);
      await page.select('#home', 'DE');
      await says(page, /Saved/);
      assert.equal((await settings()).home, 'DE');
      await page.close();
    },
  );

  const checked = (page, id) => page.$eval(`#${id}`, (e) => e.checked);
  /** The names of the buttons in the list `id`, by entry. */
  const entries = (page, id) =>
    page.$$eval(`#${id} li`, (items) =>
      items.map((li) =>
        [...li.querySelectorAll('button')]
          .filter((b) => !b.disabled && b.checkVisibility())
          .map((b) => b.getAttribute('aria-label') ?? b.textContent.trim()),
      ),
    );
  /** Presses a button of the list with the keyboard. False if there is none. */
  const press = async (page, id, name) => {
    const found = await page.evaluate(
      (list, source) => {
        const wanted = new RegExp(source, 'i');
        const button = [...document.querySelectorAll(`#${list} button`)].find(
          (b) =>
            !b.disabled &&
            b.checkVisibility() &&
            wanted.test(b.getAttribute('aria-label') ?? b.textContent),
        );
        button?.focus();
        return Boolean(button);
      },
      id,
      name.source,
    );
    if (found) await page.keyboard.press('Enter');
    return found;
  };

  it('fills in and saves what the browser tells about a new user', slow, async () => {
    const page = await openSettings();
    // The test browsers list English with and without regions, which is one language.
    const [first] = await page.evaluate(() => navigator.languages);
    const languages = [first];
    await saved({ languages, home: 'NL', fallback: [], storeChange: 'ask' });
    assert.equal(await page.$eval('#home', (e) => e.value), 'NL');
    assert.ok(await checked(page, 'store-ask'), '"Ask me" is the default');
    assert.ok(await checked(page, 'suggestions'), 'suggestions are on by default');
    assert.equal(await page.$eval('#message', (e) => e.getAttribute('role')), 'status');
    await says(page, /^\s*Saved\./);
    assert.equal(await page.$('#save'), null, 'there is a Save button');
  });

  it('does not save without a home region', slow, async () => {
    const page = await openStored(ASK);
    await page.select('#home', '');
    await says(page, /Not saved.*where you live/);
    assert.equal((await settings()).home, 'NL');
  });

  it('saves each change, and it takes effect', slow, async () => {
    const page = await openStored({ ...ASK, fallback: [] });
    const expected = { ...ASK, fallback: [] };

    await page.select('#add-language', 'fr');
    await page.click('#add-language-button');
    await saved({ ...expected, languages: ['en', 'fr'] });
    await page.select('#add-region', 'IE');
    await page.click('#add-region-button');
    await saved({ ...expected, languages: ['en', 'fr'], fallback: ['IE'] });
    for (const storeChange of ['never', 'always', 'ask']) {
      await page.click(`#store-${storeChange}`);
      const disabled = await page.evaluate(
        () => document.querySelector('#suggestions').disabled,
      );
      assert.equal(disabled, storeChange === 'never');
      await saved({ languages: ['en', 'fr'], home: 'NL', fallback: ['IE'], storeChange });
    }
    await says(page, /Saved\./);

    await page.click('#suggestions');
    await waitFor(
      async () => (await settings()).suggestions === false,
      'suggestions are off',
    );
    await page.click('#suggestions');
    await waitFor(
      async () => (await settings()).suggestions !== false,
      'suggestions are on',
    );

    const tab = await extension.openTab();
    await tab.visit(NETFLIX_NL, NETFLIX_EN);
  });

  it('shows the stored settings and keeps their order', slow, async () => {
    const stored = {
      languages: ['de', 'zh-Hant', 'en'],
      home: 'CH',
      fallback: ['IE', 'AT'],
      storeChange: 'never',
    };
    const page = await openStored({ ...stored, suggestions: false });
    assert.ok(await checked(page, 'store-never'));
    assert.equal(await checked(page, 'suggestions'), false);
    await page.click('#store-ask');
    await saved({ ...stored, storeChange: 'ask' });
    assert.equal((await settings()).suggestions, false);
  });

  it('reorders and removes with the keyboard, keeping focus', slow, async () => {
    const start = { ...ENGLISH, languages: ['nl', 'en', 'de'], fallback: ['IE', 'AT'] };
    const page = await openStored(start);
    /** Which entry of the list has the focus, as its text. */
    const focused = (id) =>
      page.evaluate(
        (list) =>
          document.querySelector(`#${list} li:has(:focus)`)?.textContent ?? 'none',
        id,
      );

    // The last entry moves up, and the keyboard stays with it.
    const [, , third] = await entries(page, 'languages');
    const up = third.find((name) => /\bup\b/i.test(name));
    assert.ok(up, `no "up" button: ${third}`);
    assert.ok(await press(page, 'languages', new RegExp(`^${up}$`)));
    await saved({ ...start, languages: ['nl', 'de', 'en'] });
    assert.match(await focused('languages'), /German|Deutsch/);

    assert.ok(await press(page, 'fallback', /remove/), 'no "remove" button');
    await saved({ ...start, languages: ['nl', 'de', 'en'], fallback: ['AT'] });
    assert.match(await focused('fallback'), /Austria/);

    // Removing the last one leaves the keyboard somewhere useful.
    assert.ok(await press(page, 'fallback', /remove/));
    await saved({ ...start, languages: ['nl', 'de', 'en'], fallback: [] });
    assert.equal(await page.evaluate(() => document.activeElement.id), 'add-region');

    while (await press(page, 'languages', /remove/));
    // Either the last language cannot be removed, or removing it is not saved.
    const left = (await entries(page, 'languages')).length;
    assert.ok(left <= 1, `${left} languages left`);
    if (left === 0) await says(page, /language/i);
    assert.equal((await settings()).languages.length, 1);
  });

  it('lists a few sites, and the rest when asked', slow, async () => {
    const page = await openStored(ASK);
    const seen = () =>
      page.$$eval('#preview tr', (all) => all.filter((e) => e.checkVisibility()).length);
    const button = () => page.$eval('#all-sites', (e) => e.textContent);
    assert.equal(await seen(), 8);
    const all = Number(/^Show all (\d+) sites$/.exec(await button())?.[1]);
    await page.click('#all-sites');
    assert.equal(await seen(), all);
    await page.click('#store-always');
    assert.ok((await seen()) > 8, 'a change keeps the list open');
    assert.equal(await button(), 'Show fewer');
    await page.click('#all-sites');
    assert.equal(await seen(), 8);

    // The answers come first, once there are any.
    const answered = () => page.$eval('#answered', (e) => e.checkVisibility());
    assert.equal(await answered(), false);
    await extension.store({ sites: { ikea: 'off' } });
    await waitFor(answered, 'the answers are shown');
    const top = (id) => page.$eval(id, (e) => e.getBoundingClientRect().top);
    assert.ok((await top('#answered')) < (await top('#meaning')));
  });

  it('says what the settings mean for real sites', slow, async () => {
    const page = await openStored(ASK);
    /** What the preview says about a site, without its name. */
    const about = (domain) =>
      page.evaluate((name) => {
        const rows = [...document.querySelectorAll('#preview tr')];
        const row = rows.find((li) => li.textContent.includes(name));
        return row?.textContent.replace(name, '').trim() ?? null;
      }, domain);
    const means = (domain, pattern) =>
      waitFor(
        async () => pattern.test((await about(domain)) ?? ''),
        `${domain} matches ${pattern}`,
      ).catch(async (error) => {
        throw new Error(`${error.message}; it says ${await about(domain)}`);
      });

    await means('godaddy.com', /ask.*English/i);
    await means('ikea.com', /^(?!.*ask).*open.*English/i);
    const flags = () =>
      page.$$eval('img.flag', (all) => all.map((img) => [img.src, img.naturalWidth > 0]));
    await waitFor(async () => (await flags()).every(([, loaded]) => loaded), 'flags');
    assert.ok((await flags()).some(([src]) => src.endsWith('/flags/IE.svg')));
    // A cookie switch never changes the store, so there is nothing to ask.
    await means('amazon.nl', /^(?!.*ask).*open.*English/i);

    await page.click('#store-always');
    await means('godaddy.com', /^(?!.*ask).*open.*English/i);
    await page.click('#store-never');
    await waitFor(async () => (await about('godaddy.com')) === null, 'no row');
    await means('ikea.com', /open.*English/i);

    // An answer for a site counts.
    await extension.store({ sites: { godaddy: 'always' } });
    await means('godaddy.com', /open.*English/i);
  });

  it('promises nothing until there is a home', slow, async () => {
    const page = await openStored(ASK);
    const promises = () => page.$eval('#meaning', (e) => e.checkVisibility());
    assert.equal(await promises(), true);
    await page.select('#home', '');
    await says(page, /Not saved yet.*where you live/);
    assert.equal(await promises(), false);
    assert.equal((await settings()).home, ASK.home);
    const { top, bottom } = await page.$eval('#message', (e) =>
      e.getBoundingClientRect().toJSON(),
    );
    assert.ok(top >= 0 && bottom <= (await page.evaluate(() => innerHeight)), 'in sight');
    await page.close();
  });

  it('lists the answers per site, and forgets them', slow, async () => {
    const page = await openStored(ASK);
    const rows = () =>
      page.$$eval('#answers li', (items) =>
        items.map((li) => ({
          text: li.textContent,
          button: li.querySelector('button')?.textContent.trim(),
        })),
      );
    assert.deepEqual(await rows(), []);

    // An answer given elsewhere shows up in the open page.
    await extension.store({ sites: { godaddy: 'always', ikea: 'off' } });
    await waitFor(async () => (await rows()).length === 2, 'two answers');
    const listed = await rows();
    assert.match(
      listed.find((r) => /^godaddy\.com/.test(r.text.trim())).button,
      /Ask again/,
    );
    assert.match(listed.find((r) => /^ikea\.com/.test(r.text.trim())).button, /Turn on/);

    for (const left of [1, 0]) {
      await page.click('#answers li button');
      await waitFor(async () => (await rows()).length === left, `${left} answers`);
      const sites = (await extension.stored()).sites ?? {};
      assert.equal(Object.keys(sites).length, left);
    }
  });

  it('offers Chinese in both scripts', slow, async () => {
    const page = await openSettings();
    const names = await page.$$eval('option', (all) =>
      all.map((o) => o.textContent).filter((t) => /Chinese|中文/.test(t)),
    );
    assert.ok(
      names.some((n) => /Simplified|简/.test(n)),
      names.join(', '),
    );
    assert.ok(
      names.some((n) => /Traditional|繁/.test(n)),
      names.join(', '),
    );
  });

  it('labels every control and fits a narrow screen', slow, async () => {
    await extension.store({
      settings: { ...ENGLISH, languages: ['zh-Hant', 'en'], home: 'GS' },
      sites: { godaddy: 'always', abnamro: 'off' },
    });
    // Firefox cannot resize the view of an extension page, so a narrow frame stands in.
    const page = await extension.openPopup();
    await page.evaluate(() => {
      const frame = document.createElement('iframe');
      frame.style.cssText = 'width:320px;height:640px;border:0';
      frame.src = '/options.html';
      document.body.replaceChildren(frame);
    });
    await page.waitForFunction(
      () => {
        const inner = document.querySelector('iframe').contentDocument;
        return (
          inner?.querySelector('#home')?.value === 'GS' &&
          inner.querySelectorAll('#answers li').length === 2
        );
      },
      { timeout: 5000, polling: 50 },
    );
    const found = await page.evaluate(() => {
      const inner = document.querySelector('iframe').contentDocument;
      const controls = [...inner.querySelectorAll('input, select, textarea, button')];
      return {
        unnamed: controls
          .filter((e) => {
            const name =
              e.getAttribute('aria-label') ||
              e.getAttribute('aria-labelledby') ||
              [...e.labels].map((l) => l.textContent).join('') ||
              (e.tagName === 'BUTTON' && e.textContent);
            return !name?.trim();
          })
          .map((e) => e.outerHTML.slice(0, 80)),
        width: inner.documentElement.scrollWidth,
      };
    });
    assert.deepEqual(found.unnamed, []);
    assert.ok(found.width <= 320, `${found.width} px wide`);
  });
});
