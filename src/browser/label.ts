// The small label on a page that has something to say. It is injected only then.
import { browser } from 'wxt/browser';

export type Label =
  | { kind: 'offer'; text: string; lang: string; site?: string; close: string }
  | { kind: 'done'; text: string; always?: boolean; undo?: boolean; back?: string };

// The API as the injected function sees it, where `browser` can be an element of the page.
declare const chrome: {
  runtime: { sendMessage(message: unknown): Promise<Label | null> };
};

/**
 * Runs in the page. The browser copies the source of this function there, so it can use
 * nothing from outside of it.
 */
function draw(first: Label) {
  document.querySelector(':root > locale-please')?.remove();
  const host = document.createElement('locale-please');
  const shadow = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  // Inside a shadow root, "!important" also wins over that of the page.
  style.textContent = `
    :host {
      all: initial !important;
      position: fixed !important;
      left: calc(12px + env(safe-area-inset-left)) !important;
      bottom: calc(12px + env(safe-area-inset-bottom)) !important;
      max-width: calc(100% - 24px) !important;
      z-index: 2147483647 !important;
      color-scheme: light dark !important;
    }
    @media print { :host { display: none !important; } }
    .box {
      display: flex;
      align-items: center;
      background: light-dark(#fff, #1f2b27);
      color: light-dark(#26332e, #e8f0ec);
      border: 1px solid light-dark(#c2cec9, #4a5e56);
      border-radius: 8px;
      box-shadow: 0 2px 8px rgb(20 32 42 / 14%);
      font: 14px / 1.3 system-ui, sans-serif;
    }
    button {
      min-height: 40px;
      margin: 0;
      padding: 0 8px;
      border: 0;
      border-radius: 7px;
      background: transparent;
      color: light-dark(#17594a, #7fd3bb);
      font: inherit;
      font-weight: 600;
      cursor: pointer;
    }
    button:focus-visible {
      outline: 3px solid light-dark(#a35f00, #ffd04a);
      outline-offset: -3px;
    }
    svg { flex: none; margin-left: 12px; }
    .done { padding: 10px 8px 10px 8px; }
    .done:last-child { padding-right: 14px; }
    .once { padding: 4px 4px 4px 8px; text-align: left; }
    .site { font-weight: 400; color: light-dark(#53655d, #b3c4bd); }
    .done ~ button { white-space: nowrap; }
    .undo, .back { padding-right: 14px; }
    .close {
      flex: none;
      width: 40px;
      padding: 0;
      color: light-dark(#53655d, #b3c4bd);
      font-weight: 400;
      font-size: 20px;
    }
    @media (hover: none) {
      .box { font-size: 15px; }
      button { min-height: 44px; }
      .close { width: 44px; }
    }
  `;
  const box = document.createElement('section');
  box.className = 'box';
  box.setAttribute('aria-label', 'Locale Please');
  shadow.append(style, box);

  const leave = () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', recount);
    window.removeEventListener('touchstart', touched, true);
    host.remove();
  };
  // It goes by itself, but not while the user is on it or cannot see it.
  let timer: ReturnType<typeof setTimeout> | undefined;
  let hovered = false;
  let focused = false;
  // On a phone, the browser can lay a panel over the page, such as its offer to translate.
  // The page cannot see that, but it is not touched before the panel is gone.
  // A phone that takes a pen has a "fine" pointer, but cannot hover either.
  let untouched = matchMedia('(hover: none)').matches;
  // A cookie window of the site can lie over the label, or keep clicks from it.
  const covered = () => {
    const { x, y, width, height } = host.getBoundingClientRect();
    return document.elementFromPoint(x + width / 2, y + height / 2) !== host;
  };
  let wasCovered = false;
  const count = (ms = 8000) => {
    clearTimeout(timer);
    if (untouched || hovered || focused || document.hidden) return;
    timer = setTimeout(() => {
      const isCovered = covered();
      if (isCovered) count(1000);
      else if (wasCovered) count();
      else leave();
      wasCovered = isCovered;
    }, ms);
  };
  const recount = () => count();
  document.addEventListener('visibilitychange', recount);
  const touched = () => {
    untouched = false;
    count();
  };
  if (untouched) {
    window.addEventListener('touchstart', touched, {
      capture: true,
      once: true,
      passive: true,
    });
  }
  box.addEventListener('pointerenter', () => {
    hovered = true;
    count();
  });
  box.addEventListener('pointerleave', () => {
    hovered = false;
    count();
  });
  box.addEventListener('focusin', (event) => {
    focused = (event.target as Element).matches(':focus-visible');
    count();
  });
  box.addEventListener('focusout', () => {
    focused = false;
    count();
  });

  // Shows who is speaking. As assets/icon.svg, and built by hand because pages can forbid
  // markup made from text.
  const drawing = (tag: string, attributes: Record<string, string>) => {
    const made = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attributes))
      made.setAttribute(name, value);
    return made;
  };
  const icon = drawing('svg', {
    viewBox: '0 0 128 128',
    width: '18',
    height: '18',
    'aria-hidden': 'true',
  });
  icon.append(
    drawing('rect', { width: '128', height: '128', rx: '28', fill: '#17594a' }),
    drawing('path', { fill: '#fff', d: 'M56 8h16v112H56z' }),
    drawing('path', { fill: '#ffd04a', d: 'M16 24h80l20 20-20 20H16z' }),
    drawing('path', { fill: '#fff', d: 'M112 72H32l-20 20 20 20h80z' }),
  );

  const element = (tag: string, className: string, text: string) => {
    const made = document.createElement(tag);
    made.className = className;
    made.textContent = text;
    return made;
  };

  const button = (name: string, text: string, type = name) => {
    const made = element('button', name, text) as HTMLButtonElement;
    made.type = 'button';
    made.addEventListener('click', async (event) => {
      // A click made by a script of the page is not the user's.
      if (!event.isTrusted) return;
      const next = await chrome.runtime.sendMessage({ type }).catch(() => null);
      if (next) show(next);
      else leave();
    });
    return made;
  };

  function show(label: Label) {
    // The button under the pointer or the focus may go away.
    focused = false;
    if (label.kind === 'offer') {
      const text = element('span', 'text', label.text);
      text.lang = label.lang;
      text.dir = 'auto';
      if (label.site) text.append(' ', element('span', 'site', `(${label.site})`));
      const once = button('once', '');
      once.append(text);
      // Closing the offer is the answer "off".
      const close = button('close', '×', 'off');
      close.setAttribute('aria-label', label.close);
      close.title = label.close;
      box.replaceChildren(icon, once, close);
    } else {
      const text = element('span', 'text done', label.text);
      text.setAttribute('role', 'status');
      box.replaceChildren(icon, text);
      if (label.always) box.append(button('always', 'Always do this'));
      if (label.undo) box.append(button('undo', 'Undo'));
      if (label.back) box.append(button('back', label.back));
    }
    count();
  }

  show(first);
  document.documentElement.append(host);
}

export function showLabel(tabId: number, label: Label): void {
  browser.scripting
    .executeScript({
      target: { tabId },
      func: draw,
      args: [label],
      // The page is ready, and waiting for all of it can take long.
      injectImmediately: true,
    })
    // The tab may be closed or on another page by now.
    .catch((error) => console.warn('No label on this page.', error));
}
