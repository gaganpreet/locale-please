import {
  allLanguages,
  allRegions,
  languageName,
  regionName,
} from '../../src/browser/names';
import { load, save } from '../../src/browser/storage';
import { isLanguageTag } from '../../src/core/language-tag';
import type { Settings } from '../../src/core/settings';
import { orderedList } from './ordered-list';

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const home = element<HTMLSelectElement>('home');
const store = element<HTMLSelectElement>('store');
const message = element('message');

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

const clearMessage = () => {
  message.textContent = '';
};

async function start() {
  const { settings } = await load();
  // A home region is never guessed, not even from the browser's languages.
  const languages = settings?.languages ?? [
    ...new Set(navigator.languages.filter(isLanguageTag)),
  ];
  const fallback = settings?.fallback ?? [];

  const addLanguage = element<HTMLSelectElement>('add-language');
  const addRegion = element<HTMLSelectElement>('add-region');
  fill(addLanguage, allLanguages(), languageName);
  fill(home, allRegions(), regionName);
  fill(addRegion, allRegions(), regionName);
  home.value = settings?.home ?? '';
  store.value = settings?.storeChange === 'always' ? 'always' : 'never';

  const addChosenLanguage = orderedList({
    list: element('languages'),
    select: addLanguage,
    add: element('add-language-button'),
    values: languages,
    name: languageName,
    onChange: clearMessage,
  });
  const addChosenRegion = orderedList({
    list: element('fallback'),
    select: addRegion,
    add: element('add-region-button'),
    values: fallback,
    name: regionName,
    onChange: clearMessage,
  });
  home.addEventListener('change', clearMessage);
  store.addEventListener('change', clearMessage);

  element('save').addEventListener('click', async () => {
    // Somebody who chose an entry and went straight to Save wants it as well.
    addChosenLanguage();
    addChosenRegion();
    const missing = [
      languages.length === 0 && 'add at least one language',
      !home.value && 'choose a home region',
    ].filter(Boolean);
    if (missing.length) {
      message.textContent = `Not saved. Please ${missing.join(' and ')}.`;
      return;
    }
    const storeChange = store.value as Settings['storeChange'];
    await save({
      settings: { languages, home: home.value, fallback, storeChange },
    });
    message.textContent = 'Saved.';
  });
}

start();
