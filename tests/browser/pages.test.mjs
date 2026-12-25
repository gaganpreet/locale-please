// The popup and the badge.
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import {
  ASK,
  ELSEWHERE,
  ENGLISH,
  GODADDY_EN,
  GODADDY_NL,
  ikea,
  NETFLIX_EN,
  NETFLIX_NL,
} from './fixtures.mjs';
import { BROWSER, startExtension, waitFor } from './harness.mjs';

const slow = { timeout: 20_000 };

describe(`popup and settings in ${BROWSER}`, { timeout: 90_000 }, () => {
  let extension;
  let openedOnInstall;
  let storedOnInstall;

  before(async () => {
    extension = await startExtension({ sites: true });
    // Looked up here, because every test starts by closing all tabs.
    openedOnInstall = await extension
      .findTab(`${extension.base}/options.html`)
      .catch(() => undefined);
    storedOnInstall = await extension.stored();
  });
  after(() => extension?.close());
  beforeEach(() => extension.reset());

  it('opens the settings page after installing', () => {
    assert.ok(openedOnInstall, 'no tab with options.html');
  });

  it('works after installing, without setting it up', () => {
    const { languages, home, fallback, storeChange } = storedOnInstall.settings;
    assert.ok(languages.length > 0);
    assert.deepEqual([home, fallback, storeChange], ['NL', [], 'ask']);
  });

  it('popup says when it is not set up', slow, async () => {
    const tab = await extension.openTab(ikea('nl'));
    const popup = await tab.popup();
    // "Never on this site" may or may not be offered yet.
    const { body } = await popup.holds([], ['never', 'pause']);
    assert.match(body, /set.?up|language/i);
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

  /** A Dutch GoDaddy page, for a visitor who is asked first. */
  const offered = async (more = {}) => {
    await extension.configure({ settings: ASK, ...more });
    return extension.openTab(GODADDY_NL);
  };

  it('popup offers the other site, and switches this tab once', slow, async () => {
    // With the label turned off the popup still has the offer.
    const tab = await offered({ settings: { ...ASK, suggestions: false } });
    await waitFor(async () => (await tab.badge()) === '\u2022', 'the badge shows a dot');
    let popup = await tab.popup();
    const offer = await popup.shows('once', 'always', 'never', 'pause');
    assert.match(offer.body, /English/);
    assert.match(offer.body, /Dutch/);
    assert.match(await popup.text('once'), /Switch to English/i);
    assert.match(await popup.text('always'), /always on/i);
    assert.match(await popup.text('never'), /not on/i);
    await popup.click('once');
    await tab.landsOn(GODADDY_EN);
    await popup.close();
    assert.equal((await extension.stored()).sites?.godaddy, undefined);

    popup = await tab.popup();
    await popup.shows('original', 'always', 'never', 'pause');
    await popup.click('original');
    await tab.landsOn(GODADDY_NL);
    await popup.close();
    await extension.sites.quiet();
    assert.equal(await tab.url(), GODADDY_NL);
  });

  it('popup tells what "never" leaves out', slow, async () => {
    const settings = { ...ASK, storeChange: 'never', fallback: [] };
    const tab = await offered({ settings });
    const popup = await tab.popup();
    const { body } = await popup.shows('once', 'always', 'never', 'pause');
    assert.match(body, /English is available, on the Ireland site/);
    assert.match(body, /chose never/);
    await popup.click('once');
    await tab.landsOn(GODADDY_EN);
    await popup.close();
  });

  it('popup goes back to the switch that was undone', slow, async () => {
    const tab = await offered();
    for (const [button, address] of [
      ['once', GODADDY_EN],
      ['original', GODADDY_NL],
      ['back', GODADDY_EN],
    ]) {
      const popup = await tab.popup();
      await waitFor(() => popup.text(button), `the popup has "${button}"`);
      await popup.click(button);
      await tab.landsOn(address);
      await popup.close();
    }
  });

  it('popup remembers "Always on" for a site', slow, async () => {
    const tab = await offered();
    let popup = await tab.popup();
    await popup.shows('once', 'always', 'never', 'pause');
    await popup.click('always');
    await tab.landsOn(GODADDY_EN);
    await popup.close();
    assert.deepEqual((await extension.stored()).sites, { godaddy: 'always' });
    popup = await tab.popup();
    await popup.holds(['original', 'never', 'pause'], ['again']);
    await popup.close();
    const other = await extension.openTab();
    await other.visit(GODADDY_NL, GODADDY_EN);
  });

  it('popup remembers "Not on" a site, until turned on', slow, async () => {
    const tab = await offered();
    let popup = await tab.popup();
    await popup.shows('once', 'always', 'never', 'pause');
    await popup.click('never');
    await waitFor(
      async () => (await extension.stored()).sites?.godaddy === 'off',
      'the answer is stored',
    );
    await popup.close();
    await waitFor(async () => (await tab.badge()) === '', 'no dot');
    assert.equal(await tab.url(), GODADDY_NL);

    popup = await tab.popup();
    await popup.turnOn();
    await waitFor(
      async () => (await extension.stored()).sites?.godaddy === undefined,
      'the answer is forgotten',
    );
    await popup.close();
    popup = await tab.popup();
    await popup.shows('once', 'always', 'never', 'pause');
    await popup.close();
  });

  it('popup has no offer while paused', slow, async () => {
    const tab = await offered();
    await waitFor(async () => (await tab.badge()) === '\u2022', 'the badge shows a dot');
    await extension.change({ paused: true });
    const popup = await tab.popup();
    await popup.holds(['pause'], ['never']);
    assert.match(await popup.text('pause'), /resume/i);
    await popup.close();
  });
});
