// rent.if.ua notify Worker: property-page modal form.
// Deployed as notify-worker.<rent-if-ua-account>.workers.dev.
//
//   OPTIONS               -> CORS preflight
//   POST application/json -> notify, email without attachments
//   anything else         -> 405 / E_METHOD
//
// Logic is adapted from realtyua/main/workers; all concrete values (account,
// domain, addresses, sitekey/secret) belong to rent.if.ua only.

import { jsonResponse, corsHeaders } from './turnstile.js';
import notify from './notify.js';

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders() });
    }

    const contentType = (request.headers.get('content-type') || '').toLowerCase();
    if (request.method === 'POST' && contentType.indexOf('application/json') === 0) {
      return notify.fetch(request, env);
    }

    return jsonResponse({ success: false, error: 'Method not allowed', code: 'E_METHOD' }, 405);
  },
};
