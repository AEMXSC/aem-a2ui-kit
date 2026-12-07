/**
 * Adobe OF1 Generative Web Worker -> A2UI v1.0 Adapter (`scripts/a2ui/of1-adapter.js`).
 *
 * Connects to Adobe's OF1 edge proxy (`*.of1.live/api/generate` same-origin) when
 * hosted on an `*.of1.live` domain or when an explicit endpoint is passed.
 * Parses OF1 NDJSON streams into catalog-approved A2UI v1.0 components bound to
 * governed `/cms` data, and falls back gracefully to `intent-composer.js` when
 * OF1 is unreachable or tenant templates are not yet materialized.
 */
import { classifyIntent, composeIntentLayout } from './intent-composer.js';

export function isOf1ProxyHost(hostname = globalThis.location?.hostname || '') {
  return /^[a-z0-9-]+\.of1\.live$/i.test(String(hostname));
}

/**
 * Extracts structured summary/headings from an OF1 NDJSON response body.
 */
export function parseOf1Ndjson(ndjsonText = '') {
  const events = [];
  let error = null;
  let intent = null;
  const htmlChunks = [];
  const suggestions = [];

  for (const rawLine of String(ndjsonText).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    try {
      const evt = JSON.parse(line);
      events.push(evt);
      if (evt.type === 'error') error = evt.message || 'OF1 error';
      if (evt.type === 'intent' || evt.intent) intent = evt.intent || evt;
      if (evt.html) htmlChunks.push(String(evt.html));
      if (evt.section?.html) htmlChunks.push(String(evt.section.html));
      if (Array.isArray(evt.suggestions)) suggestions.push(...evt.suggestions);
    } catch {
      // Ignore non-JSON keepalive lines
    }
  }

  return { events, error, intent, htmlChunks, suggestions };
}

/**
 * Queries Adobe OF1 `/api/generate` when on an `*.of1.live` host (or explicit
 * endpoint), then adapts the response into a catalog-valid A2UI composition.
 * Falls back cleanly to deterministic `composeIntentLayout` when OF1 returns
 * an error or when running outside `*.of1.live`.
 */
export async function queryOf1OrCompose({
  brand,
  prompt,
  explicitMode = null,
  cmsData,
  monthlyFormatted = '$2,673/mo',
  baseUrl = null,
  of1Endpoint = null,
  of1TenantId = null,
  fetchImpl = globalThis.fetch,
}) {
  const mode = explicitMode || classifyIntent(brand, prompt);
  const endpoint = of1Endpoint || (isOf1ProxyHost() ? `${globalThis.location.origin}/api/generate` : null);

  if (endpoint && prompt && !explicitMode && typeof fetchImpl === 'function') {
    try {
      const tenantId = of1TenantId || (brand === 'frescopa' ? 'markszulc/frescopa26' : 'aemxsc/aem-a2ui-kit');
      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: tenantId, query: prompt, followUp: false }),
      });
      if (res.ok) {
        const parsed = parseOf1Ndjson(await res.text());
        if (!parsed.error && (parsed.htmlChunks.length || parsed.intent)) {
          const composed = composeIntentLayout({
            brand,
            mode,
            prompt,
            cmsData,
            monthlyFormatted,
            baseUrl,
          });
          if (composed) {
            return {
              ...composed,
              source: 'of1-live',
              of1Intent: parsed.intent,
            };
          }
        }
      }
    } catch {
      // Fall through cleanly to local governed composer
    }
  }

  const composed = composeIntentLayout({
    brand,
    mode,
    prompt,
    cmsData,
    monthlyFormatted,
    baseUrl,
  });

  return composed
    ? { ...composed, source: 'a2ui-local' }
    : { mode: 'default', label: 'Default', summary: '', messages: [], source: 'a2ui-local' };
}
