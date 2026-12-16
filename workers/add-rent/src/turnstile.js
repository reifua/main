// Cloudflare Turnstile + shared response helpers for rent.if.ua forms.
// Adapted from realtyua/main/workers/turnstile.js (reference, unchanged there).
// The public sitekey lives in the site config; the secret is a Worker secret
// and never appears in the repository.

function jsonResponse(payload, status) {
  return new Response(JSON.stringify(payload), {
    status: status || 200,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
    },
  });
}

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
}

const ALLOWED_HOSTNAMES = ['www.rent.if.ua', 'rent.if.ua'];
const MANIFEST_BASE_URL = 'https://www.rent.if.ua/assets/data/forms/';
const MANIFEST_TTL_MS = 15 * 60 * 1000;
const FORM_ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;

export function isValidFormId(id) {
  return typeof id === 'string' && FORM_ID_RE.test(id);
}

export async function loadManifest(env, id) {
  if (!isValidFormId(id)) return null;
  const url = MANIFEST_BASE_URL + id + '.json';
  const cache = caches.default;
  const cached = await cache.match(url);
  if (cached) return cached.json();
  const res = await fetch(url, { cf: { cacheTtl: MANIFEST_TTL_MS, cacheEverything: true } });
  if (!res.ok) return null;
  const copy = res.clone();
  const manifest = await res.json();
  await cache.put(url, copy);
  return manifest;
}

export async function verifyTurnstile(token, action, env) {
  const secret = env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    return { ok: false, status: 500, code: 'E_CAPTCHA_UNAVAILABLE', error: 'Captcha verification unavailable' };
  }
  if (typeof token !== 'string' || token.trim() === '') {
    return { ok: false, status: 400, code: 'E_CAPTCHA_REQUIRED', error: 'Captcha required' };
  }

  let outcome;
  try {
    const verify = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: `secret=${encodeURIComponent(secret)}&response=${encodeURIComponent(token)}`,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    outcome = await verify.json();
  } catch (err) {
    return { ok: false, status: 502, code: 'E_CAPTCHA_UNAVAILABLE', error: 'Captcha service unavailable' };
  }

  const cfErrors = Array.isArray(outcome['error-codes']) ? outcome['error-codes'] : [];
  if (!outcome.success) {
    // Log the shape of a rejected token, never the token itself.
    const t = String(token);
    console.log('turnstile rejected', JSON.stringify({
      action,
      tokenLen: t.length,
      tokenHead: t.slice(0, 4),
      hasDots: t.split('.').length === 3,
      siteverifyHost: outcome.hostname || null,
      errors: cfErrors.length ? cfErrors : null,
    }));

    let code = 'E_CAPTCHA_INVALID';
    if (cfErrors.indexOf('timeout-or-duplicate') !== -1) {
      code = 'E_CAPTCHA_REUSED';
    } else if (cfErrors.indexOf('invalid-input-response') !== -1) {
      code = 'E_CAPTCHA_MALFORMED';
    }

    return {
      ok: false,
      status: 400,
      code,
      error: 'Captcha verification failed: ' + (cfErrors.length ? cfErrors.join(',') : 'unknown'),
    };
  }
  if (outcome.action !== action) {
    console.log('turnstile action mismatch', JSON.stringify({ expected: action, got: outcome.action }));
    return { ok: false, status: 400, code: 'E_CAPTCHA_ACTION', error: 'Captcha action mismatch' };
  }
  if (ALLOWED_HOSTNAMES.indexOf(outcome.hostname) === -1) {
    console.log('turnstile hostname mismatch', JSON.stringify({ got: outcome.hostname, allowed: ALLOWED_HOSTNAMES }));
    return { ok: false, status: 400, code: 'E_CAPTCHA_HOSTNAME', error: 'Captcha hostname mismatch' };
  }
  return { ok: true };
}

export function siteHostname(request) {
  const origin = (request.headers.get('Origin') || '').trim();
  if (origin) {
    try {
      const host = new URL(origin).hostname.toLowerCase();
      if (ALLOWED_HOSTNAMES.indexOf(host) !== -1) return host;
    } catch (err) {}
  }
  return 'unknown';
}

export function checkSpamTraps(payload) {
  if (payload.honeypot) return { ok: false, status: 400, error: 'Spam detected' };
  if (payload.timestamp) {
    const elapsed = Date.now() - parseInt(payload.timestamp, 10);
    if (isNaN(elapsed) || elapsed < 3000 || elapsed > 86400000) {
      return { ok: false, status: 400, error: 'Invalid submission time' };
    }
  }
  return { ok: true };
}

export { jsonResponse, corsHeaders, ALLOWED_HOSTNAMES };
