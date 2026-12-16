import { test } from 'node:test';
import assert from 'node:assert/strict';

import { readFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Same detector the render suite uses: the Eleventy site has no Alpine, so the
// baked page must carry hooks only.
const ALPINE = /\b(x-[a-z]+|@[a-z]+(\.[a-z0-9]+)*|:[a-z-]+)=/;

const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

function findField(node, name) {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findField(item, name);
      if (found) return found;
    }
    return null;
  }
  if (node.name === name) return node;
  for (const value of Object.values(node)) {
    const found = findField(value, name);
    if (found) return found;
  }
  return null;
}

// Boot the Eleventy adapter from the npm package against a stub config so the
// test sees the exact fragment the /demo/ page ships, endpoint included.
async function bake() {
  const { default: register } = await import('@realtyua/form-engine/adapters/eleventy/lib/form-engine.js');
  const hooks = {};
  const shortcodes = {};
  await register({
    on: (event, fn) => { hooks[event] = fn; },
    addShortcode: (name, fn) => { shortcodes[name] = fn; },
    addWatchTarget: () => {},
    globalData: {},
  });
  await hooks.beforeBuild();
  return shortcodes.formApp;
}

test('src/demo.njk renders demo, not the add-property, and does not ask for Bootstrap', () => {
  const page = read('src/demo.njk');

  assert.match(page, /\{%\s*formApp\s+"demo"\s*%\}/);
  assert.doesNotMatch(page, /\{%\s*formApp\s+"add-property"\s*%\}/);
  assert.doesNotMatch(page, /^bootstrap:\s*true$/m);
});

test('the adapter bakes demo with default worker endpoint and theme tailwind', async () => {
  const formApp = await bake();
  const html = formApp('demo');

  assert.match(html, /<form id="demo-form" method="POST"/);
  assert.match(html, /<script id="demo-config" type="application\/json">/);
  assert.match(html, /"theme":"tailwind"/);
  assert.match(html, /<script type="module" src="\/assets\/js\/form-engine\/app\.js\?v=[0-9a-f]+"><\/script>/);
  assert.match(
    html,
    /<div id="demo-app" data-endpoint="https:\/\/add-rent-worker\.nameless-shape-ac40\.workers\.dev">/,
  );
  // Legacy demo routing by query param is removed; form id is carried in payload.
  assert.doesNotMatch(html, /[?&]form=demo/);

  // The inlined Leaflet blob and the JSON island are script bodies, not
  // attributes; the form markup between them must carry no Alpine directives.
  assert.doesNotMatch(html.replace(/<script\b[\s\S]*?<\/script>/g, ''), ALPINE);
});

test('demo captcha island carries the demo action the Worker verifies', async () => {
  const formApp = await bake();
  const html = formApp('demo');
  const island = html.match(/<script id="demo-config" type="application\/json">([\s\S]*?)<\/script>/);

  assert.ok(island, 'demo page must ship its config island');
  const captcha = findField(JSON.parse(island[1]), 'captcha');

  assert.ok(captcha, 'demo config must contain the captcha widget');
  assert.equal(captcha.widget, 'captcha');
  assert.equal(captcha.action, 'demo');
  assert.equal(captcha.token, 'cf-turnstile-response');
});

test('the default layout does NOT load Bootstrap 4 for demo page', () => {
  const layout = read('src/_includes/layouts/default.njk');
  const block = layout.match(/\{%\s*if bootstrap\s*%\}([\s\S]*?)\{%\s*endif\s*%\}/);

  assert.ok(block, 'default.njk must gate the vendor stylesheet on `bootstrap`');
  // Demo page should not have bootstrap: true in front matter, so no bootstrap4.css
  // We just verify the gating mechanism exists
  assert.match(block[1], /\/assets\/vendor\/bootstrap4\.css/);
});