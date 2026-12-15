// rent.if.ua page forms Worker: add-property and demo.
// Deployed as add-rent-worker.<rent-if-ua-account>.workers.dev.
//
//   OPTIONS                  -> CORS preflight
//   POST /?form=demo         -> Turnstile action `demo`, {success:true}, no email
//   POST multipart/form-data -> add-property, email with attachments
//   anything else            -> 405 / E_METHOD
//
// Logic is adapted from realtyua/main/workers; all concrete values (account,
// domain, addresses, sitekey/secret) belong to rent.if.ua only.

import { jsonResponse, corsHeaders, verifyTurnstile } from './turnstile.js';
import addProperty from './add-property.js';

const DEMO_ACTION = 'demo';

async function readDemoToken(request) {
  const contentType = (request.headers.get('content-type') || '').toLowerCase();
  if (contentType.indexOf('multipart/form-data') === 0) {
    const form = await request.formData();
    return form.get('cf-turnstile-response');
  }
  const payload = await request.json();
  return payload && payload['cf-turnstile-response'];
}

async function handleDemo(request, env) {
  if (request.method !== 'POST') {
    return jsonResponse({ success: false, error: 'Method not allowed', code: 'E_METHOD' }, 405);
  }
  let token;
  try {
    token = await readDemoToken(request);
  } catch (err) {
    return jsonResponse({ success: false, error: 'Invalid data', code: 'E_INVALID_PAYLOAD' }, 400);
  }
  const turnstile = await verifyTurnstile(token, DEMO_ACTION, env);
  if (!turnstile.ok) {
    return jsonResponse({ success: false, error: turnstile.error, code: turnstile.code }, turnstile.status);
  }
  // A demo submission deliberately does not create an email.
  return jsonResponse({ success: true });
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders() });
    }

    const url = new URL(request.url);
    if (url.searchParams.get('form') === 'demo') {
      return handleDemo(request, env);
    }

    const contentType = (request.headers.get('content-type') || '').toLowerCase();
    if (contentType.indexOf('multipart/form-data') === 0) {
      return addProperty.fetch(request, env);
    }

    return jsonResponse({ success: false, error: 'Method not allowed', code: 'E_METHOD' }, 405);
  },
};
