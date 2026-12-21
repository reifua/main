import { test } from 'node:test';
import assert from 'node:assert/strict';

import { readFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadYaml } from '../_form-engine/tools/yaml.mjs';
import { parseHTML } from 'linkedom';
import { boot } from '@realtyua/form-engine/runtime/app.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

// Boot the Eleventy adapter from npm package against a stub config.
async function bakeNotifyModal() {
  const { default: register } = await import('@realtyua/form-engine/adapters/eleventy/lib/form-engine.js');
  const hooks = {};
  const shortcodes = {};
  const globalData = {};
  await register({
    on: (event, fn) => { hooks[event] = fn; },
    addShortcode: (name, fn) => { shortcodes[name] = fn; },
    addWatchTarget: () => {},
    globalData,
  });
  await hooks.beforeBuild();
  const configIsland = shortcodes.notifyConfigIsland();
  const pageJson = shortcodes.notifyPageJson('test-uid', '/property/url/', 'test@example.com', 'Test Property');
  const version = shortcodes.formEngineVersion();
  return { configIsland, pageJson, version };
}

async function bakeFormApp(name) {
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
  return shortcodes.formApp(name);
}

test('notify modal partial exists with Tailwind markup', () => {
  const modal = read('src/_includes/partials/notify-modal.njk');
  assert.match(modal, /<div class="fixed inset-0 z-50 overflow-y-auto hidden" id="notifyModal"/);
  assert.match(modal, /class="flex min-h-screen items-center justify-center p-4 sm:items-center sm:p-0"/);
  assert.match(modal, /class="fixed inset-0 bg-black bg-opacity-50" data-dismiss="modal"/);
  assert.match(modal, /class="relative w-full max-w-2xl bg-white rounded-lg shadow-xl transform transition-all"/);
  assert.match(modal, /class="text-lg font-semibold text-gray-900" id="notifyModalLabel"/);
  assert.match(modal, /class="text-2xl leading-none text-gray-500 hover:text-gray-700" data-dismiss="modal"/);
  assert.match(modal, /class="p-6"/);
});

test('notify modal declares aria-modal on the dialog root', () => {
  const modal = read('src/_includes/partials/notify-modal.njk');
  assert.match(
    modal,
    /<div class="fixed inset-0 z-50 overflow-y-auto hidden" id="notifyModal"[^>]*role="dialog"[^>]*aria-modal="true"/
  );
});

test('notify modal includes notify-app with its own notify-worker endpoint', () => {
  const modal = read('src/_includes/partials/notify-modal.njk');
  assert.match(modal, /id="notify-app" data-endpoint="https:\/\/notify-worker\.nameless-shape-ac40\.workers\.dev"/);
});

test('notify modal includes config island via notifyConfigIsland shortcode', () => {
  const modal = read('src/_includes/partials/notify-modal.njk');
  assert.match(modal, /<script id="notify-config" type="application\/json">\{\% notifyConfigIsland \%\}<\/script>/);
});

test('notify modal includes page data via notifyPageJson shortcode', () => {
  const modal = read('src/_includes/partials/notify-modal.njk');
  assert.match(modal, /<script id="notify-page" type="application\/json">\{\% notifyPageJson uid, page\.url \| url, email, title \%\}<\/script>/);
});

test('notify modal includes app.js with version from formEngineVersion shortcode', () => {
  const modal = read('src/_includes/partials/notify-modal.njk');
  assert.match(modal, /<script type="module" src="\{\{ '\/assets\/js\/form-engine\/app\.js' \| url \}\}\?v=\{\% formEngineVersion \%\}"><\/script>/);
});

test('notify modal has no Alpine attributes', () => {
  const modal = read('src/_includes/partials/notify-modal.njk');
  assert.doesNotMatch(modal, /\bx-[a-z]+=/);
  assert.doesNotMatch(modal, /\b@[a-z]+/);
  assert.doesNotMatch(modal, /\b:[a-z-]+=/);
});

test('default layout includes notify modal conditionally on notify flag', () => {
  const layout = read('src/_includes/layouts/default.njk');
  assert.match(layout, /\{%\s*if notify\s*%\}/);
  assert.match(layout, /\{%\s*include "partials\/notify-modal\.njk"\s*%\}/);
  assert.match(layout, /\{%\s*endif\s*%\}/);
});

