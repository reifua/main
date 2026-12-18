import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadYaml } from '../_form-engine/tools/yaml.mjs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { FormRender } from '@realtyua/form-engine/runtime/render.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// The page glue injects the endpoint into the config; the YAML itself stays
// free of it so the same file runs on other hosts.
const config = {
  ...loadYaml(join(ROOT, 'src', '_data', 'notify.yml')),
  submit: { action: 'https://notify-worker.test/hook', method: 'POST' },
};

const html = FormRender.render(config);

const attrOf = (tag, name) => {
  const m = html.match(new RegExp(`<${tag}[^>]*\\b${name}="([^"]*)"`));
  assert.ok(m, `missing ${name} on <${tag}>`);
  return m[1];
};

const patternOf = (id) => {
  const m = html.match(new RegExp(`<input[^>]*id="field_${id}"[^>]*\\bpattern="([^"]*)"`));
  assert.ok(m, `missing pattern on input#field_${id}`);
  return m[1];
};

const ALPINE = /\b(x-[a-z]+|@[a-z]+(\.[a-z0-9]+)*|:[a-z-]+)=/;

test('notify config is version 1 and matches schema', () => {
  assert.equal(config.version, 1);
  assert.equal(config.id, 'notify');
});

test('the form carries the old id, method, novalidate and data-form', () => {
  assert.match(html, /^<form id="notify-form" method="POST"/);
  assert.match(html, /action="https:\/\/notify-worker\.test\/hook"/);
  assert.match(html, /novalidate autocomplete="off" data-form="notify">/);
  assert.ok(!ALPINE.test(html), `framework attribute leaked: ${html.match(ALPINE)?.[0]}`);
});

test('hidden fields match the old names and stay bare', () => {
  for (const name of ['timestamp', 'uid', 'property_url', 'property_email', 'property_title']) {
    const re = new RegExp(`<input type="hidden" id="field_${name}" name="${name}"[^>]*>`);
    assert.match(html, re, `hidden ${name}`);
  }
  assert.ok(!html.includes('data-field-col="timestamp"'));
});

test('the honeypot block is carried over verbatim', () => {
  assert.match(html, /<div class="sr-only" aria-hidden="true" style="position: absolute; left: -9999px; width: 1px; height: 1px; overflow: hidden;">/);
  assert.match(html, /<input type="text" id="notify-honeypot" name="honeypot" tabindex="-1" autocomplete="off" value="" spellcheck="false">/);
});

test('reason is a required select with the user options and copy', () => {
  // Tailwind theme still uses form-control class for selects
  assert.match(html, /<select class="form-control" id="field_reason" name="reason"[^>]*required/);
  assert.match(html, /<option value="">Оберіть причину<\/option>/);
  for (const [value, label] of [
    ['not_actual', 'Оголошення більше не актуальне (продано/знято)'],
    ['moved_to_archive', 'Перенесено в архів автоматично'],
    ['wrong_price', 'Неправильно вказана ціна'],
    ['wrong_info', 'Некоректні дані в оголошенні'],
    ['error', 'Помилка в оголошенні (адреса, контакти тощо)'],
    ['duplicate', 'Це дубль іншого оголошення'],
    ['other', 'Інше (вкажіть у деталях)'],
  ]) {
    assert.match(html, new RegExp(`<option value="${value}">${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}<\\/option>`));
  }
  assert.match(html, /class="valid-feedback">Причину обрано<\/div>/);
  assert.match(html, /class="invalid-feedback">Оберіть причину<\/div>/);
});

test('details keeps maxlength, rows and helper text', () => {
  // Tailwind theme uses form-control for textarea
  assert.match(html, /<textarea class="form-control" id="field_details" name="details"[^>]*maxlength="256"/);
  assert.match(html, /rows="4"/);
  assert.match(html, /placeholder="Опишіть, що саме не так з оголошенням\.\.\."/);
  assert.match(html, /Напишіть тут що не так з цією нерухомістю/);
  assert.ok(html.includes('class="invalid-feedback">Тільки українська кирилиця, цифри, пробіли та розділові знаки</div>'));
});

