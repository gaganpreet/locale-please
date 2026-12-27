import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { BROWSER, startExtension } from './harness.mjs';

describe(`built extension in ${BROWSER}`, { timeout: 45_000 }, () => {
  let extension;

  before(async () => {
    extension = await startExtension();
  });
  after(() => extension?.close());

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
});
