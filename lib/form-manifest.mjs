// Worker-facing form manifest for the Eleventy site.
//
// The Cloudflare Worker validates add-property submissions against a manifest
// (see workers/add-rent/src/form-validation.js). Jekyll generates the same shape
// from _data/add-property.yml; this is the 11ty counterpart. The contract is:
//
//   fields          every config field except `type: widgets`
//   location        the location widget's `fields`
//   locationWidget  the location widget's name
//   captcha         the captcha widget (keeps its `action` and token name)
//   settings        config.settings
//
// No site-specific endpoint or secret belongs here: this is the public shape
// served at /assets/data/form-config.json and read by the Worker.

function walk(node, fields, widgets) {
  if (!node || typeof node !== 'object') return;

  if (Array.isArray(node.steps)) {
    for (const step of node.steps) walk(step, fields, widgets);
    return;
  }
  if (Array.isArray(node.rows)) {
    for (const row of node.rows) walk(row, fields, widgets);
    return;
  }
  if (Array.isArray(node.cols)) {
    for (const col of node.cols) walk(col, fields, widgets);
    return;
  }
  if (Array.isArray(node.fields)) {
    for (const field of node.fields) {
      if (!field || typeof field !== 'object') continue;
      if (field.type === 'widgets') {
        widgets.push(field);
        continue;
      }
      fields.push(field);
    }
  }
}

export function buildFormManifest(config) {
  const fields = [];
  const widgets = [];
  walk(config, fields, widgets);

  const location = widgets.find((w) => w.widget === 'location');
  const captcha = widgets.find((w) => w.widget === 'captcha');

  return {
    fields,
    location: Array.isArray(location && location.fields) ? location.fields : [],
    locationWidget: location ? location.name : null,
    captcha: captcha || null,
    settings: (config && config.settings) || {},
  };
}
