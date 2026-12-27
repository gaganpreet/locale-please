// The add-on's page in Mozilla's store, from the texts in this repository. Runs next to the
// Mozilla key in the release workflow, so it uses nothing but Node.js.
//   node scripts/mozilla-store.mjs text      prints the metadata for `web-ext sign`
//   node scripts/mozilla-store.mjs pictures  replaces the pictures on the page
import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

const API =
  'https://addons.mozilla.org/api/v5/addons/addon/locale-please@gaganpreet.github.io/';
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
    homepage: { 'en-US': 'https://github.com/gaganpreet/locale-please' },
    categories: ['language-support'],
    version: { license: 'MIT', approval_notes: read('SOURCE_CODE_REVIEW.md') },
  };
}

/** From lines such as "1. `settings.png`: The settings page." */
export function pictures() {
  const found = [...section('Pictures').matchAll(/^\d+\. `([\w.-]+)`: (.+)$/gm)];
  if (found.length === 0) throw new Error('docs/store-listing.md lists no pictures');
  return found.map(([, file, caption]) => ({ file, caption }));
}

function token() {
  const { WEB_EXT_API_KEY: iss, WEB_EXT_API_SECRET: secret } = process.env;
  if (!iss || !secret) throw new Error('The Mozilla key is missing');
  const now = Math.floor(Date.now() / 1000);
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const claims = { iss, jti: randomUUID(), iat: now, exp: now + 60 };
  const body = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(claims)}`;
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
}

async function call(method, path, body) {
  const headers = { Authorization: `JWT ${token()}` };
  if (typeof body === 'string') headers['Content-Type'] = 'application/json';
  const response = await fetch(API + path, { method, headers, body });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text}`);
  return text ? JSON.parse(text) : undefined;
}

/** The new ones first, so that a failure never leaves the page without pictures. */
async function replacePictures() {
  const old = (await call('GET', '')).previews ?? [];
  for (const [position, { file, caption }] of pictures().entries()) {
    const form = new FormData();
    const bytes = readFileSync(new URL(`../assets/store/${file}`, import.meta.url));
    form.set('image', new Blob([bytes], { type: 'image/png' }), file);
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
if (process.argv[2] === 'pictures') await replacePictures();
