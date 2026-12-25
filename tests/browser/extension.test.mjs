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

  it('popup shows name and version', { timeout: 10_000 }, async () => {
    const popup = await extension.openPopup();
    try {
      // The text may be filled in by script, so wait for it before asserting.
      await popup
        .waitForFunction(
          () =>
            ['name', 'version'].every((id) =>
              document.getElementById(id)?.textContent.trim(),
            ),
          { timeout: 3000 },
        )
        .catch(() => {});
      const shown = await popup.evaluate(() => ({
        name: document.getElementById('name')?.textContent.trim(),
        version: document.getElementById('version')?.textContent.trim(),
      }));
      assert.deepEqual(shown, { name: NAME, version });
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

  it('redirects a local page by a rule added at runtime', {
    timeout: 15_000,
  }, async () => {
    const { server } = extension;
    const visit = async (path) => {
      server.requests.length = 0;
      const page = await extension.openPage(path);
      try {
        return {
          url: page.url(),
          body: await page.evaluate(() => document.body.textContent),
          requested: server.requests
            .map((r) => r.path)
            .filter((p) => p !== '/favicon.ico'),
        };
      } finally {
        await page.close();
      }
    };
    const unchanged = (path) => ({
      url: server.origin + path,
      body: path,
      requested: [path],
    });

    assert.deepEqual(await visit('/nl/before?q=1'), unchanged('/nl/before?q=1'));

    const rule = await extension.addRedirect('/nl/', '/en/');
    try {
      // The original page must never reach the server.
      assert.deepEqual(await visit('/nl/page?q=1'), {
        url: `${server.origin}/en/page?q=1`,
        body: '/en/page?q=1',
        requested: ['/en/page?q=1'],
      });
    } finally {
      await extension.removeRedirect(rule);
    }

    assert.deepEqual(await visit('/nl/after?q=1'), unchanged('/nl/after?q=1'));
  });
});
