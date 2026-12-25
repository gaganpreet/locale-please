import { browser } from 'wxt/browser';

const version = document.getElementById('version');
if (version) version.textContent = browser.runtime.getManifest().version;
