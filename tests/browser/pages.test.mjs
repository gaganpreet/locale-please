// The popup, the badge and the settings page.
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { ELSEWHERE, ENGLISH, ikea, NETFLIX_EN, NETFLIX_NL } from './fixtures.mjs';
import { BROWSER, startExtension, waitFor } from './harness.mjs';

const slow = { timeout: 20_000 };

describe(`popup and settings in ${BROWSER}`, { timeout: 90_000 }, () => {
  let extension;
  let openedOnInstall;

  before(async () => {
    extension = await startExtension({ sites: true });
    // Looked up here, because every test starts by closing all tabs.
    openedOnInstall = await extension
      .findTab(`${extension.base}/options.html`)
      .catch(() => undefined);
  });
  after(() => extension?.close());
  beforeEach(() => extension.reset());

  it('opens the settings page after installing', () => {
    assert.ok(openedOnInstall, 'no tab with options.html');
  });

  it('popup says when it is not set up', slow, async () => {
    const tab = await extension.openTab(ikea('nl'));
    const popup = await tab.popup();
    // "Never on this site" may or may not be offered yet.
    await waitFor(async () => (await popup.read()).status, 'a status');
    const { status, shown } = await popup.read();
    assert.match(status, /set.?up|settings/i);
    for (const id of ['original', 'back', 'pause']) assert.ok(!shown.includes(id), id);
  });

  it('popup offers little for an unknown site or a fine page', slow, async () => {
    await extension.configure({ settings: ENGLISH });
    const tab = await extension.openTab(ELSEWHERE);
    const unknown = await tab.popup();
    const first = (await unknown.shows('pause')).status;
    await unknown.close();

    await tab.visit(ikea('en'));
    const fine = await tab.popup();
    const second = (await fine.shows('never', 'pause')).status;
    assert.notEqual(first, second);
    assert.equal(await tab.badge(), '');
  });

  it('badge shows the language of a switched page, on that tab only', slow, async () => {
    await extension.configure({ settings: ENGLISH });
    const tab = await extension.openTab();
    const other = await extension.openTab(ELSEWHERE);
    await tab.visit(NETFLIX_NL, NETFLIX_EN);
    await waitFor(async () => (await tab.badge()) === 'EN', 'the badge shows EN');
    assert.equal(await other.badge(), '');
    await tab.visit(ELSEWHERE);
    await waitFor(async () => (await tab.badge()) === '', 'the badge is cleared');
  });

  it('popup opens the settings page', slow, async () => {
    const tab = await extension.openTab(ELSEWHERE);
    const popup = await tab.popup();
    await popup.page.click('#settings');
    await extension.findTab(`${extension.base}/options.html`);
  });

  const openSettings = async () => {
    const page = await extension.openExtensionPage('options.html');
    await page.waitForFunction(
      () => document.querySelector('#home')?.options.length > 100,
      { timeout: 5000, polling: 50 },
    );
    return page;
  };
  /** Saves, and returns what the page says and what is stored afterwards. */
  const save = async (page) => {
    await page.evaluate(() => {
      document.querySelector('#message').textContent = '';
    });
    await page.click('#save');
    await page.waitForFunction(
      () => document.querySelector('#message').textContent.trim(),
      { timeout: 3000, polling: 50 },
    );
    return {
      message: await page.$eval('#message', (e) => e.textContent.trim()),
      settings: (await extension.stored()).settings,
    };
  };
  /** Clicks the first button in the list `id` whose name matches. */
  const press = (page, id, name) =>
    page.evaluate(
      (list, source) => {
        const wanted = new RegExp(source, 'i');
        const button = [...document.querySelectorAll(`#${list} button`)].find((b) =>
          wanted.test(b.getAttribute('aria-label') ?? b.textContent),
        );
        button?.click();
        return Boolean(button);
      },
      id,
      name.source,
    );
  /** #store may be a select or a group of radio buttons. */
  const storeChoice = (page) =>
    page.$eval('#store', (e) => e.value ?? e.querySelector('input:checked')?.value);

  it('refuses to save without a home region', slow, async () => {
    const page = await openSettings();
    assert.match(
      await page.$eval('#home', (e) => e.selectedOptions[0].textContent),
      /^\s*Choose/,
    );
    assert.equal(await page.$eval('#message', (e) => e.getAttribute('role')), 'status');
    const { message, settings } = await save(page);
    assert.match(message, /region/i);
    assert.equal(settings, undefined);
  });

  it("saves the browser's languages, and they take effect", slow, async () => {
    const page = await openSettings();
    const languages = await page.evaluate(() => [...navigator.languages]);
    await page.select('#home', 'NL');
    const { settings } = await save(page);
    assert.deepEqual(settings, {
      languages,
      home: 'NL',
      fallback: [],
      storeChange: 'never',
    });
    await waitFor(async () => (await extension.dynamicRules()).length > 0, 'rules');
    // The test browsers are set to English.
    const tab = await extension.openTab();
    await tab.visit(NETFLIX_NL, NETFLIX_EN);
  });

  it('shows the stored settings and keeps their order', slow, async () => {
    const settings = {
      languages: ['de', 'zh-Hant', 'en'],
      home: 'CH',
      fallback: ['IE', 'AT'],
      storeChange: 'always',
    };
    await extension.store({ settings });
    const page = await openSettings();
    await waitFor(async () => (await storeChoice(page)) === 'always', 'stored choice');
    assert.deepEqual((await save(page)).settings, settings);
  });

  it('saves what is chosen in a list but not added yet', slow, async () => {
    await extension.store({ settings: { ...ENGLISH, languages: ['en'], fallback: [] } });
    const page = await openSettings();
    await waitFor(() => page.$eval('#home', (e) => e.value === 'NL'), 'the settings');
    await page.select('#add-language', 'fr');
    await page.select('#add-region', 'IE');
    const { settings } = await save(page);
    assert.deepEqual([settings.languages, settings.fallback], [['en', 'fr'], ['IE']]);
  });

  it('shows a stored "ask" as staying in the same shop', slow, async () => {
    await extension.store({ settings: { ...ENGLISH, storeChange: 'ask' } });
    const page = await openSettings();
    await waitFor(async () => (await storeChoice(page)) === 'never', 'shows "never"');
  });

  it('reorders and removes languages and regions', slow, async () => {
    await extension.store({
      settings: { ...ENGLISH, languages: ['nl', 'en'], fallback: ['IE', 'AT'] },
    });
    const page = await openSettings();
    await waitFor(
      () => page.$eval('#home', (e) => e.value === 'NL'),
      'the settings are shown',
    );
    assert.ok(await press(page, 'languages', /down/), 'no "down" button');
    assert.ok(await press(page, 'fallback', /remove/), 'no "remove" button');
    const changed = (await save(page)).settings;
    assert.deepEqual(changed.languages, ['en', 'nl']);
    assert.deepEqual(changed.fallback, ['AT']);

    assert.ok(await press(page, 'languages', /up\b/), 'no "up" button');
    while (await press(page, 'languages', /remove/));
    const refused = await save(page);
    assert.match(refused.message, /language/i);
    assert.deepEqual(refused.settings, changed);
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
      () =>
        document.querySelector('iframe').contentDocument?.querySelector('#home')
          ?.value === 'GS',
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
