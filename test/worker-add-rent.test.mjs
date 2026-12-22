import test from 'node:test';
import assert from 'node:assert/strict';

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Worker sources were moved out of the public repo (04f0073) into the private
// realtyua/workers repo; override with WORKERS_ROOT if checked out elsewhere.
const WORKERS_ROOT = process.env.WORKERS_ROOT
  || 'C:/Users/Vasyl/Documents/GitHub/realtyua/workers/reifua';
const SRC = join(WORKERS_ROOT, 'add-rent', 'src');
const hasSources = existsSync(join(SRC, 'index.js')) && existsSync(join(SRC, 'turnstile.js'));

let worker;
let loadManifest;
let isValidFormId;
if (hasSources) {
  worker = (await import(pathToFileURL(join(SRC, 'index.js')).href)).default;
  ({ loadManifest, isValidFormId } = await import(pathToFileURL(join(SRC, 'turnstile.js')).href));
}
const t = hasSources ? test : test.skip;

function makeEnv(overrides = {}) {
  const sent = [];
  return {
    sent,
    env: {
      TURNSTILE_SECRET_KEY: 'secret',
      ADD_RENT_EMAIL: 'info@realestate.net.ua',
      MAIL_FROM: 'noreply@sent.rent.if.ua',
      EMAIL: { send: async (msg) => { sent.push(msg); } },
      ...overrides,
    },
  };
}

function manifestFor(id, { sendEmail = true, action = 'add_property' } = {}) {
  return {
    id,
    fields: [
      { name: 'name', type: 'text', label: 'Імя', required: true },
      { name: 'email', type: 'email', label: 'Email' },
      { name: 'message', type: 'textarea', label: 'Повідомлення' },
    ],
    location: [],
    locationWidget: null,
    captcha: { action, token: 'cf-turnstile-response' },
    settings: {},
    submit: { sendEmail },
  };
}

function jsonRequest(body, url = 'https://worker.example/') {
  return new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://www.rent.if.ua' },
    body: JSON.stringify(body),
  });
}

function multipartRequest({ form, data, token = 'tok' }, url = 'https://worker.example/') {
  const fd = new FormData();
  if (form !== undefined) fd.set('form', form);
  fd.set('data', JSON.stringify(data));
  fd.set('cf-turnstile-response', token);
  return new Request(url, { method: 'POST', headers: { origin: 'https://www.rent.if.ua' }, body: fd });
}