test('notify modal delegates open/close to bindModals so captcha mounts on shown', () => {
  const layout = read('src/_includes/layouts/default.njk');
  // The engine fires show/shown/hidden.bs.modal for non-Bootstrap dialogs;
  // modal-form.js mounts captcha on `shown`. Direct class toggling on open
  // would skip that event and leave #captcha-widget empty.
  assert.match(layout, /show\.bs\.modal/);
  assert.match(layout, /hide\.bs\.modal/);
  assert.match(layout, /hidden\.bs\.modal/);
  assert.doesNotMatch(layout, /getElementById\(['"]notify-trigger['"]\)/);
  // wireActions() stops the click on [data-dismiss] from reaching bindModals(),
  // so the engine only fires `hide` - finish it here and re-fire `hidden`.
  assert.match(layout, /addEventListener\(['"]hide\.bs\.modal['"]/);
  assert.match(layout, /modal\.classList\.add\(['"]hidden['"]\)/);
  assert.match(layout, /dispatchEvent\(new CustomEvent\(['"]hidden\.bs\.modal['"]/);
});

test('notify modal remembers the opener and restores focus on close', () => {
  const layout = read('src/_includes/layouts/default.njk');
  assert.match(layout, /var trigger = null;/);
  assert.match(
    layout,
    /addEventListener\(['"]show\.bs\.modal['"][\s\S]{0,200}?trigger = document\.activeElement;/
  );
  assert.match(
    layout,
    /addEventListener\(['"]shown\.bs\.modal['"][\s\S]{0,200}?modal\.focus\(\);/
  );
  assert.match(
    layout,
    /addEventListener\(['"]hidden\.bs\.modal['"][\s\S]{0,300}?trigger\.focus\(\);/
  );
  assert.match(layout, /document\.contains\(trigger\)/);
});

test('notify modal traps Tab inside the dialog but lets Escape close it', () => {
  const layout = read('src/_includes/layouts/default.njk');
  const keydown = layout.match(
    /document\.addEventListener\(['"]keydown['"], function\(e\) \{[\s\S]*?\n            \}\);/
  );
  assert.ok(keydown, 'the inline script installs one keydown listener');
  const handler = keydown[0];
  assert.match(handler, /e\.key !== 'Tab'/);
  assert.match(handler, /e\.shiftKey/);
  assert.match(handler, /items\[0\]/);
  assert.match(handler, /last\.focus\(\)/);
  assert.match(handler, /first\.focus\(\)/);

  const escapeBranch = handler.match(/if \(e\.key === 'Escape'[\s\S]*?\n                \}/);
  assert.ok(escapeBranch, 'Escape still closes the dialog');
  assert.match(escapeBranch[0], /hide\.bs\.modal/);
  assert.doesNotMatch(escapeBranch[0], /preventDefault/);
});

test('notify modal keeps the d-none status contract without loading Bootstrap', () => {
  const modal = read('src/_includes/partials/notify-modal.njk');
  // Boot status blocks and the submit button are toggled with `d-none` by the
  // engine. The Tailwind page defines that one utility itself and collapses
  // the otherwise-empty grid cells.
  assert.match(modal, /\.d-none\s*\{\s*display:\s*none\s*!important/);
  assert.match(modal, /#notify-app div:has\(> #notify-success\.d-none\)/);
  assert.match(modal, /#notify-app div:has\(> #notify-submit\.d-none\)/);
  assert.doesNotMatch(modal, /bootstrap4\.css/);
});

test('rental_entry layout enables notify and has correct front matter', () => {
  const layout = read('src/_includes/layouts/rental_entry.njk');
  assert.match(layout, /^notify:\s*true$/m);
  assert.doesNotMatch(layout, /notifyPage/); // notifyPage now handled in partial via shortcode
  // bindModals() needs these to open a Tailwind dialog and fire `shown`,
  // which is what mounts the captcha in modal-form.js.
  assert.match(layout, /id="notify-trigger"[^>]*data-toggle="modal"/);
  assert.match(layout, /data-target="#notifyModal"/);
});

test('notify config validates against schema', () => {
  const config = loadYaml(join(ROOT, 'src/_data/notify.yml'));
  assert.ok(config, 'notify.yml should load');
  assert.equal(config.id, 'notify');
  assert.equal(config.version, 1);
  // Basic schema checks
  assert.ok(config.behavior && config.behavior.mode === 'modal');
  assert.ok(config.behavior.modal === '#notifyModal');
  assert.ok(config.steps && Array.isArray(config.steps) && config.steps.length > 0);
});

test('notify config has behavior.mode modal', () => {
  const notifyConfig = read('src/_data/notify.yml');
  assert.match(notifyConfig, /behavior:/);
  assert.match(notifyConfig, /mode:\s*modal/);
  assert.match(notifyConfig, /modal:\s*"#notifyModal"/);
});

test('notify config has captcha widget', () => {
  const notifyConfig = read('src/_data/notify.yml');
  assert.match(notifyConfig, /name: captcha/);
  assert.match(notifyConfig, /widget: captcha/);
  assert.match(notifyConfig, /element_id: captcha/);
});

test('site data has one defaultFormEndpoint and no legacy per-form endpoints', () => {
  const siteData = read('src/_data/site.js');
  assert.match(siteData, /defaultFormEndpoint:\s*['"]https:\/\/add-rent-worker\.nameless-shape-ac40\.workers\.dev['"]/);
  assert.doesNotMatch(siteData, /addPropertyEndpoint/);
  assert.doesNotMatch(siteData, /demoEndpoint/);
  assert.doesNotMatch(siteData, /notifyEndpoint/);
});

test('notify modal config island carries the whole config file', async () => {
  const { configIsland } = await bakeNotifyModal();
  const config = JSON.parse(configIsland);
  // The Jekyll twin ships `site.data.notify | jsonify`; the island must be
  // that same JSON, not renderPage's derived {theme, settings, steps, ...}.
  assert.deepEqual(config, loadYaml(join(ROOT, 'src/_data/notify.yml')));
  assert.equal(config.id, 'notify');
  assert.equal(config.version, 1);
  assert.equal(config.behavior.mode, 'modal');
  assert.equal(config.behavior.modal, '#notifyModal');
  // notify.yml now carries theme: tailwind
  assert.equal(config.theme, 'tailwind');
});

test('notify modal config island escapes every < so the script tag cannot close early', async () => {
  const { configIsland } = await bakeNotifyModal();
  assert.doesNotMatch(configIsland, /</);
});

test('the notify island boots through the modal glue with the notify form contract', async () => {
  const { configIsland, pageJson } = await bakeNotifyModal();
  const html = `<!doctype html><html><body>
    <div class="fixed inset-0 z-50 overflow-y-auto hidden" id="notifyModal"><div class="p-6">
      <div id="notify-app" data-endpoint="https://notify-worker.nameless-shape-ac40.workers.dev"></div>
      <script id="notify-config" type="application/json">${configIsland}</script>
      <script id="notify-page" type="application/json">${pageJson}</script>
    </div></div>
  </body></html>`;
  const { window } = parseHTML(html);
  globalThis.window = window;
  globalThis.document = window.document;

  const handles = boot(window.document);
  assert.equal(handles.length, 1, 'the notify island boots exactly one form');
  assert.equal(handles[0].mode, 'modal', 'behavior.mode: modal routes the boot through bootModal');
  const form = window.document.querySelector('#notify-app form');
  assert.ok(form, 'the form mounts into #notify-app');
  assert.equal(form.getAttribute('id'), 'notify-form');
  assert.equal(form.getAttribute('data-form'), 'notify');
});

test('notify modal page JSON shortcode produces correct structure', async () => {
  const { pageJson } = await bakeNotifyModal();
  const page = JSON.parse(pageJson);
  assert.equal(page.uid, 'test-uid');
  assert.equal(page.property_url, '/property/url/');
  assert.equal(page.property_email, 'test@example.com');
  assert.equal(page.property_title, 'Test Property');
});

test('formEngineVersion shortcode returns version string', async () => {
  const { version } = await bakeNotifyModal();
  assert.match(version, /^[0-9a-f]{12}$/);
});

test('Tailwind page (add-rent) still works after notify changes', async () => {
  const html = await bakeFormApp('add-rent');
  assert.match(html, /<form id="add-rent-form"/);
  assert.match(html, /"theme":"tailwind"/);
  assert.match(html, /data-endpoint="https:\/\/add-rent-worker\.nameless-shape-ac40\.workers\.dev"/);
  assert.doesNotMatch(html, /[?&]form=demo/);
});

test('Tailwind page (demo) still works after notify changes', async () => {
  const html = await bakeFormApp('demo');
  assert.match(html, /<form id="demo-form"/);
  assert.match(html, /"theme":"tailwind"/);
  assert.doesNotMatch(html, /[?&]form=demo/);
});