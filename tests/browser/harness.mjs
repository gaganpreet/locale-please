// Starts Chromium or Firefox with the built extension, a fresh profile and a local web server.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import puppeteer from 'puppeteer';

export const BROWSER = process.env.BROWSER || 'chromium';
if (BROWSER !== 'chromium' && BROWSER !== 'firefox') {
  throw new Error(`BROWSER must be chromium or firefox, not ${BROWSER}`);
}
const firefox = BROWSER === 'firefox';

export const root = join(import.meta.dirname, '../..');
export const extensionDir = join(root, '.output', firefox ? 'firefox-mv3' : 'chrome-mv3');
export const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'));

// Firefox picks a random moz-extension:// host unless it is preset.
const FIREFOX_UUID = '6c0ca1e5-91ea-4a5e-b0f5-000000000001';

/**
 * Local server. Every path answers with a page whose body is the path, unless
 * a test sets `routes.set(pathname, (request, response) => ...)`.
 * `requests` logs what arrived: { method, path, headers }.
 */
async function startServer() {
  const requests = [];
  const routes = new Map();
  const server = createServer((request, response) => {
    const { method, url: path, headers } = request;
    requests.push({ method, path, headers });
    const route = routes.get(new URL(path, 'http://local').pathname);
    if (route) return route(request, response);
    response.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' });
    const text = path.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
    response.end(`<!doctype html><title>test page</title><body>${text}</body>`);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  return {
    origin,
    requests,
    routes,
    close() {
      server.closeAllConnections();
      return new Promise((resolve) => server.close(resolve));
    },
  };
}

async function launch() {
  const manifest = await readJson(join(extensionDir, 'manifest.json')).catch((error) => {
    throw new Error(`No built extension in ${extensionDir}. Run the build first.`, {
      cause: error,
    });
  });
  const headless = !process.env.HEADFUL;

  let options;
  if (firefox) {
    const id = manifest.browser_specific_settings?.gecko?.id;
    if (!id)
      throw new Error('Firefox manifest has no browser_specific_settings.gecko.id');
    options = {
      browser: 'firefox',
      headless,
      // Without this Firefox refuses to let automation open moz-extension:// pages.
      env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' },
      extraPrefsFirefox: {
        'extensions.webextensions.uuids': JSON.stringify({ [id]: FIREFOX_UUID }),
      },
    };
  } else {
    options = {
      browser: 'chrome',
      headless,
      pipe: true,
      enableExtensions: true,
      // Ubuntu runners forbid the user namespaces that Chrome's sandbox needs.
      args: process.env.CI ? ['--no-sandbox'] : [],
    };
  }

  const browser = await puppeteer.launch(options);
  try {
    const installed = await browser.installExtension(extensionDir);
    const id = typeof installed === 'string' ? installed : installed.id;
    const base = firefox ? `moz-extension://${FIREFOX_UUID}` : `chrome-extension://${id}`;
    return { browser, base, manifest };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

/**
 * Returns:
 *   browser, server, manifest (of the built extension)
 *   openPage(path)          new tab on the local server
 *   openPopup()             new tab showing popup.html
 *   evaluate(fn, ...args)   run fn in an extension page; `globalThis.browser ?? chrome` works there
 *   send(message)           runtime.sendMessage to the background, resolves with the reply
 *   addRedirect(from, to)   redirect top-level pages under path prefix `from` to `to`; returns a rule id
 *   removeRedirect(id)
 *   close()
 */
export async function startExtension() {
  const server = await startServer();
  let launched;
  try {
    launched = await launch();
  } catch (error) {
    await server.close();
    throw error;
  }
  const { browser, base, manifest } = launched;
  const close = async () => {
    await browser.close();
    await server.close();
  };

  const openUrl = async (url) => {
    const page = await browser.newPage();
    await page.goto(url);
    return page;
  };
  const openPopup = async () => {
    const url = `${base}/popup.html`;
    const page = await browser.newPage();
    // Firefox loads extension pages but reports no load events for them, and
    // page.url() stays about:blank. So do not wait for goto; ask the page itself.
    await page.goto(url, firefox ? { waitUntil: [] } : {});
    await page.waitForFunction(
      (expected) => location.href === expected && document.readyState === 'complete',
      { timeout: 5000, polling: 50 },
      url,
    );
    return page;
  };

  // One extension page, kept open, is the way into the extension APIs in both browsers.
  let control;
  const evaluate = async (fn, ...args) => {
    control ??= openPopup();
    return (await control).evaluate(fn, ...args);
  };

  const updateRules = (change) =>
    evaluate(
      (update) =>
        (globalThis.browser ?? chrome).declarativeNetRequest.updateDynamicRules(update),
      change,
    );

  // High ids so that they do not collide with the extension's own rules.
  let nextRuleId = 900_000;

  return {
    browser,
    server,
    manifest,
    openPage: (path) => openUrl(server.origin + path),
    openPopup,
    evaluate,
    // Chromium never settles a send to a background that failed to start, hence the limit.
    send: (message) =>
      evaluate(
        (m) =>
          Promise.race([
            (globalThis.browser ?? chrome).runtime.sendMessage(m),
            new Promise((_, reject) => {
              setTimeout(
                () => reject(new Error('background did not answer in 5 s')),
                5000,
              );
            }),
          ]),
        message,
      ),
    async addRedirect(from, to) {
      const id = nextRuleId++;
      const escaped = (server.origin + from).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      await updateRules({
        addRules: [
          {
            id,
            priority: 1,
            condition: { regexFilter: `^${escaped}(.*)`, resourceTypes: ['main_frame'] },
            action: {
              type: 'redirect',
              redirect: { regexSubstitution: `${server.origin}${to}\\1` },
            },
          },
        ],
      });
      return id;
    },
    removeRedirect: (id) => updateRules({ removeRuleIds: [id] }),
    close,
  };
}
