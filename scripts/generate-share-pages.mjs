// Post-build: write a static copy of index.html per shareable event with that
// event's Open Graph / Twitter tags. Link-preview crawlers (WhatsApp, Facebook,
// LinkedIn, Telegram) don't run JavaScript, so tags set inside the Angular app
// would never be seen. Firebase serves /events/<id>/index.html ahead of the
// SPA rewrite, and the page still boots the normal app.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const SITE = 'https://www.najus-msme.com';
const OUT  = 'dist/najus-sme/browser';

// Keep in step with EXTERNAL_EVENTS in src/app/core/services/api.service.ts.
const EVENTS = [
  // Youth Fair 2026 — disabled; see EXTERNAL_EVENTS in api.service.ts.
  // {
  // id: 'youth-fair-2026',
  // title: 'Youth Fair 2026 — 1 to 7 November, Dhaka',
  // description:
  // 'National Youth Fair 2026 by the Department of Youth Development (DYD). 1–7 Nov, 9:00 AM–10:00 PM at Old Commerce Fair Ground, Sher-e-Bangla Nagar, Dhaka. Register now.',
  // image: '/assets/images/events/youth-fair-2026-share.jpg',
  // },
];

const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const setMeta = (html, attr, key, value) => {
  const re = new RegExp(`(<meta\\s+${attr}="${key}"\\s+content=")[^"]*(")`);
  if (!re.test(html)) throw new Error(`meta ${key} not found in index.html`);
  return html.replace(re, `$1${esc(value)}$2`);
};

const indexPath = join(OUT, 'index.html');
if (!existsSync(indexPath)) throw new Error(`${indexPath} missing — run the build first`);
const base = readFileSync(indexPath, 'utf8');

for (const e of EVENTS) {
  const url = `${SITE}/events/${e.id}`;
  const img = SITE + e.image;
  let h = base;
  h = h.replace(/<title>[^<]*<\/title>/, `<title>${esc(e.title)} | NAJUS MSME</title>`);
  h = setMeta(h, 'name', 'description', e.description);
  h = h.replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${url}$2`);
  h = setMeta(h, 'property', 'og:type', 'article');
  h = setMeta(h, 'property', 'og:title', e.title);
  h = setMeta(h, 'property', 'og:description', e.description);
  h = setMeta(h, 'property', 'og:url', url);
  h = setMeta(h, 'property', 'og:image', img);
  h = setMeta(h, 'property', 'og:image:alt', e.title);
  h = h.replace('<meta property="og:locale"', '<meta property="og:image:width" content="1200">\n  <meta property="og:image:height" content="630">\n  <meta property="og:locale"');
  h = setMeta(h, 'name', 'twitter:card', 'summary_large_image');
  h = setMeta(h, 'name', 'twitter:title', e.title);
  h = setMeta(h, 'name', 'twitter:description', e.description);
  h = setMeta(h, 'name', 'twitter:image', img);
  h = setMeta(h, 'name', 'twitter:image:alt', e.title);

  const dir = join(OUT, 'events', e.id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), h);
  console.log(`share page → ${dir}/index.html`);
}
