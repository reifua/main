import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';

import { loadYaml } from '../_form-engine/tools/yaml.mjs';
import { buildFormManifest } from '../lib/form-manifest.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG = join(ROOT, 'src', '_data', 'add-property.yml');
const DIST_MANIFEST = join(ROOT, 'dist', 'assets', 'data', 'form-config.json');

function assertManifest(manifest, label) {
  assert.ok(Array.isArray(manifest.fields) && manifest.fields.length > 0, `${label}: fields`);
  assert.ok(
    manifest.fields.every((f) => f.type !== 'widgets'),
    `${label}: widget definitions are not fields`
  );
  assert.equal(manifest.locationWidget, 'location_widget', `${label}: locationWidget`);
  assert.ok(Array.isArray(manifest.location) && manifest.location.length > 0, `${label}: location`);
  assert.ok(manifest.captcha, `${label}: captcha`);
  assert.equal(manifest.captcha.action, 'add_property', `${label}: captcha.action`);
  assert.equal(manifest.captcha.token, 'cf-turnstile-response', `${label}: captcha.token`);
  assert.ok(manifest.settings.title, `${label}: settings`);
}

test('form manifest is built from the add-property config', () => {
  assertManifest(buildFormManifest(loadYaml(CONFIG)), 'config');
});

test('built site ships a valid manifest for the Worker', (t) => {
  if (!existsSync(DIST_MANIFEST)) {
    t.skip('dist/ not built - run npm run build');
    return;
  }
  const manifest = JSON.parse(readFileSync(DIST_MANIFEST, 'utf8'));
  assertManifest(manifest, 'dist');
});
