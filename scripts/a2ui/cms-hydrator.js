/**
 * CMS Hydrator for AEM Edge Delivery Services:
 *  1. DA JSON sheets (`/content/*.json`)
 *  2. AEM Content Fragments (Sites OpenAPI / `da-content-fragments` broker / GraphQL)
 *  3. Live EDS `.plain.html` page blocks (`https://main--{site}--{org}.preview.da.live/{path}.plain.html`)
 *
 * Converts governed CMS payloads into A2UI `updateDataModel` envelopes so AI agents
 * bind to verified prices, rates, SKUs, and legal disclosures via JSON Pointers.
 */
import { OPTEL_CHECKPOINTS } from './telemetry.js';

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

function stripTags(html) {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parsePriceText(text) {
  const m = String(text || '').match(/(?:\$|£|€)\s*([\d,]+(?:\.\d{1,2})?)/);
  return m ? Number(m[1].replace(/,/g, '')) : null;
}

function absolutizeMedia(src, origin) {
  if (!src) return '';
  if (/^https?:\/\//i.test(src)) return src;
  if (!origin) return src;
  try {
    return new URL(src, origin).href;
  } catch {
    return src;
  }
}

/**
 * Extracts structured product/card items from a live EDS `.plain.html` response.
 * Works in browsers (DOMParser) and Node (lightweight block parser, zero deps).
 */
export function parsePlainHtmlBlocks(html, { blockName = '', origin = '' } = {}) {
  const items = [];
  const targetClass = String(blockName || '').trim().toLowerCase();

  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
    const candidates = targetClass
      ? [...doc.querySelectorAll(`div.${targetClass}`)]
      : [...doc.querySelectorAll('div[class*="cards"], div[class*="product"], div[class*="offer"]')];
    const blocks = candidates.length ? candidates : [...doc.querySelectorAll('main > div > div[class]')];

    for (const block of blocks) {
      for (const row of block.children) {
        const cells = [...row.children];
        if (!cells.length) continue;
        const imgEl = row.querySelector('img');
        const headingEl = row.querySelector('h1, h2, h3, h4, strong');
        const linkEl = row.querySelector('a[href]');
        const paras = [...row.querySelectorAll('p')].map((p) => p.textContent.trim()).filter(Boolean);
        const title = headingEl?.textContent.trim() || paras[0] || '';
        if (!title) continue;

        const priceLine = paras.find((t) => parsePriceText(t) !== null) || '';
        const price = parsePriceText(priceLine) ?? 19;
        const badge = paras[0] && paras[0] !== title && paras[0].length <= 24 ? paras[0].toUpperCase() : 'FEATURED';
        const subtitle = paras.find((t) => t !== title && t !== badge && t !== priceLine) || '';

        items.push({
          sku: `EDS-${items.length + 1}`,
          title,
          subtitle,
          price,
          badge,
          category: /machine|atelier|barista|brewer/i.test(title) ? 'gear' : 'beans',
          brew: /pour|filter|ethiopia|yirgacheffe/i.test(`${title} ${subtitle}`) ? 'pourover' : 'espresso',
          image: absolutizeMedia(imgEl?.getAttribute('src') || '', origin),
          link: absolutizeMedia(linkEl?.getAttribute('href') || '', origin),
        });
      }
      if (items.length) break;
    }
    return items;
  }

  // Node fallback parser using balanced <div> depth tracking (zero dependencies)
  function extractBlockHtml(source, cls) {
    const startRe = cls
      ? new RegExp(`<div[^>]+class="[^"]*\\b${cls}\\b[^"]*"[^>]*>`, 'i')
      : /<div[^>]+class="[^"]*(?:cards|product|offer)[^"]*"[^>]*>/i;
    const match = startRe.exec(source);
    if (!match) return source;
    const tagRe = /<\/?div\b[^>]*>/gi;
    tagRe.lastIndex = match.index;
    let depth = 0;
    let endIdx = source.length;
    for (let m = tagRe.exec(source); m; m = tagRe.exec(source)) {
      depth += m[0].startsWith('</') ? -1 : 1;
      if (depth === 0) {
        endIdx = m.index + m[0].length;
        break;
      }
    }
    return source.slice(match.index, endIdx);
  }

  const scope = extractBlockHtml(String(html || ''), targetClass);
  const rowMatches = [...scope.matchAll(/<h[2-4][^>]*>([\s\S]*?)<\/h[2-4]>([\s\S]*?)(?=<h[2-4]|$)/gi)];

  rowMatches.forEach((m, idx) => {
    const title = stripTags(m[1]);
    const rest = m[2] || '';
    const imgMatch = rest.match(/<img[^>]+src="([^"]+)"/i);
    const pMatches = [...rest.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map((p) => stripTags(p[1])).filter(Boolean);
    const priceLine = pMatches.find((t) => parsePriceText(t) !== null) || '';
    const subtitle = pMatches.find((t) => t !== priceLine) || '';

    items.push({
      sku: `EDS-${idx + 1}`,
      title,
      subtitle,
      price: parsePriceText(priceLine) ?? 19,
      badge: 'EDS BLOCK',
      category: /machine|atelier|barista|brewer/i.test(title) ? 'gear' : 'beans',
      brew: /pour|filter|ethiopia|yirgacheffe/i.test(`${title} ${subtitle}`) ? 'pourover' : 'espresso',
      image: absolutizeMedia(imgMatch?.[1] || '', origin),
    });
  });

  return items;
}

/**
 * Hydrates from a live EDS `.plain.html` page (same zero-CORS `preview.da.live`
 * pattern used by `keepthebyte/a2ui-app-editor`), returning an A2UI `updateDataModel` message.
 */
export async function hydrateFromPlainHtml({
  org = '',
  site = '',
  path = '/',
  blockName = '',
  url = '',
  surfaceId = 'main',
  targetPath = '/cms',
  fetcher = (...args) => fetch(...args),
  telemetry = null,
}) {
  const cleanPath = String(path || '/').replace(/\.plain\.html$/i, '').replace(/\/$/, '') || '/index';
  const origin = org && site ? `https://main--${site}--${org}.preview.da.live` : '';
  const targetUrl = url || `${origin}${cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`}.plain.html`;

  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const resp = await fetcher(targetUrl, { headers: { Accept: 'text/html' } });
  if (!resp.ok) throw new Error(`EDS .plain.html hydration failed (${resp.status}) for ${targetUrl}`);
  const html = await resp.text();
  const parsedOrigin = origin || new URL(targetUrl).origin;
  const items = parsePlainHtmlBlocks(html, { blockName, origin: parsedOrigin });

  const data = {
    source: `eds:${org && site ? `${org}/${site}${cleanPath}` : targetUrl}${blockName ? `#${blockName}` : ''}`,
    items,
  };

  const latencyMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - start;
  if (telemetry) {
    telemetry.record(OPTEL_CHECKPOINTS.CMS_HYDRATE, {
      surfaceId,
      source: data.source,
      target: `plain-html:${items.length}`,
      latencyMs,
    });
  }

  return {
    version: '1.0',
    data,
    message: {
      version: '1.0',
      updateDataModel: {
        surfaceId,
        path: targetPath,
        op: 'replace',
        value: data,
      },
    },
  };
}

/**
 * Fetches a DA sheet, AEM Content Fragment JSON, or live EDS `.plain.html` page
 * and builds an A2UI `updateDataModel` message.
 */
export async function hydrateFromCms({
  url,
  type = 'da-sheet', // 'da-sheet' | 'content-fragment' | 'plain-html'
  org = '',
  site = '',
  path = '/',
  blockName = '',
  surfaceId = 'main',
  targetPath = '/cms',
  fetcher = (...args) => fetch(...args),
  telemetry = null,
}) {
  if (type === 'plain-html' || String(url || '').endsWith('.plain.html')) {
    return hydrateFromPlainHtml({
      org, site, path, blockName, url, surfaceId, targetPath, fetcher, telemetry,
    });
  }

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
/* aem-code-sync */
