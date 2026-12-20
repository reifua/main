// Manifest-driven notify handler for rent.if.ua.
// Form fields, labels, required rules, captcha action and sendEmail come from
// /assets/data/forms/notify.json. Context fields without labels (URL, UID,
// owner email/title) stay as an explicit block in the email body.

import {
  jsonResponse,
  corsHeaders,
  verifyTurnstile,
  loadManifest,
  siteHostname,
  checkSpamTraps,
} from './turnstile.js';
import { buildSubmissionBody, validateManifest } from './form-validation.js';

const FORM_ID = 'notify';
const DEFAULT_CAPTCHA_ACTION = 'notify_property';

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders() });
    }
    if (request.method !== 'POST') {
      return jsonResponse({ success: false, error: 'Method not allowed', code: 'E_METHOD' }, 405);
    }

    let data;
    try {
      data = await request.json();
    } catch (err) {
      return jsonResponse({ success: false, error: 'Invalid data', code: 'E_INVALID_PAYLOAD' }, 400);
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return jsonResponse({ success: false, error: 'Invalid data', code: 'E_INVALID_PAYLOAD' }, 400);
    }

    const spam = checkSpamTraps(data);
    if (!spam.ok) {
      return jsonResponse({ success: false, error: spam.error, code: 'E_SPAM' }, spam.status);
    }

    const manifest = await loadManifest(env, FORM_ID);
    if (!manifest || manifest.id !== FORM_ID || !Array.isArray(manifest.fields) || manifest.fields.length === 0) {
      return jsonResponse({ success: false, error: 'Form configuration not found', code: 'E_FORM_UNKNOWN' }, 400);
    }

    const captchaCfg = manifest.captcha || {};
    const captchaAction = captchaCfg.action || DEFAULT_CAPTCHA_ACTION;
    const turnstile = await verifyTurnstile(data['cf-turnstile-response'], captchaAction, env);
    if (!turnstile.ok) {
      return jsonResponse({ success: false, error: turnstile.error, code: turnstile.code }, turnstile.status);
    }

    const { errors } = validateManifest(manifest, data);
    if (errors && Object.keys(errors).length) {
      return jsonResponse({ success: false, errors: errors }, 400);
    }

    const sendEmail = !(manifest.submit && manifest.submit.sendEmail === false);
    if (!sendEmail) {
      return jsonResponse({ success: true });
    }

    const site = siteHostname(request);
    const { lines } = buildSubmissionBody(manifest, data);

    const text = [
      'Повідомлення про неточність',
      '========================',
      '',
      'Сайт: ' + site,
      'URL оголошення: ' + (data.property_url || ''),
      'UID: ' + (data.uid || ''),
      'Email власника: ' + (data.property_email || ''),
      '',
      ...lines,
      '',
      '---',
      'Надіслано через форму на сайті',
    ].join('\n');

    const subject = '[' + site + '] Неточність: ' + (data.property_title || data.uid || 'оголошення');
    const to = env.NOTIFY_EMAIL || 'info@realestate.net.ua';
    const from = env.MAIL_FROM || 'noreply@sent.rent.if.ua';
    const replyTo = data.contact_email || env.MAIL_REPLY_TO || from;

    if (!env.EMAIL) {
      return jsonResponse({ success: false, error: 'Mail sending unavailable', code: 'E_MAIL_UNAVAILABLE' }, 500);
    }

    try {
      await env.EMAIL.send({
        to: to,
        from: from,
        replyTo: replyTo,
        subject: subject,
        text: text,
      });
    } catch (err) {
      console.error('Email sending failed:', err && err.code, err && err.message);
      return jsonResponse(
        { success: false, error: 'Failed to send email', code: (err && err.code) || 'E_SEND_FAILED' },
        500
      );
    }

    return jsonResponse({ success: true });
  },
};
