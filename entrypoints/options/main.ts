import { browser } from 'wxt/browser';
import { remember } from '../../src/browser/answers';
import { forgetCookies } from '../../src/browser/cookies';
import { defaultSettings } from '../../src/browser/defaults';
import {
  allLanguages,
  allRegions,
  languageName,
  languageOfVersion,
  regionName,
  siteName,
} from '../../src/browser/names';
import { rules } from '../../src/browser/rules';
import { hasSettings, load, save } from '../../src/browser/storage';
import { type Preview, preview } from '../../src/core/preview';
import type { Settings, Sites } from '../../src/core/settings';
import { orderedList } from './ordered-list';

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const home = element<HTMLSelectElement>('home');
const suggestions = element<HTMLInputElement>('suggestions');
const message = element('message');
const radios = [...document.querySelectorAll<HTMLInputElement>('input[name=store]')];
const byDomain = [...rules].sort((a, b) =>
  (a.domains[0] ?? '').localeCompare(b.domains[0] ?? ''),
);

function fill(
  select: HTMLSelectElement,
  values: string[],
  name: (value: string) => string,
) {
  const options = values
    .map((value) => new Option(name(value), value))
    .sort((a, b) => a.text.localeCompare(b.text));
  select.append(...options);
}

/** An entry with a name and what is said about it. */
function entry(name: string, text: string) {
  const strong = document.createElement('strong');
  strong.textContent = name;
  const span = document.createElement('span');
  span.append(strong, text);
  const item = document.createElement('li');
  item.append(span);
  return item;
}

const HAPPENS = { opens: 'Opens', asks: 'Asks first' };

/** A flag that is not read out, because the name of the country is next to it. */
function flagOf(region: string) {
  const image = document.createElement('img');
  image.className = 'flag';
  image.alt = '';
  image.src = `/flags/${region}.svg`;
  return image;
}

/** A row of the preview: the site, what happens there, and what opens. */
function previewRow(
  domain: string,
  found: Exclude<Preview, { result: 'stays' }>,
  home: string,
) {
  const row = document.createElement('tr');
  const site = document.createElement('th');
  site.scope = 'row';
  site.textContent = domain;
  const status = document.createElement('span');
  status.className = `status ${found.result}`;
  status.textContent = HAPPENS[found.result];
  const language = document.createElement('td');
  language.textContent = languageOfVersion(found.to);
  const { region } = new Intl.Locale(found.to);
  // Where a site has one store, the region is only a dialect.
  if (found.elsewhere || region === home) {
    const where = document.createElement('small');
    if (region) where.append(flagOf(region));
    where.append(siteName(found.to));
    language.append(' ', where);
  }
  const happens = document.createElement('td');
  happens.append(status);
  row.append(site, happens, language);
  return row;
}

/** So many sites are listed at first, as the list grows with every rule. */
const FIRST_SITES = 8;

