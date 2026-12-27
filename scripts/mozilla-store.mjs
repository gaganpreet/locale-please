// The add-on's page in Mozilla's store, from the texts in this repository. Runs next to the
// Mozilla key in the release workflow, so it uses nothing but Node.js and web-ext.
//   node scripts/mozilla-store.mjs text      prints the metadata for `web-ext sign`
//   node scripts/mozilla-store.mjs page      sets the rest: privacy policy, icon, pictures
import { readFileSync } from 'node:fs';

const API =
  'https://addons.mozilla.org/api/v5/addons/addon/locale-please@gaganpreet.github.io/';
const REPOSITORY = 'https://github.com/gaganpreet/locale-please';
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const listing = read('docs/store-listing.md');
function section(title) {
  const text = listing.split(/^## /m).find((part) => part.startsWith(`${title}\n`));
  if (!text) throw new Error(`docs/store-listing.md has no "${title}"`);
  return text.slice(title.length).trim();
}

/** Mozilla accepts at most 250 characters for the summary. */
export function metadata() {
  const summary = section('Summary');
  if (summary.length > 250) throw new Error('The summary is too long');
  return {
    slug: 'locale-please',
    summary: { 'en-US': summary },
    description: { 'en-US': section('Description') },
    homepage: { 'en-US': REPOSITORY },
    support_url: { 'en-US': `${REPOSITORY}/issues/new/choose` },
    support_email: { 'en-US': section('Support email') },
    categories: ['language-support'],
    version: {
      license: 'MIT',
      approval_notes: section('Notes for reviewers'),
      release_notes: { 'en-US': section('What is new') },
    },
  };
}

/** The store shows no headings, so they become bold. */
export function privacyPolicy() {
  return read('PRIVACY.md')
    .replace(/^# .*\n+/, '')
    .replace(/^## (.*)$/gm, '**$1**');
}

/** From lines such as "1. `settings.png`: The settings page." */
export function pictures() {
  const found = [...section('Pictures').matchAll(/^\d+\. `([\w.-]+)`: (.+)$/gm)];
  if (found.length === 0) throw new Error('docs/store-listing.md lists no pictures');
  return found.map(([, file, caption]) => ({ file, caption }));
}

/** Signed by web-ext, as for its own requests to Mozilla. */
export async function authorization(apiKey, apiSecret) {
  if (!apiKey || !apiSecret) throw new Error('The Mozilla key is missing');
  // Its package does not export this, hence the path.
  const { JwtApiAuth } = await import('../node_modules/web-ext/lib/util/submit-addon.js');
  return new JwtApiAuth({ apiKey, apiSecret }).getAuthHeader();
}

async function call(method, path, body) {
  const { WEB_EXT_API_KEY, WEB_EXT_API_SECRET } = process.env;
  const headers = {
    Authorization: await authorization(WEB_EXT_API_KEY, WEB_EXT_API_SECRET),
  };
  if (typeof body === 'string') headers['Content-Type'] = 'application/json';
  const response = await fetch(API + path, { method, headers, body });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text}`);
  return text ? JSON.parse(text) : undefined;
}

const png = (path) =>
  new Blob([readFileSync(new URL(`../${path}`, import.meta.url))], { type: 'image/png' });

/** The store does not take the icon from the extension. */
async function replaceIcon() {
  const form = new FormData();
  form.set('icon', png('public/icon/128.png'), 'icon.png');
  await call('PATCH', '', form);
}

/** The new ones first, so that a failure never leaves the page without pictures. */
async function replacePictures() {
  const old = (await call('GET', '')).previews ?? [];
  for (const [position, { file, caption }] of pictures().entries()) {
    const form = new FormData();
    form.set('image', png(`assets/store/${file}`), file);
    form.set('position', String(position));
    const { id } = await call('POST', 'previews/', form);
    await call(
      'PATCH',
      `previews/${id}/`,
      JSON.stringify({ caption: { 'en-US': caption } }),
    );
  }
  for (const { id } of old) await call('DELETE', `previews/${id}/`);
}

if (process.argv[2] === 'text') console.log(JSON.stringify(metadata(), null, 2));
if (process.argv[2] === 'page') {
  const policy = { privacy_policy: { 'en-US': privacyPolicy() } };
  await call('PATCH', 'eula_policy/', JSON.stringify(policy));
  await replaceIcon();
  await replacePictures();
}