function installGlobals({ manifestById, turnstile = { success: true, action: 'add_property', hostname: 'www.rent.if.ua' } }) {
  const store = new Map();
  globalThis.caches = {
    default: {
      match: async (url) => store.get(url) || null,
      put: async (url, res) => { store.set(url, res); },
    },
  };
  globalThis.fetch = async (url, opts) => {
    const u = String(url);
    if (u.includes('challenges.cloudflare.com/turnstile/v0/siteverify')) {
      return new Response(JSON.stringify(turnstile), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    const m = u.match(/\/assets\/data\/forms\/([a-z0-9-]+)\.json$/);
    if (m) {
      const manifest = manifestById[m[1]];
      if (!manifest) return new Response('not found', { status: 404 });
      return new Response(JSON.stringify(manifest), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response('not found', { status: 404 });
  };
}

t('form id validation accepts config ids and rejects bad values', () => {
  assert.equal(isValidFormId('add-property'), true);
  assert.equal(isValidFormId('demo'), true);
  assert.equal(isValidFormId('add_rent'), false);
  assert.equal(isValidFormId('../x'), false);
  assert.equal(isValidFormId(''), false);
  assert.equal(isValidFormId(null), false);
});

t('loadManifest fetches per-id manifest and caches it', async () => {
  let calls = 0;
  const store = new Map();
  globalThis.caches = { default: { match: async (u) => store.get(u) || null, put: async (u, r) => { store.set(u, r); } } };
  globalThis.fetch = async (url) => {
    calls += 1;
    return new Response(JSON.stringify(manifestFor('demo', { sendEmail: false, action: 'demo' })), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const m1 = await loadManifest({}, 'demo');
  const m2 = await loadManifest({}, 'demo');
  assert.equal(m1.id, 'demo');
  assert.equal(m2.id, 'demo');
  assert.equal(calls, 1);
});

t('missing form id returns E_FORM_UNKNOWN', async () => {
  installGlobals({ manifestById: { demo: manifestFor('demo', { sendEmail: false, action: 'demo' }) } });
  const { env, sent } = makeEnv();
  const res = await worker.fetch(jsonRequest({ data: { name: 'A' } }), env);
  const body = await res.json();
  assert.equal(res.status, 400);
  assert.equal(body.code, 'E_FORM_UNKNOWN');
  assert.equal(sent.length, 0);
});

t('unknown form id returns E_FORM_UNKNOWN', async () => {
  installGlobals({ manifestById: {} });
  const { env } = makeEnv();
  const res = await worker.fetch(jsonRequest({ form: 'nope', data: { name: 'A' } }), env);
  const body = await res.json();
  assert.equal(res.status, 400);
  assert.equal(body.code, 'E_FORM_UNKNOWN');
});

t('legacy ?form=demo route is not handled (no special case)', async () => {
  installGlobals({ manifestById: { demo: manifestFor('demo', { sendEmail: false, action: 'demo' }) }, turnstile: { success: true, action: 'demo', hostname: 'www.rent.if.ua' } });
  const { env, sent } = makeEnv();
  // no form field, only query param -> must fail as unknown form, not succeed
  const res = await worker.fetch(jsonRequest({ data: { name: 'A' } }, 'https://worker.example/?form=demo'), env);
  const body = await res.json();
  assert.equal(res.status, 400);
  assert.equal(body.code, 'E_FORM_UNKNOWN');
  assert.equal(sent.length, 0);
});

t('demo manifest with sendEmail:false returns success without sending email', async () => {
  installGlobals({ manifestById: { demo: manifestFor('demo', { sendEmail: false, action: 'demo' }) }, turnstile: { success: true, action: 'demo', hostname: 'www.rent.if.ua' } });
  const { env, sent } = makeEnv();
  const res = await worker.fetch(multipartRequest({ form: 'demo', data: { name: 'Test' } }), env);
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.success, true);
  assert.equal(sent.length, 0);
});

t('add-rent sends email and includes submitted field in body', async () => {
  installGlobals({ manifestById: { 'add-rent': manifestFor('add-rent', { sendEmail: true, action: 'add_property' }) }, turnstile: { success: true, action: 'add_property', hostname: 'www.rent.if.ua' } });
  const { env, sent } = makeEnv();
  const res = await worker.fetch(multipartRequest({ form: 'add-rent', data: { name: 'Олег', email: 'o@example.com', message: 'Привіт' } }), env);
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.success, true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'info@realestate.net.ua');
  assert.match(sent[0].text, /Форма: add-rent/);
  assert.match(sent[0].text, /Імя: Олег/);
  assert.match(sent[0].text, /Повідомлення: Привіт/);
});

t('captcha action mismatch returns E_CAPTCHA_ACTION', async () => {
  installGlobals({ manifestById: { 'add-rent': manifestFor('add-rent', { sendEmail: true, action: 'add_property' }) }, turnstile: { success: true, action: 'demo', hostname: 'www.rent.if.ua' } });
  const { env, sent } = makeEnv();
  const res = await worker.fetch(multipartRequest({ form: 'add-rent', data: { name: 'Олег' } }), env);
  const body = await res.json();
  assert.equal(res.status, 400);
  assert.equal(body.code, 'E_CAPTCHA_ACTION');
  assert.equal(sent.length, 0);
});

t('manifest missing/invalid for id returns E_FORM_UNKNOWN', async () => {
  // manifest exists but wrong id inside
  installGlobals({ manifestById: { broken: { id: 'other', fields: [{name:'x'}], submit: {sendEmail: true}, captcha: {action:'add_property'} } } });
  const { env } = makeEnv();
  const res = await worker.fetch(jsonRequest({ form: 'broken', data: { name: 'A' } }), env);
  const body = await res.json();
  assert.equal(res.status, 400);
  assert.equal(body.code, 'E_FORM_UNKNOWN');
});
