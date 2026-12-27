import assert from 'node:assert/strict';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { BROWSER, readJson, root, startExtension } from './harness.mjs';

const NAME = 'Locale Please';

describe(`built extension in ${BROWSER}`, { timeout: 45_000 }, () => {
  let extension;
  let version;

  before(async () => {
    ({ version } = await readJson(join(root, 'package.json')));
    extension = await startExtension();
  });
  after(() => extension?.close());

  it('loads', { timeout: 10_000 }, async () => {
    const loaded = await extension.evaluate(() => {
      const manifest = (globalThis.browser ?? chrome).runtime.getManifest();
      return { name: manifest.name, version: manifest.version };
    });
    assert.deepEqual(loaded, { name: NAME, version });
  });

  // Access to every website makes this the most sensitive part of the extension.
  // A change here must be deliberate.
  it('asks for exactly the agreed access', { timeout: 10_000 }, async () => {
    const manifest = await extension.evaluate(() =>
      (globalThis.browser ?? chrome).runtime.getManifest(),
    );
    assert.deepEqual([...manifest.permissions].sort(), [
      'cookies',
      'declarativeNetRequestWithHostAccess',
      'scripting',
      'storage',
      'webNavigation',
    ]);
    assert.deepEqual(manifest.host_permissions, ['*://*/*']);
    for (const key of [
      'optional_permissions',
      'optional_host_permissions',
      'content_scripts',
      'web_accessible_resources',
      'externally_connectable',
    ]) {
      // Firefox lists some absent keys as empty.
      assert.deepEqual(manifest[key] ?? [], [], key);
    }
  });

  it('has a shortcut', { timeout: 10_000 }, async () => {
    const commands = await extension.evaluate(() =>
      (globalThis.browser ?? chrome).commands.getAll(),
    );
    const { shortcut } = commands.find(({ name }) => name === 'switch');
    assert.match(shortcut, /Shift.*L|⇧.*L/);
  });

  it('popup shows the version', { timeout: 10_000 }, async () => {
    const popup = await extension.openPopup();
    try {
      // The text may be filled in by script, so wait for it before asserting.
      await popup
        .waitForFunction(() => document.getElementById('version')?.textContent.trim(), {
          timeout: 3000,
        })
        .catch(() => {});
      const shown = await popup.evaluate(
        () => document.getElementById('version')?.textContent,
      );
      assert.ok(shown?.includes(version), `version shown: ${shown}`);
    } finally {
      await popup.close();
    }
  });

  it('background answers a ping with its version', { timeout: 10_000 }, async () => {
    const reply = await extension.send({ type: 'ping' });
    assert.deepEqual(reply, { type: 'pong', version: extension.manifest.version });
  });

  it('background does not reply to an unknown message', { timeout: 10_000 }, async () => {
    // Without a live listener the send rejects, so this cannot pass on a dead background.
    const reply = await extension.send({ type: 'no-such-message' });
    assert.ok(
      reply === undefined || reply === null,
      `got a reply: ${JSON.stringify(reply)}`,
    );
  });
});
