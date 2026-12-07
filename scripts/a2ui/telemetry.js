/**
 * AEM Operational Telemetry (Optel / sampleRUM) integration for A2UI surfaces.
 *
 * Emits standard, PII-free AEM Optel checkpoints via sampleRUM (when present on an
 * EDS page) and dispatches CustomEvent('rum') + CustomEvent('a2ui:telemetry') so
 * Adobe Analytics / CJA / AEP Web SDK (alloy) adapters can subscribe cleanly later.
 */

export const OPTEL_CHECKPOINTS = {
  SURFACE_RENDER: 'a2ui:surface',
  STREAM_COMPLETE: 'a2ui:stream',
  USER_ACTION: 'a2ui:action',
  FALLBACK: 'a2ui:fallback',
  CONVERSION: 'a2ui:conversion',
  CMS_HYDRATE: 'a2ui:hydrate',
};

function sanitizeToken(value, max = 64) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9:._/-]/g, '-')
    .slice(0, max);
}

/**
 * Maps an A2UI Optel event into an XDM-ready payload preview for Adobe Analytics / CJA.
 */
export function toAepXdmPreview(event) {
  return {
    eventType: event.checkpoint === OPTEL_CHECKPOINTS.CONVERSION
      ? 'web.webinteraction.linkClicks'
      : 'a2ui.surface.interaction',
    _experience: {
      a2ui: {
        checkpoint: event.checkpoint,
        surfaceId: event.surfaceId,
        catalogId: event.catalogId,
        brand: event.brand,
        source: event.source,
        target: event.target,
        latencyMs: event.latencyMs ?? null,
      },
    },
  };
}

export function createOptelTelemetry({
  sampleRUM = null,
  brand = 'default',
  catalogId = 'urn:aem:catalog:eds-blocks:v1',
  maxEvents = 200,
} = {}) {
  const events = [];
  const listeners = new Set();

  function detectSampleRum() {
    if (typeof sampleRUM === 'function') return sampleRUM;
    if (typeof window !== 'undefined' && typeof window.hlx?.rum?.sampleRUM === 'function') {
      return window.hlx.rum.sampleRUM;
    }
    return null;
  }

  function record(checkpoint, {
    surfaceId = 'main',
    source = '',
    target = '',
    latencyMs = null,
    meta = {},
  } = {}) {
    const entry = {
      id: `${Date.now().toString(36)}-${events.length + 1}`,
      timestamp: new Date().toISOString(),
      checkpoint: sanitizeToken(checkpoint),
      surfaceId: sanitizeToken(surfaceId),
      brand: sanitizeToken(brand),
      catalogId,
      source: sanitizeToken(source, 96),
      target: sanitizeToken(target, 96),
      latencyMs: Number.isFinite(latencyMs) ? Math.round(latencyMs) : null,
      meta,
      mode: 'live',
    };

    events.push(entry);
    if (events.length > maxEvents) events.shift();

    // 1. Emit to real AEM Operational Telemetry (sampleRUM) if running on EDS
    const rumFn = detectSampleRum();
    if (rumFn) {
      try {
        rumFn(entry.checkpoint, {
          source: entry.source || `a2ui:${entry.surfaceId}`,
          target: entry.target || entry.brand,
        });
      } catch {
        // Never allow telemetry errors to break UI rendering
      }
    }

    // 2. Dispatch standard browser CustomEvents (Optel v2 'rum' + 'a2ui:telemetry')
    if (typeof document !== 'undefined' && typeof CustomEvent !== 'undefined') {
      document.dispatchEvent(new CustomEvent('rum', {
        detail: {
          checkpoint: entry.checkpoint,
          data: { source: entry.source, target: entry.target },
        },
      }));
      document.dispatchEvent(new CustomEvent('a2ui:telemetry', { detail: entry }));
    }

    for (const fn of listeners) fn(entry);
    return entry;
  }

  function summarize(list = events) {
    const surfaces = list.filter((e) => e.checkpoint === OPTEL_CHECKPOINTS.SURFACE_RENDER);
    const actions = list.filter((e) => e.checkpoint === OPTEL_CHECKPOINTS.USER_ACTION);
    const fallbacks = list.filter((e) => e.checkpoint === OPTEL_CHECKPOINTS.FALLBACK);
    const conversions = list.filter((e) => e.checkpoint === OPTEL_CHECKPOINTS.CONVERSION);
    const latencies = list.map((e) => e.latencyMs).filter((n) => Number.isFinite(n));
    const avgLatencyMs = latencies.length
      ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
      : 0;

    return {
      totalEvents: list.length,
      surfacesRendered: surfaces.length,
      userActions: actions.length,
      fallbacks: fallbacks.length,
      conversions: conversions.length,
      engagementRate: surfaces.length ? Math.round((actions.length / surfaces.length) * 100) : 0,
      conversionRate: surfaces.length ? Math.round((conversions.length / surfaces.length) * 100) : 0,
      fallbackRate: surfaces.length ? Math.round((fallbacks.length / surfaces.length) * 100) : 0,
      avgLatencyMs,
    };
  }

  return {
    record,
    events: () => [...events],
    summarize,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    clear() {
      events.length = 0;
    },
  };
}

