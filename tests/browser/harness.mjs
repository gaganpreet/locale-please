// Starts Chromium or Firefox with the built extension and a fresh profile.
// With `sites`, a local proxy also answers for every host name, so that the real rule
// files can be tried without a request leaving the machine.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createServer as createTlsServer } from 'node:https';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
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

const escapeHtml = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

/** Made for one run, so that no private key is kept in the repository. */
function selfSigned() {
  const dir = mkdtempSync(join(tmpdir(), 'locale-please-'));
  try {
    const key = join(dir, 'key.pem');
    const cert = join(dir, 'cert.pem');
    execFileSync(
      'openssl',
      `req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 2 -subj /CN=test -keyout ${key} -out ${cert}`.split(
        ' ',
      ),
      { stdio: 'ignore' },
    );
    return { key: readFileSync(key), cert: readFileSync(cert) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * A proxy that is every website. A page answers with its own address, unless a test
 * sets `routes.set('host/path', (request, response) => ...)`.
 * `requests` logs the pages that were asked for: { url, method, body }.
 */
async function startSites() {
  const requests = [];
  const routes = new Map();
  const handle = (scheme) => (request, response) => {
    const url = new URL(
      request.url.startsWith('/')
        ? `${scheme}://${request.headers.host}${request.url}`
        : request.url,
    );
    let body = '';
    request.on('data', (chunk) => {
      body += chunk;
    });
    request.on('end', () => {
      // Leaves out icons and whatever the browser asks for on its own.
      if (/^(document|iframe)$/.test(request.headers['sec-fetch-dest'] ?? '')) {
        requests.push({ url: url.href, method: request.method, body });
      }
      const route = routes.get(url.host + url.pathname);
      if (route) return route(request, response);
      response.writeHead(200, {
        'content-type': 'text/html',
        'cache-control': 'no-store',
      });
      response.end(
        `<!doctype html><title>test page</title><body>${escapeHtml(url.href)}</body>`,
      );
    });
  };

  const tls = createTlsServer(selfSigned(), handle('https'));
  const proxy = createServer(handle('http'));
  const tunnels = new Set();
  proxy.on('connect', (_request, socket, head) => {
    const upstream = connect(tls.address().port, '127.0.0.1', () => {
      socket.write('HTTP/1.1 200 OK\r\n\r\n');
      upstream.write(head);
      upstream.pipe(socket);
      socket.pipe(upstream);
    });
    tunnels.add(socket).add(upstream);
    upstream.on('error', () => socket.destroy());
    socket.on('error', () => upstream.destroy());
  });
  for (const server of [tls, proxy]) {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  }

  return {
    port: proxy.address().port,
    requests,
    routes,
    /** Serves `html` as the page at `address`, given as host and path. */
    page(address, html) {
      routes.set(address, (_request, response) => {
        response.writeHead(200, {
          'content-type': 'text/html',
          'cache-control': 'no-store',
        });
        response.end(`<!doctype html><title>test page</title><body>${html}</body>`);
      });
    },
    redirect(address, to) {
      routes.set(address, (_request, response) => {
        response.writeHead(302, { location: to, 'cache-control': 'no-store' });
        response.end();
      });
    },
    urls: () => requests.map((r) => r.url),
    /** Resolves when no page has been asked for during `ms`. */
    async quiet(ms = 700) {
      let count;
      do {
        count = requests.length;
        await new Promise((resolve) => setTimeout(resolve, ms));
      } while (count !== requests.length && requests.length < 200);
    },
    clear() {
      requests.length = 0;
      routes.clear();
    },
    async close() {
      for (const socket of tunnels) socket.destroy();
      for (const server of [tls, proxy]) {
        server.closeAllConnections();
        await new Promise((resolve) => server.close(resolve));
      }
    },
  };
}

/** Calls `check` until it returns something true, and returns that. */
export async function waitFor(check, what, timeout = 5000) {
  const end = Date.now() + timeout;
  for (;;) {
    let seen;
    try {
      const result = await check();
      if (result) return result;
    } catch (error) {
      seen = error;
    }
    if (Date.now() > end) throw new Error(`Timed out: ${what}`, { cause: seen });
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/** A Firefox profile in which the extension may run in private windows. */
function privateProfile(id) {
  const dir = mkdtempSync(join(tmpdir(), 'locale-please-profile-'));
  const granted = { permissions: ['internal:privateBrowsingAllowed'], origins: [] };
  writeFileSync(
    join(dir, 'extension-preferences.json'),
    JSON.stringify({ [id]: { ...granted, data_collection: [] } }),
  );
  return dir;
}

async function launch({ proxyPort, prefs, allowPrivate }) {
  const manifest = await readJson(join(extensionDir, 'manifest.json')).catch((error) => {
    throw new Error(`No built extension in ${extensionDir}. Run the build first.`, {
      cause: error,
    });
  });
  const headless = !process.env.HEADFUL;

  // The home region of a new user comes from the time zone.
  const env = { ...process.env, TZ: 'Europe/Amsterdam' };
  let options;
  let profile;
  if (firefox) {
    const id = manifest.browser_specific_settings?.gecko?.id;
    if (!id)
      throw new Error('Firefox manifest has no browser_specific_settings.gecko.id');
    if (allowPrivate) profile = privateProfile(id);
    options = {
      browser: 'firefox',
      headless,
      ...(profile && { userDataDir: profile }),
      // Without this Firefox refuses to let automation open moz-extension:// pages.
      env: { ...env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' },
      acceptInsecureCerts: Boolean(proxyPort),
      extraPrefsFirefox: {
        'extensions.webextensions.uuids': JSON.stringify({ [id]: FIREFOX_UUID }),
        ...(proxyPort && {
          'network.proxy.type': 1,
          'network.proxy.http': '127.0.0.1',
          'network.proxy.http_port': proxyPort,
          'network.proxy.ssl': '127.0.0.1',
          'network.proxy.ssl_port': proxyPort,
          'network.proxy.no_proxies_on': '',
          'network.stricttransportsecurity.preloadlist': false,
        }),
        ...prefs,
      },
    };
  } else {
    options = {
      browser: 'chrome',
      headless,
      env,
      pipe: true,
      enableExtensions: true,
      acceptInsecureCerts: Boolean(proxyPort),
      args: [
        // Ubuntu runners forbid the user namespaces that Chrome's sandbox needs.
        ...(process.env.CI ? ['--no-sandbox'] : []),
        ...(proxyPort
          ? [`--proxy-server=127.0.0.1:${proxyPort}`, '--ignore-certificate-errors']
          : []),
      ],
    };
  }

  const browser = await puppeteer.launch(options);
  try {
    // Firefox ignores the second argument; its profile says the same.
    const installed = await browser.installExtension(extensionDir, {
      enabledInIncognito: Boolean(allowPrivate),
    });
    const id = typeof installed === 'string' ? installed : installed.id;
    const base = firefox ? `moz-extension://${FIREFOX_UUID}` : `chrome-extension://${id}`;
    return { browser, base, manifest, profile };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

/**
 * Runs in the page's content script world, the only place from which the closed shadow
 * root of the label can be reached. Returns null when no label is shown.
 */
function readLabel(untrustedClick) {
  const host = document.querySelector(':root > locale-please');
  if (!host) return null;
  const root = globalThis.chrome?.dom?.openOrClosedShadowRoot
    ? chrome.dom.openOrClosedShadowRoot(host)
    : host.openOrClosedShadowRoot;
  if (!root) return null;
  const buttons = {};
  for (const name of ['once', 'always', 'undo', 'back', 'close']) {
    const button = root.querySelector(`.${name}`);
    if (!button?.checkVisibility({ visibilityProperty: true })) continue;
    if (untrustedClick === name) button.click();
    const box = button.getBoundingClientRect();
    buttons[name] = {
      name: button.getAttribute('aria-label') || button.textContent.trim(),
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
      left: box.left,
      right: box.right,
      top: box.top,
      bottom: box.bottom,
    };
  }
  const message = root.querySelector('.text');
  if (!Object.keys(buttons).length && !message?.checkVisibility()) return null;
  const shown = [...root.children].filter((e) => e.localName !== 'style');
  // Typographic apostrophes and line breaks are not what the tests are about.
  const plain = (text) => text.replaceAll('\u2019', "'").replace(/\s+/g, ' ').trim();
  for (const button of Object.values(buttons)) button.name = plain(button.name);
  return {
    buttons,
    message: plain(message?.textContent ?? ''),
    all: plain(shown.map((e) => e.textContent).join(' ')),
    focused: document.activeElement === host,
  };
}

/**
 * Options: `sites` to reach every host name through the local proxy, `prefs` for Firefox,
 * `allowPrivate` to let the extension run in private windows.
 *
 * Returns:
 *   browser, base (of the extension's pages), manifest (of the built extension)
 *   openPopup()             new tab showing popup.html
 *   evaluate(fn, ...args)   run fn in an extension page; `globalThis.browser ?? chrome` works there
 *   send(message)           runtime.sendMessage to the background, resolves with the reply
 *   close()
 * With `sites` also:
 *   sites                   the proxy, see startSites
 *   store(values)           storage.local.set, without waiting
 *   stored()                all of storage.local
 *   configure(values)       store, then wait until there are redirect rules
 *   change(values)          store, then wait until the redirect rules differ
 *   dynamicRules(), sessionRules()
 *   findTab(url)            the id of a tab showing `url`, waiting for it
 *   openTab(url?, options)  see tabHandle; `window: true` opens a window of its own,
 *                           `context` a container (Firefox) of `browser`
 *   openPrivateTab()        a tab in a new private window; needs `allowPrivate`
 *   reset()                 close tabs, forget pages, routes and everything stored
 */
export async function startExtension({
  sites: useSites = false,
  prefs,
  allowPrivate,
} = {}) {
  let sites;
  let launched;
  try {
    if (useSites) sites = await startSites();
    launched = await launch({ proxyPort: sites?.port, prefs, allowPrivate });
  } catch (error) {
    await sites?.close();
    throw error;
  }
  const { browser, base, manifest, profile } = launched;
  const close = async () => {
    await browser.close();
    await sites?.close();
    if (profile) rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  };

  // The settings page opens by itself after installing. Firefox puts it in an empty
  // tab if there is one, which must not be a tab that a test is about to use.
  await waitFor(async () => {
    const addresses = await Promise.all(
      (await browser.pages()).map((page) => page.evaluate(() => location.href)),
    );
    return addresses.includes(`${base}/options.html`);
  }, 'the settings page opens after installing').catch(async (error) => {
    await close();
    throw error;
  });

  const openExtensionPage = async (path) => {
    const url = `${base}/${path}`;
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
  const openPopup = () => openExtensionPage('popup.html');

  // One extension page, kept open, is the way into the extension APIs in both browsers.
  let control;
  const evaluate = async (fn, ...args) => {
    control ??= openPopup().then(async (page) => {
      // Extension pages forbid eval, so the test runner puts the function there.
      await page.evaluate(`globalThis.readLabel = ${readLabel}`);
      return page;
    });
    return (await control).evaluate(fn, ...args);
  };

  const store = (values) =>
    evaluate((v) => (globalThis.browser ?? chrome).storage.local.set(v), values);
  const stored = () =>
    evaluate(() => (globalThis.browser ?? chrome).storage.local.get(null));
  const dynamicRules = () =>
    evaluate(() =>
      (globalThis.browser ?? chrome).declarativeNetRequest.getDynamicRules(),
    );
  const sessionRules = () =>
    evaluate(() =>
      (globalThis.browser ?? chrome).declarativeNetRequest.getSessionRules(),
    );
  const tabs = () =>
    evaluate(async () =>
      (await (globalThis.browser ?? chrome).tabs.query({})).map(
        ({ id, url, status }) => ({ id, url, status }),
      ),
    );

  const change = async (values) => {
    const before = JSON.stringify(await dynamicRules());
    await store(values);
    await waitFor(
      async () => JSON.stringify(await dynamicRules()) !== before,
      `redirect rules change after storing ${JSON.stringify(values)}`,
    );
  };

  const popupHandle = async (tabId) => {
    const page = await openExtensionPage(`popup.html?tab=${tabId}`);
    const read = () =>
      page.evaluate(() => ({
        status: document.getElementById('status')?.textContent.trim() ?? '',
        // Only what can be seen.
        // biome-ignore lint/performance/useDomNodeTextContent: textContent has hidden text too.
        body: document.body.innerText.replace(/\s+/g, ' '),
        shown: [
          'once',
          'always',
          'again',
          'original',
          'back',
          'never',
          'pause',
          'settings',
        ].filter((id) => document.getElementById(id)?.checkVisibility()),
      }));
    /** Waits for a status, all of `ids`, and no other button except `optional` ones. */
    const holds = async (ids, optional = []) => {
      const wanted = ['settings', ...ids];
      await waitFor(async () => {
        const { status, shown } = await read();
        return (
          status &&
          wanted.every((id) => shown.includes(id)) &&
          shown.every((id) => wanted.includes(id) || optional.includes(id))
        );
      }, `popup shows ${wanted}`).catch(async (error) => {
        throw new Error(`${error.message}; it has ${JSON.stringify(await read())}`);
      });
      return read();
    };
    return {
      page,
      holds,
      /** Waits for a status and for exactly these buttons, and returns what is shown. */
      shows: (...ids) => holds(ids),
      /** "Turn on for this site", whichever id it has. */
      async turnOn() {
        const id = await waitFor(
          () =>
            page.evaluate(
              () =>
                [...document.querySelectorAll('button')].find(
                  (b) => b.checkVisibility() && /turn on/i.test(b.textContent),
                )?.id,
            ),
          'a "Turn on" button',
        );
        await page.click(`#${id}`);
      },
      /** What is shown, once the popup has filled itself in. */
      read: () =>
        waitFor(async () => {
          const found = await read();
          return found.status && found;
        }, 'the popup shows a status'),
      text: (id) =>
        page.evaluate((i) => document.getElementById(i)?.textContent.trim(), id),
      // The popup may close itself on a click, which is fine.
      click: (id) => page.click(`#${id}`),
      close: () => page.close().catch(() => {}),
    };
  };

  /** Returns the puppeteer page and the tab id of what `open` opens. */
  const newTab = async (open) => {
    const before = new Set((await tabs()).map((t) => t.id));
    const page = await open();
    const { id } = await waitFor(
      async () => (await tabs()).find((t) => !before.has(t.id)),
      'the new tab is listed',
    );
    return { page, id };
  };

  const openPrivateTab = async () => {
    const before = new Set(await browser.pages());
    const opened = await newTab(async () => {
      await evaluate(() =>
        (globalThis.browser ?? chrome).windows.create({
          incognito: true,
          url: 'https://start.example/',
        }),
      );
      return waitFor(
        async () => (await browser.pages()).find((p) => !before.has(p)),
        'the private window',
      );
    });
    const tab = handle(opened);
    await tab.landsOn('https://start.example/');
    return tab;
  };

  const tabHandle = async (url, { window = false, context = browser } = {}) => {
    const tab = handle(
      await newTab(() => context.newPage(window ? { type: 'window' } : {})),
    );
    if (url) await tab.visit(url);
    return tab;
  };

  const handle = ({ page, id }) => {
    const info = async () => (await tabs()).find((t) => t.id === id);
    const tab = {
      page,
      id,
      url: async () => (await info()).url,
      /** Waits until the tab has finished loading `expected`. */
      async landsOn(expected) {
        await waitFor(async () => {
          const now = await info();
          return now.status === 'complete' && now.url === expected;
        }, `tab arrives at ${expected}`).catch(async (error) => {
          throw new Error(`${error.message}; it is at ${await tab.url()}`);
        });
      },
      /** Like typing an address. Ends where the tab is expected to arrive. */
      async visit(address, expected = address) {
        // A navigation that the extension replaces fails here; landsOn decides.
        await page.goto(address, { timeout: 5000 }).catch(() => {});
        await tab.landsOn(expected);
      },
      async click(selector) {
        await page.bringToFront();
        await page.click(selector);
      },
      text: () => page.evaluate(() => document.body.textContent),
      badge: () =>
        evaluate(
          (tabId) => (globalThis.browser ?? chrome).action.getBadgeText({ tabId }),
          id,
        ),
      popup: () => popupHandle(id),

      /** The label on the page: { buttons, message, all, focused }, or null. */
      label: (untrustedClick = null) =>
        evaluate(
          async (tabId, click) => {
            const api = globalThis.browser ?? chrome;
            const [{ result }] = await api.scripting.executeScript({
              target: { tabId },
              func: globalThis.readLabel,
              args: [click],
            });
            return result;
          },
          id,
          untrustedClick,
        ),
      /** Waits for a label whose whole text matches, and returns it. */
      async offers(pattern = /Read in English/) {
        let last;
        return waitFor(async () => {
          last = await tab.label();
          return last && pattern.test(last.all) && last;
        }, `a label matching ${pattern}`).catch((error) => {
          throw new Error(`${error.message}; it has ${JSON.stringify(last)}`, {
            cause: error.cause,
          });
        });
      },
      noLabel: (timeout) =>
        waitFor(async () => (await tab.label()) === null, 'the label is gone', timeout),
      /** A real click with the mouse on a button of the label. */
      async pressLabel(name) {
        await page.bringToFront();
        const { x, y } = await waitFor(
          async () => (await tab.label())?.buttons[name],
          `a "${name}" button in the label`,
        );
        await page.mouse.click(x, y);
      },
      /** Takes the pointer off the label, which would otherwise stay on the page. */
      mouseAway: () => page.mouse.move(500, 100),
    };
    return tab;
  };

  return {
    browser,
    base,
    manifest,
    sites,
    store,
    stored,
    change,
    dynamicRules,
    sessionRules,
    async configure(values) {
      await store(values);
      await waitFor(async () => (await dynamicRules()).length > 0, 'redirect rules');
    },
    findTab: (url) =>
      waitFor(async () => (await tabs()).find((t) => t.url === url), `a tab at ${url}`),
    openTab: tabHandle,
    openPrivateTab,
    openExtensionPage,
    async reset() {
      await evaluate(async () => {
        const api = globalThis.browser ?? chrome;
        const own = await api.tabs.getCurrent();
        const others = (await api.tabs.query({})).filter((t) => t.id !== own.id);
        await api.tabs.remove(others.map((t) => t.id));
        await api.storage.local.clear();
      });
      await waitFor(
        async () =>
          (await dynamicRules()).length === 0 && (await sessionRules()).length === 0,
        'no rules are left over from the test before',
      );
      sites.clear();
    },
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
    close,
  };
}