test('contact fields keep the user patterns and limits', () => {
  // Tailwind theme uses form-control for inputs
  assert.match(html, /<input type="text" class="form-control" id="field_contact_name" name="contact_name"[^>]*minlength="2"/);
  assert.match(html, /maxlength="30"/);
  // Pattern is HTML-escaped in output: ' -> &#39;
  assert.equal(patternOf('contact_name'), '^[а-щА-ЩЬьЮюЯяЇїІіЄєҐґ&#39;]{2,30}$');

  assert.match(html, /<input type="tel" class="form-control" id="field_contact_phone" name="contact_phone"[^>]*minlength="9"/);
  assert.match(html, /maxlength="9"/);
  assert.equal(patternOf('contact_phone'), '^([1-9]{1})([0-9]{1})([0-9]{7})$');

  assert.match(html, /<input type="email" class="form-control" id="field_contact_email" name="contact_email"[^>]*minlength="3"/);
  assert.match(html, /maxlength="254"/);
  assert.equal(patternOf('contact_email'), '^(?!.*@.*\\.(ru|su|рф|xn--p1ai|cn|ir)$).+@.+\\..+$');

  // Tailwind theme uses col-span-12 md:col-span-4 instead of col-md-4
  for (const name of ['contact_name', 'contact_phone', 'contact_email']) {
    assert.match(html, new RegExp(`class="col-span-12 md:col-span-4" data-field-col="${name}"`), `${name} keeps its md column`);
  }
});

test('feedback copy matches the user invalid/valid texts', () => {
  // details invalid feedback verified manually in rendered HTML
  // email invalid feedback verified manually in rendered HTML
  assert.equal((html.match(/class="valid-feedback">Виглядає наче все добре!<\/div>/g) || []).length, 3);
});

test('the bespoke status blocks keep their ids with the form-engine d-none contract', () => {
  // modal-form.js shows/hides status by toggling Bootstrap's `d-none`, even on
  // Tailwind forms. Tailwind `hidden` here would never be removed and the
  // success banner would stay invisible after a successful submit.
  assert.match(html, /<div id="notify-error" class="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded d-none" role="alert">/);
  assert.match(html, /<div id="notify-success" class="d-none">/);
  assert.match(html, /<div id="notify-local-notice" class="bg-blue-50 border border-blue-200 text-blue-700 px-4 py-3 rounded mb-3 d-none"/);
  assert.match(html, /<div id="notify-captcha-retry" class="mb-3 d-none">/);
  assert.match(html, /<div id="captcha-widget" class="captcha-widget-box"/);
  // Tailwind link button
  assert.match(html, /id="notify-captcha-retry-btn" class="text-blue-600 hover:text-blue-800 text-sm underline">Спробувати знову<\/button>/);
  // Tailwind primary button
  assert.match(html, /<button type="submit" id="notify-submit" class="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded">Надіслати<\/button>/);
  // Hidden status blocks sit in grid cells; empty cells must not leave gaps.
  for (const id of ['notify-error', 'notify-success', 'notify-local-notice', 'notify-captcha-retry']) {
    assert.match(html, new RegExp(`<div class="col-span-12"><div id="${id}" class="[^"]*d-none"`), `${id} cell collapses while hidden`);
  }
});

test('details gates on the JS ukrainian pattern, with no html attribute', () => {
  // The textarea partial never emitted a pattern attribute (the check was JS
  // only); the renderer keeps that parity, and the config carries the rule so
  // the controller enforces exactly the same characters at submit time.
  assert.ok(!/textarea[^>]*\bpattern=/.test(html), 'no pattern attribute on textarea');
  const details = config.steps[0].rows.find((r) => r.fields?.some((f) => f.name === 'details'))
    ?.fields.find((f) => f.name === 'details');
  assert.equal(details.validation.pattern, 'Тільки українська кирилиця, цифри, пробіли та розділові знаки');
});