/**
 * Deterministic synthetic Optel cohort benchmarks (clearly labelled synthetic,
 * following aem-optel-clients/optel-fake.js discipline) for zero-key EW demos.
 */
export function getSyntheticOptelReport(brand = 'frescopa') {
  const reports = {
    frescopa: {
      synthetic: true,
      domain: 'www.frescopa.demo',
      window: 'Last 14 days (Synthetic Optel)',
      sampleWeight: 100,
      summary: {
        totalViews: 48200,
        a2uiSurfaceViews: 24100,
        staticHoldoutViews: 24100,
        engagementRate: 41.8,
        staticEngagementRate: 24.3,
        conversionRate: 8.6,
        staticConversionRate: 4.9,
        fallbackRate: 0.4,
        p75StreamMs: 310,
        lcpMs: 1180,
      },
      checkpoints: [
        { checkpoint: 'a2ui:surface', count: 24100, topSource: '.a2ui-surface[frescopa-finder]', note: 'Inline bundle finder rendered' },
        { checkpoint: 'a2ui:hydrate', count: 24100, topSource: 'da:/content/frescopa/products.json', note: 'Governed DA product sheet bound' },
        { checkpoint: 'a2ui:action', count: 10074, topSource: 'choice:brew-method', note: 'Interactive filter & cup slider' },
        { checkpoint: 'a2ui:conversion', count: 2073, topSource: 'action:add-bundle', note: '+75% lift vs static holdout' },
        { checkpoint: 'a2ui:fallback', count: 96, topSource: 'guardrail:alias-repaired', note: '0 broken surfaces; 96 aliases auto-repaired' },
      ],
    },
    securbank: {
      synthetic: true,
      domain: 'www.securbank.demo',
      window: 'Last 14 days (Synthetic Optel)',
      sampleWeight: 100,
      summary: {
        totalViews: 62400,
        a2uiSurfaceViews: 31200,
        staticHoldoutViews: 31200,
        engagementRate: 53.2,
        staticEngagementRate: 28.7,
        conversionRate: 11.4,
        staticConversionRate: 6.2,
        fallbackRate: 0.2,
        p75StreamMs: 265,
        lcpMs: 1090,
      },
      checkpoints: [
        { checkpoint: 'a2ui:surface', count: 31200, topSource: '.a2ui-surface[securbank-quote]', note: 'Inline mortgage & rate advisor rendered' },
        { checkpoint: 'a2ui:hydrate', count: 31200, topSource: 'cf:/content/dam/securbank/rates', note: 'Governed AEM CF APRs & disclosures' },
        { checkpoint: 'a2ui:action', count: 16598, topSource: 'slider:loan-amount', note: 'Real-time payment recalculation' },
        { checkpoint: 'a2ui:conversion', count: 3557, topSource: 'action:lock-rate', note: '+84% qualified lead lift vs static form' },
        { checkpoint: 'a2ui:fallback', count: 62, topSource: 'guardrail:compliance-check', note: '100% disclosure integrity enforced' },
      ],
    },
  };
  return reports[brand] || reports.frescopa;
}
/* aem-code-sync */