async function start() {
  const { settings, sites } = await load();
  let answers: Sites = sites;
  const shown = settings ?? defaultSettings();
  const { languages, fallback } = shown;

  const addLanguage = element<HTMLSelectElement>('add-language');
  const addRegion = element<HTMLSelectElement>('add-region');
  fill(addLanguage, allLanguages(), languageName);
  fill(home, allRegions(), regionName);
  fill(addRegion, allRegions(), regionName);
  home.value = shown.home;
  for (const radio of radios) radio.checked = radio.value === shown.storeChange;
  suggestions.checked = shown.suggestions;

  /** The settings as the page has them. */
  const current = (): Settings => ({
    languages,
    home: home.value,
    fallback,
    storeChange: (radios.find((r) => r.checked)?.value ??
      'ask') as Settings['storeChange'],
    suggestions: suggestions.checked,
  });

  const allSites = element('all-sites');
  allSites.addEventListener('click', () => {
    const expanded = allSites.getAttribute('aria-expanded') === 'true';
    allSites.setAttribute('aria-expanded', String(!expanded));
    showPreview();
  });

  function showPreview() {
    const now = current();
    suggestions.disabled = now.storeChange === 'never';
    element('suggestions-hint').hidden = suggestions.disabled;
    const items = byDomain.flatMap((rule) => {
      const found = preview(rule, now, answers[rule.id]);
      return found && found.result !== 'stays'
        ? [previewRow(rule.domains[0] ?? rule.id, found, now.home)]
        : [];
    });
    const expanded = allSites.getAttribute('aria-expanded') === 'true';
    for (const row of items.slice(FIRST_SITES)) row.hidden = !expanded;
    element('preview').replaceChildren(...items);
    allSites.hidden = items.length <= FIRST_SITES;
    allSites.textContent = expanded ? 'Show fewer' : `Show all ${items.length} sites`;
    // Nothing happens before there are languages and a home region.
    element('meaning').hidden = items.length === 0 || missing().length > 0;
  }

  const missing = () =>
    [
      languages.length === 0 && 'add at least one language',
      !home.value && 'choose where you live',
    ].filter(Boolean);

  async function changed() {
    showPreview();
    if (missing().length) {
      message.textContent = `Not saved yet. Please ${missing().join(' and ')}.`;
      return;
    }
    await save({ settings: current() });
    message.textContent = 'Saved.';
  }

  orderedList({
    list: element('languages'),
    select: addLanguage,
    add: element('add-language-button'),
    values: languages,
    name: languageName,
    keep: 1,
    onChange: changed,
  });
  const regions = orderedList({
    list: element('fallback'),
    select: addRegion,
    add: element('add-region-button'),
    values: fallback,
    name: regionName,
    icon: flagOf,
    onChange: changed,
  });
  /** The home region is not one of the "other" ones. */
  const dropHome = () => {
    const at = fallback.indexOf(home.value);
    if (at < 0) return;
    fallback.splice(at, 1);
    regions.show();
  };
  // Runs after the list has added the region.
  element('add-region-button').addEventListener('click', () => {
    if (!fallback.includes(home.value)) return;
    dropHome();
    changed();
  });
  home.addEventListener('change', () => {
    dropHome();
    changed();
  });
  for (const control of [...radios, suggestions]) {
    control.addEventListener('change', changed);
  }

  function showAnswers() {
    const entries = Object.entries(answers).map(([id, answer]) => {
      // A site without a rule goes by its host name.
      const rule = rules.find((rule) => rule.id === id);
      return { id, answer, rule, domain: rule?.domains[0] ?? id };
    });
    entries.sort((a, b) => a.domain.localeCompare(b.domain));
    const items = entries.map(({ id, answer, rule, domain }) => {
      const opens = rule ? 'Opens another country’s site' : 'Opens in your language';
      const text = answer === 'always' ? opens : 'Stays as it is';
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = answer === 'always' ? 'Ask again' : 'Turn on';
      button.setAttribute('aria-label', `${button.textContent}: ${domain}`);
      button.addEventListener('click', async () => {
        // The background brings the redirect rules up to date by itself.
        await remember(id, undefined, async () => {});
        if (rule) await forgetCookies(rule);
        // Now, and not only when the change is reported, so that the focus has a place.
        await answersChanged();
        const next = element('answers').querySelector('button');
        (next ?? element('answers-title')).focus();
      });
      const item = entry(domain, text);
      item.append(button);
      return item;
    });
    element('answers').replaceChildren(...items);
    element('no-answers').hidden = items.length > 0;
    // Once shown it stays, so that the last answer does not take the focus along.
    if (items.length > 0) element('answered').hidden = false;
  }

  async function answersChanged() {
    const { sites } = await load();
    // Not drawn again for nothing, which would lose the focus.
    if (JSON.stringify(sites) === JSON.stringify(answers)) return;
    answers = sites;
    showAnswers();
    showPreview();
  }

  // The popup and the label on a page change the answers too.
  browser.storage.local.onChanged.addListener((changes) => {
    if ('sites' in changes) answersChanged();
  });

  showAnswers();
  if (settings) showPreview();
  // What was there stays until the user changes something.
  else if (await hasSettings()) {
    element('meaning').hidden = true;
    message.textContent = 'Please check these settings. The first change saves them.';
  } else changed();
}

start();

// Firefox for Android has no shortcuts, and the user can change or remove them.
browser.commands?.getAll().then((commands) => {
  const key = commands.find(({ name }) => name === 'switch')?.shortcut;
  const line = element('shortcut');
  line.hidden = !key;
  if (key) line.querySelector('kbd')?.append(key);
});
