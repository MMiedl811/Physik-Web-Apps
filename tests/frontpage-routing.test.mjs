import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const base = new URL('https://mmiedl811.github.io/Physik-Web-Apps/');
const home = await readFile(path.join(root, 'index.html'), 'utf8');
const readme = await readFile(path.join(root, 'README.md'), 'utf8');
const ids = html => [...html.matchAll(/\sid=["']([^"']+)["']/gi)].map(m => m[1]);
const anchors = html => [...html.matchAll(/<a\s[^>]*?href=["']([^"']+)["'][^>]*>/gi)];
const cards = anchors(home).filter(([tag]) => /\sclass=["']card["']/.test(tag)).map(m => m[1]);

function localFile(url) {
  assert.equal(url.origin, base.origin);
  assert.ok(url.pathname.startsWith(base.pathname), url.href);
  const relative = decodeURIComponent(url.pathname.slice(base.pathname.length));
  return relative.endsWith('/') || !relative ? relative + 'index.html' : relative;
}

function checkAnchor(url, html) {
  if (url.hash) assert.ok(ids(html).includes(decodeURIComponent(url.hash.slice(1))), url.href);
}

test('Themensprünge, Nutzungshinweis und README führen zu gültigen Zielen', () => {
  assert.equal(new Set(ids(home)).size, ids(home).length);
  assert.ok(ids(home).includes('nutzung'));
  const jumps = anchors(home).map(m => m[1]).filter(h => h.startsWith('#'));
  for (const id of ids(home).filter(id => id.startsWith('topic-'))) {
    assert.ok(jumps.includes('#' + id), id);
  }
  for (const jump of jumps) checkAnchor(new URL(jump, base), home);
  assert.ok(readme.includes('](' + base.href + ')'));
  for (const [, href] of readme.matchAll(/\]\((https:\/\/mmiedl811\.github\.io\/[^)]+)\)/gi)) {
    const url = new URL(href);
    if (localFile(url) === 'index.html') checkAnchor(url, home);
    else assert.ok(cards.some(card => localFile(new URL(card, base)) === localFile(url)), href);
  }
});

test('Alle App-Pfade stimmen auch bei exakter Großschreibung und führen zurück', async () => {
  assert.ok(cards.length > 0);
  const files = new Set();
  for (const href of cards) {
    const app = new URL(href, base);
    const file = localFile(app);
    assert.ok(!files.has(file), href);
    files.add(file);
    let current = root;
    for (const part of file.split('/')) {
      assert.ok((await readdir(current)).includes(part), href);
      current = path.join(current, part);
    }
    const html = await readFile(current, 'utf8');
    checkAnchor(app, html);
    const returns = anchors(html).map(([, link]) => new URL(link, app))
      .filter(url => url.origin === base.origin && [base.pathname, base.pathname + 'index.html'].includes(url.pathname));
    assert.ok(returns.some(url => url.hash !== '#nutzung'), href);
    for (const url of returns) checkAnchor(url, home);
  }
});
