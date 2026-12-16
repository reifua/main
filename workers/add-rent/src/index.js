// rent.if.ua page forms Worker (generic contract).
// Deployed as add-rent-worker.<rent-if-ua-account>.workers.dev.
//
//   OPTIONS                  -> CORS preflight
//   POST multipart/form-data -> form id from payload.form, manifest-driven
//   POST application/json    -> same
//   anything else            -> 405 / E_METHOD
//
// Form identity is the payload `form` field (config.id). No ?form=demo route.

import { jsonResponse, corsHeaders } from './turnstile.js';
import addProperty from './add-property.js';

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders() });
    }

    const contentType = (request.headers.get('content-type') || '').toLowerCase();
    if (
      request.method === 'POST' &&
      (contentType.indexOf('multipart/form-data') === 0 || contentType.indexOf('application/json') === 0)
    ) {
      return addProperty.fetch(request, env);
    }

    return jsonResponse({ success: false, error: 'Method not allowed', code: 'E_METHOD' }, 405);
  },
};
