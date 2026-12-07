/**
 * CMS Hydrator for AEM Edge Delivery Services (DA sheets) and AEM Content Fragments.
 * Converts governed CMS payloads into A2UI `updateDataModel` envelopes so AI agents
 * bind to verified prices, rates, SKUs, and legal disclosures via JSON Pointers.
 */
import { OPTEL_CHECKPOINTS } from './telemetry.js';

/**
 * Normalizes a DA/EDS sheet ({ data: [...] }) into clean records.
 */
export function normalizeDaSheet(sheetJson) {
  const rows = Array.isArray(sheetJson?.data)
    ? sheetJson.data
    : (Array.isArray(sheetJson) ? sheetJson : []);

  return rows.map((row) => {
    const out = { ...row };
    if (typeof out.price === 'string' && out.price !== '' && !Number.isNaN(Number(out.price))) {
      out.price = Number(out.price);
    }
    if (typeof out.notes === 'string') {
      out.notes = out.notes.split(',').map((s) => s.trim()).filter(Boolean);
    }
    return out;
  });
}

/**
 * Normalizes AEM Content Fragments (Sites OpenAPI / da-content-fragments broker / GraphQL)
 * into flat, pointer-addressable records plus disclosures.
 */
export function normalizeContentFragments(cfJson) {
  const rawItems = Array.isArray(cfJson?.items)
    ? cfJson.items
    : (Array.isArray(cfJson?.data?.items) ? cfJson.data.items : []);

  const items = rawItems.map((item) => {
    const fields = item.fields || item.elements || item;
    return {
      id: item.id || fields.code || '',
      variation: item.variation || 'master',
      ...fields,
    };
  });

  return {
    source: cfJson?.source || 'cf:aem-publish',
    publishedAt: cfJson?.publishedAt || null,
    approvalId: cfJson?.approvalId || null,
    items,
    disclosures: cfJson?.disclosures || {},
  };
}

/**
 * Fetches a DA sheet or AEM Content Fragment JSON (supporting optional `daFetch`
 * inside Experience Workspace) and builds an A2UI `updateDataModel` message.
 */
export async function hydrateFromCms({
  url,
  type = 'da-sheet', // 'da-sheet' | 'content-fragment'
  surfaceId = 'main',
  targetPath = '/cms',
  fetcher = (...args) => fetch(...args),
  telemetry = null,
}) {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const resp = await fetcher(url, { headers: { Accept: 'application/json' } });
  if (!resp.ok) {
    throw new Error(`CMS hydration failed (${resp.status}) for ${url}`);
  }
  const raw = await resp.json();

  const normalized = type === 'content-fragment'
    ? normalizeContentFragments(raw)
    : {
      source: raw?.source || url,
      items: normalizeDaSheet(raw),
    };

  const latencyMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - start;
  if (telemetry) {
    telemetry.record(OPTEL_CHECKPOINTS.CMS_HYDRATE, {
      surfaceId,
      source: normalized.source || url,
      target: `${type}:${normalized.items.length}`,
      latencyMs,
    });
  }

  return {
    version: '1.0',
    data: normalized,
    message: {
      version: '1.0',
      updateDataModel: {
        surfaceId,
        path: targetPath,
        op: 'replace',
        value: normalized,
      },
    },
  };
}
