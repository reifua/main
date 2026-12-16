import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';

import { loadYaml } from '../_form-engine/tools/yaml.mjs';
import { buildFormManifest } from '../node_modules/@realtyua/form-engine/tools/form-manifest.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'src', '_data');
const DIST_FORMS = join(ROOT, 'dist', 'assets', 'data', 'forms');
const LEGACY = join(ROOT, 'dist', 'assets', 'data', 'form-config.json');

function formConfigs() {
  return readdirSync(DATA)
    .filter((f) => /\.ya?ml$/.test(f))
    .map((f) => ({ file: f, id: f.replace(/\.ya?ml$/, ''), config: loadYaml(join(DATA, f)) }))
    .filter((x) => x.config && typeof x.config === 'object' && Array.isArray(x.config.steps) && x.config.id === x.id);
}

function assertManifest(manifest, config, label) {
  assert.equal(manifest.id, config.id, label + ': id');
  assert.ok(Array.isArray(manifest.fields) && manifest.fields.length > 0, label + ': fields');
  assert.ok(manifest.fields.every((f) => f.type !== 'widgets'), label + ': no widget defs in fields');
  assert.ok(manifest.settings && typeof manifest.settings === 'object', label + ': settings');
  assert.ok(manifest.submit && typeof manifest.submit === 'object', label + ': submit');
  assert.equal(typeof manifest.submit.sendEmail, 'boolean', label + ': submit.sendEmail boolean');
  const expectedSend = !(config.submit && config.submit.sendEmail === false);
  assert.equal(manifest.submit.sendEmail, expectedSend, label + ': sendEmail matches config');
  if (manifest.location) {
    assert.ok(Array.isArray(manifest.location.fields), label + ': location.fields');
  }
  if (manifest.captcha) {
    assert.equal(typeof manifest.captcha.action === 'string' || manifest.captcha.action === undefined, true, label + ': captcha.action');
  }
}

test('buildFormManifest produces a contract manifest for every YAML form config', () => {
  const configs = formConfigs();
  assert.ok(configs.length >= 3, 'expected add-property/add-rent/demo/notify configs');
  for (const { config, id } of configs) {
    assertManifest(buildFormManifest(config), config, id);
  }
});

test('demo manifest sets submit.sendEmail=false and keeps demo captcha action', () => {
  const demo = loadYaml(join(DATA, 'demo.yml'));
  const manifest = buildFormManifest(demo);
  assert.equal(manifest.id, 'demo');
  assert.equal(manifest.submit.sendEmail, false);
  assert.equal(manifest.captcha.action, 'demo');
});

test('add-rent manifest keeps add_property captcha action and sendEmail default true', () => {
  const cfg = loadYaml(join(DATA, 'add-rent.yml'));
  const manifest = buildFormManifest(cfg);
  assert.equal(manifest.id, 'add-rent');
  assert.equal(manifest.submit.sendEmail, true);
  assert.equal(manifest.captcha.action, 'add_property');
});

test('built site ships per-form manifests (legacy form-config.json may exist but worker does not use it)', (t) => {
  if (!existsSync(DIST_FORMS)) {
    t.skip('dist/ not built - run npm run build');
    return;
  }
  const configs = formConfigs();
  for (const { config, id } of configs) {
    const p = join(DIST_FORMS, id + '.json');
    assert.ok(existsSync(p), 'missing dist manifest for ' + id);
    const manifest = JSON.parse(readFileSync(p, 'utf8'));
    assertManifest(manifest, config, 'dist:' + id);
  }
  // Legacy alias may be emitted by FE-1 generator for add-property; worker contract uses /assets/data/forms/<id>.json only.
  if (existsSync(LEGACY)) {
    const legacy = JSON.parse(readFileSync(LEGACY, 'utf8'));
    assert.equal(legacy.id, 'add-property');
  }
});
