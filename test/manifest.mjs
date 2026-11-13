// DSH bundle-manifest self-check: validates the packaging rules a DSH plugin
// bundle must satisfy (metadata, locale, detail document, icon, exports, files).
// Pure static checks — no API calls, no DSH runtime required.
//
//   node test/manifest.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

let failures = 0;
function check(label, ok, detail) {
  if (!ok) failures += 1;
  console.log((ok ? 'PASS ' : 'FAIL ') + label + (detail ? ' — ' + detail : ''));
}

const rel = (p) => path.join(root, p);
const has = (p) => fs.existsSync(rel(p));
const sizeOf = (p) => fs.statSync(rel(p)).size;

// --- manifest basics -------------------------------------------------------
check('name/version present', !!pkg.name && /^\d+\.\d+\.\d+/.test(pkg.version || ''), pkg.name + '@' + pkg.version);
check('type is module', pkg.type === 'module');
check('main points to host half', pkg.main === './lib/index.js' && has('lib/index.js'));
check('patch declared and present', pkg.dsh?.bundle?.patch === './cordis.patch.yml' && has('cordis.patch.yml'));
check('client manifest declared', pkg.dsh?.client?.platform === 'web' && Array.isArray(pkg.dsh.client.inject) && has('lib/client.js'));
check('repository points at GitHub', /github\.com/.test(pkg.repository?.url || ''), pkg.repository?.url || '(missing)');
check('license present', pkg.license === 'MIT' && has('LICENSE'));

// --- exports ---------------------------------------------------------------
const exp = pkg.exports || {};
check('exports "." host half', exp['.'] === './lib/index.js');
check('exports "./client"', exp['./client'] === './lib/client.js');
check('exports "./locale/*.json"', exp['./locale/*.json'] === './locale/*.json');
check('exports "./icon"', exp['./icon'] === './icon.svg' && has('icon.svg'));

// --- files: every declared entry must resolve ------------------------------
const files = pkg.files || [];
check('files lists patch, locale, docs, icon', ['cordis.patch.yml', 'locale/*.json', 'docs', 'icon.svg'].every((f) => files.includes(f)), files.join(', '));
const unpacked = { 'locale/*.json': fs.readdirSync(rel('locale')).filter((f) => f.endsWith('.json')).map((f) => 'locale/' + f) };
for (const entry of files) {
  let ok = false;
  if (entry.includes('*')) {
    ok = (unpacked[entry] || []).length > 0;
  } else {
    ok = has(entry);
  }
  check('files entry resolves: ' + entry, ok);
}

// --- locale metadata -------------------------------------------------------
for (const [locale, detailName] of [['en', 'docs/DETAIL.md'], ['zh', 'docs/DETAIL.zh.md']]) {
  const file = 'locale/' + locale + '.json';
  let loc = null;
  try { loc = JSON.parse(fs.readFileSync(rel(file), 'utf8')); } catch { /* ignore */ }
  check(locale + ': locale parses', !!loc);
  const meta = (loc && loc.meta) || {};
  check(locale + ': meta.title', typeof meta.title === 'string' && meta.title.trim().length > 0, meta.title);
  check(locale + ': meta.description is substantive',
    typeof meta.description === 'string' && meta.description.length >= 120, (meta.description || '').length + ' chars');
  check(locale + ': meta.detail path', meta.detail === detailName, meta.detail || '(missing)');
  check(locale + ': detail document exists', has(detailName));
  if (has(detailName)) {
    const doc = fs.readFileSync(rel(detailName), 'utf8');
    const images = [...doc.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)];
    check(locale + ': detail document has exactly one image', images.length === 1, images.length + ' image(s)');
    const img = images[0]?.[1];
    check(locale + ': image file exists beside document', !!img && has(path.join(path.dirname(detailName), img)), img || '(none)');
    if (img) {
      const imgPath = path.join(path.dirname(detailName), img);
      check(locale + ': image is SVG', img.endsWith('.svg'));
      check(locale + ': image within 5 MiB', sizeOf(imgPath) <= 5 * 1024 * 1024, sizeOf(imgPath) + ' bytes');
      const svg = fs.readFileSync(rel(imgPath), 'utf8');
      check(locale + ': image is self-contained (no script/style/foreignObject/image)',
        !/<script|<style|foreignObject|<image/i.test(svg));
    }
  }
}

// --- icon ------------------------------------------------------------------
check('icon is SVG', has('icon.svg'));
if (has('icon.svg')) {
  check('icon within 256 KiB', sizeOf('icon.svg') <= 256 * 1024, sizeOf('icon.svg') + ' bytes');
  const svg = fs.readFileSync(rel('icon.svg'), 'utf8');
  check('icon declares 36x36 viewBox', /viewBox="0 0 36 36"/.test(svg));
  check('icon has no text element', !/<text|<style|<script|foreignObject|<image/i.test(svg));
}

// --- host export shape -----------------------------------------------------
const host = await import('../lib/index.js');
check('host exports inject array', Array.isArray(host.inject) && host.inject.length > 0, JSON.stringify(host.inject));
check('host exports apply(ctx)', typeof host.apply === 'function');
check('host has no default export', !('default' in host));

// --- client bundle ---------------------------------------------------------
const client = fs.readFileSync(rel('lib/client.js'), 'utf8');
check('client registers through __ModuleLoader__', client.includes('window.__ModuleLoader__.load'));
check('client declares the package id', client.includes(JSON.stringify(pkg.name)));

console.log(failures === 0 ? '\nMANIFEST OK' : '\n' + failures + ' FAILURE(S)');
process.exit(failures === 0 ? 0 : 1);
