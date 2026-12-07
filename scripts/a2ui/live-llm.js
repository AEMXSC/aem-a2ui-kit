/**
 * Live LLM -> A2UI v1.0 JSONL Generator (`scripts/a2ui/live-llm.js`).
 *
 * Connects any free-form customer prompt on /frescopa, /securbank, or /mobile
 * to a real LLM (Google Gemini, OpenAI, or a custom Cloudflare Worker proxy),
 * constrained strictly to the approved `catalog.json` components and governed
 * `/cms` data. Keys stay in `sessionStorage` only — never committed or in URLs.
 */
import { parseJsonl } from './protocol.js';
import { classifyIntent, composeIntentLayout } from './intent-composer.js';

const STORAGE_KEY = 'a2ui_live_llm_config';

export const DEFAULT_MODELS = {
  gemini: 'gemini-2.5-flash',
  openai: 'gpt-4o-mini',
  worker: '',
};

export function loadLlmConfig() {
  try {
    if (typeof sessionStorage === 'undefined') return { provider: 'none', apiKey: '', endpoint: '', model: '' };
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return { provider: 'none', apiKey: '', endpoint: '', model: '' };
    const parsed = JSON.parse(raw);
    return {
      provider: parsed.provider || 'none',
      apiKey: parsed.apiKey || '',
      endpoint: parsed.endpoint || '',
      model: parsed.model || DEFAULT_MODELS[parsed.provider] || '',
    };
  } catch {
    return { provider: 'none', apiKey: '', endpoint: '', model: '' };
  }
}

export function saveLlmConfig(cfg) {
  if (typeof sessionStorage === 'undefined') return;
  if (!cfg || cfg.provider === 'none') {
    sessionStorage.removeItem(STORAGE_KEY);
    return;
  }
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
    provider: cfg.provider,
    apiKey: (cfg.apiKey || '').trim(),
    endpoint: (cfg.endpoint || '').trim(),
    model: (cfg.model || DEFAULT_MODELS[cfg.provider] || '').trim(),
  }));
}

export function isLlmConfigured(cfg = loadLlmConfig()) {
  if (!cfg || cfg.provider === 'none') return false;
  if (cfg.provider === 'worker') return Boolean(cfg.endpoint);
  return Boolean(cfg.apiKey);
}

function normalizeLlmEnvelope(obj, surfaceId) {
  if (!obj || typeof obj !== 'object') return null;
  if (obj.updateComponents || obj.updateDataModel || obj.createSurface || obj.deleteSurface) {
    return obj;
  }
  const kind = obj.action || obj.type || obj.op;
  if (kind === 'updateComponents' || Array.isArray(obj.components)) {
    return {
      version: '1.0',
      updateComponents: {
        surfaceId: obj.surfaceId || surfaceId,
        components: obj.components || [],
      },
    };
  }
  if (kind === 'updateDataModel' || (obj.path && ('value' in obj || 'data' in obj))) {
    return {
      version: '1.0',
      updateDataModel: {
        surfaceId: obj.surfaceId || surfaceId,
        path: obj.path || '/generated',
        value: 'value' in obj ? obj.value : obj.data,
      },
    };
  }
  return null;
}

function repairLlmComponents(components = []) {
  if (!Array.isArray(components)) return components;
  const templateIds = new Set();
  for (const c of components) {
    if (c?.type === 'List' && c.props?.templateId) templateIds.add(c.props.templateId);
  }
  return components.map((c) => {
    if (!c || typeof c !== 'object') return c;
    const copy = { ...c, props: c.props ? { ...c.props } : {} };
    // Auto-wire root children if an LLM omitted them
    if (copy.id === 'root' && (!Array.isArray(copy.children) || !copy.children.length)) {
      copy.children = components
        .filter((other) => other?.id && other.id !== 'root' && !templateIds.has(other.id))
        .map((other) => other.id);
    }
    // Convert Mustache "{{item.foo}}" or "{{foo}}" into A2UI { "@path": "foo" }
    for (const [k, v] of Object.entries(copy.props)) {
      if (typeof v === 'string') {
        const m = v.match(/^\{\{\s*(?:item\.)?([a-zA-Z0-9_./-]+)\s*\}\}$/);
        if (m) copy.props[k] = { '@path': m[1] };
      } else if (k === 'bind' && v && typeof v === 'object' && (v['@path'] || v.path)) {
        copy.props[k] = v['@path'] || v.path;
      }
    }
    return copy;
  });
}

function extractTopLevelJsonObjects(text) {
  const results = [];
  let depth = 0;
  let inStr = false;
  let escape = false;
  let start = -1;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inStr) {
      if (escape) escape = false;
      else if (ch === '\\') escape = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
    } else if (ch === '{') {
      if (depth === 0) start = i;
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0 && start !== -1) {
        results.push(text.slice(start, i + 1));
        start = -1;
      }
    }
  }
  return results;
}

/**
 * Strips markdown code fences and extracts valid A2UI JSONL objects
 * (handles both compact single-line JSONL and pretty-printed multi-line JSON).
 */
export function extractJsonlMessages(rawText = '', surfaceId = 'surface') {
  const cleaned = String(rawText)
    .replace(/```(?:jsonl|json|ndjson)?\s*/gi, '')
    .replace(/```/g, '')
    .trim();

  const rawObjects = [];
  for (const chunk of extractTopLevelJsonObjects(cleaned)) {
    try {
      const obj = JSON.parse(chunk);
      const norm = normalizeLlmEnvelope(obj, surfaceId);
      if (norm) rawObjects.push(norm);
    } catch {
      // Ignore malformed fragments
    }
  }

  for (const env of rawObjects) {
    if (env.updateComponents?.components) {
      env.updateComponents.components = repairLlmComponents(env.updateComponents.components);
    }
  }

  return rawObjects.length ? parseJsonl(rawObjects.map((o) => JSON.stringify(o)).join('\n')) : [];
}

/**
 * Builds the strict system prompt grounding the LLM to catalog.json and /cms.
 */
export function buildA2uiSystemPrompt({ brand, surfaceId, catalog, cmsData, baseUrl = '' }) {
  const allowed = Object.entries(catalog?.components || {})
    .map(([name, def]) => `- ${name}: props ${JSON.stringify(def.props || {})}`)
    .join('\n');

  const normalizedItems = (cmsData?.items || []).map((item) => ({
    ...item,
    image: item.image && baseUrl && !/^https?:\/\//i.test(item.image)
      ? new URL(item.image.replace(/^\/+/, ''), baseUrl).href
      : item.image,
  }));

  return [
    `You are an enterprise A2UI v1.0 UI composer for ${brand === 'securbank' ? 'SecurBank (regulated mortgage banking)' : 'Fréscopa Atelier (specialty coffee & equipment)'}.`,
    'Output ONLY valid A2UI v1.0 JSONL — one compact JSON object per line, NO markdown fences, NO prose.',
    `Target surfaceId: "${surfaceId}".`,
    'You MUST output at least one `updateComponents` message (with a root component `id: "root"` of type `Column`) and optionally one `updateDataModel` message.',
    '',
    'APPROVED COMPONENT CATALOG (use ONLY these exact types and prop names):',
    allowed,
    '',
    'STRICT GOVERNANCE RULES:',
    '1. NEVER invent SKUs, prices, APRs, origination fees, disclosures, or image URLs. Use ONLY exact values from the GOVERNED CMS DATA below.',
    '2. If showing ProductCard items, ALWAYS render them via a `List` component with `items: { "@path": "/generated/items" }`, `templateId: "item-card"`, `layout: "grid"`, and put the matching array in `updateDataModel` at path `"/generated"`.',
    '3. Keep component props exact: MetricStrip uses `items: [{ label, value }]`; ComparisonTable uses `caption, columns: string[], rows: string[][], highlightColumn: number`; ChoicePicker uses `label, bind, value: { "@path": "..." }, options: [{ value, label }]`; TextField uses `label, placeholder, value, bind`; Button uses `label, variant: "primary"|"secondary", action: { name, context }`.',
    '4. For Fréscopa cart buttons use action `name: "add_gift_set"` with `context: { skus: [...] }` or `name: "quick_reorder"` with `context: { sku }`. For SecurBank callback/offer buttons use `name: "request_callback"` or `name: "lock_rate"`.',
    '5. ALWAYS include `"children": [...]` on `"root"` listing every top-level component id (exclude templateId components used by List). Use `{ "@path": "field" }` inside ProductCard templates, never `{{...}}`.',
    brand === 'securbank' ? '6. ALWAYS include a `Disclaimer` component at the bottom using the exact governed disclosure text.' : '6. Keep copy warm, concise, and on-brand for Fréscopa.',
    '',
    'EXACT JSONL OUTPUT FORMAT EXAMPLE (2 lines, no markdown fences):',
    `{"version":"1.0","updateComponents":{"surfaceId":"${surfaceId}","components":[{"id":"root","type":"Column","props":{"gap":"md"},"children":["heading","results-list","q1","cta"]},{"id":"heading","type":"Text","props":{"text":"Tailored Selection","variant":"h3"}},{"id":"results-list","type":"List","props":{"items":{"@path":"/generated/items"},"templateId":"item-card","layout":"grid"}},{"id":"item-card","type":"ProductCard","props":{"sku":{"@path":"sku"},"title":{"@path":"title"},"subtitle":{"@path":"subtitle"},"price":{"@path":"price"},"badge":{"@path":"badge"},"image":{"@path":"image"},"actionLabel":"Add to bag","action":{"name":"quick_reorder","context":{"sku":{"@path":"sku"}}}}},{"id":"q1","type":"TextField","props":{"label":"Your preference","placeholder":"Type here","value":"","bind":"/user/pref"}},{"id":"cta","type":"Button","props":{"label":"Continue","variant":"primary","action":{"name":"quick_reorder","context":{}}}}]}}`,
    `{"version":"1.0","updateDataModel":{"surfaceId":"${surfaceId}","path":"/generated","value":{"items":[]}}}`,
    '',
    'GOVERNED CMS DATA (authoritative source of truth):',
    JSON.stringify({
      disclosure: cmsData?.disclosure || undefined,
      items: normalizedItems,
    }),
  ].join('\n');
}

async function callGemini({ apiKey, model, systemPrompt, userPrompt, fetchImpl }) {
  const m = model || DEFAULT_MODELS.gemini;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: { temperature: 0.2 },
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 140)}`);
  }
  const data = await res.json();
  return data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n') || '';
}

async function callOpenAi({ apiKey, model, systemPrompt, userPrompt, fetchImpl }) {
  const m = model || DEFAULT_MODELS.openai;
  const res = await fetchImpl('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: m,
      temperature: 0.2,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`OpenAI HTTP ${res.status}: ${errText.slice(0, 140)}`);
  }
  const data = await res.json();
  return data?.choices?.[0]?.message?.content || '';
}

async function callWorker({ endpoint, brand, surfaceId, catalog, cmsData, systemPrompt, userPrompt, fetchImpl }) {
  const res = await fetchImpl(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      brand,
      surfaceId,
      prompt: userPrompt,
      systemPrompt,
      catalogId: catalog?.catalogId,
      cmsData,
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Worker HTTP ${res.status}: ${errText.slice(0, 140)}`);
  }
  return res.text();
}

/**
 * Generates an A2UI v1.0 surface composition from ANY free-form prompt.
 * Uses the configured live LLM (Gemini / OpenAI / Custom Worker) when active,
 * or falls back cleanly to the deterministic local composer when unconfigured.
 */
export async function generateLiveA2uiSurface({
  brand,
  prompt,
  explicitMode = null,
  surfaceId,
  catalog,
  cmsData,
  monthlyFormatted = '$2,673/mo',
  baseUrl = '',
  config = loadLlmConfig(),
  fetchImpl = globalThis.fetch,
}) {
  const start = performance?.now ? performance.now() : Date.now();

  if (!explicitMode && prompt && isLlmConfigured(config) && typeof fetchImpl === 'function') {
    const systemPrompt = buildA2uiSystemPrompt({ brand, surfaceId, catalog, cmsData, baseUrl });
    let rawText = '';
    if (config.provider === 'gemini') {
      rawText = await callGemini({ apiKey: config.apiKey, model: config.model, systemPrompt, userPrompt: prompt, fetchImpl });
    } else if (config.provider === 'openai') {
      rawText = await callOpenAi({ apiKey: config.apiKey, model: config.model, systemPrompt, userPrompt: prompt, fetchImpl });
    } else if (config.provider === 'worker') {
      rawText = await callWorker({ endpoint: config.endpoint, brand, surfaceId, catalog, cmsData, systemPrompt, userPrompt: prompt, fetchImpl });
    }

    const messages = extractJsonlMessages(rawText, surfaceId);
    const hasUpdate = messages.some((m) => (
      m.kind === 'updateComponents'
      || m.kind === 'createSurface'
      || m.updateComponents
      || m.createSurface
      || m.surfaceUpdate
    ));
    if (!hasUpdate) {
      throw new Error('LLM returned no valid A2UI updateComponents message.');
    }

    // Ensure every message targets the active surfaceId
    for (const m of messages) {
      if (m.payload && !m.payload.surfaceId) m.payload.surfaceId = surfaceId;
      if (m.updateComponents && !m.updateComponents.surfaceId) m.updateComponents.surfaceId = surfaceId;
      if (m.updateDataModel && !m.updateDataModel.surfaceId) m.updateDataModel.surfaceId = surfaceId;
    }

    const latencyMs = Math.round((performance?.now ? performance.now() : Date.now()) - start);
    const providerLabel = config.provider === 'worker' ? 'Live Worker' : `Live ${config.provider === 'gemini' ? 'Gemini' : 'OpenAI'}`;
    return {
      mode: 'live-llm',
      source: `llm:${config.provider}`,
      providerLabel,
      model: config.model || config.endpoint,
      latencyMs,
      summary: `${providerLabel} streamed ${messages.length} A2UI JSONL message(s) in ${latencyMs}ms.`,
      messages,
      rawText,
    };
  }

  // Deterministic zero-key fallback
  const mode = explicitMode || classifyIntent(brand, prompt);
  const composed = composeIntentLayout({
    brand,
    mode,
    prompt,
    cmsData,
    monthlyFormatted,
    baseUrl,
  });

  if (!composed) {
    return {
      mode: 'default',
      source: 'local',
      providerLabel: 'Local demo',
      latencyMs: 0,
      summary: 'Restored default view.',
      messages: [],
    };
  }

  return {
    ...composed,
    source: 'local',
    providerLabel: 'Local demo (connect Gemini/OpenAI for free-form AI)',
    latencyMs: Math.round((performance?.now ? performance.now() : Date.now()) - start),
  };
}

/**
 * Bi-directional A2UI Step-2 Loop: sends a structured `userAction` + current
 * form/input state back to the live LLM so multi-step interactive workflows
 * evolve in place using approved catalog components and governed /cms data.
 */
export async function continueLiveA2uiAction({
  brand,
  actionName,
  actionContext = {},
  userState = {},
  previousPrompt = '',
  surfaceId,
  catalog,
  cmsData,
  baseUrl = '',
  config = loadLlmConfig(),
  fetchImpl = globalThis.fetch,
}) {
  if (!isLlmConfigured(config) || typeof fetchImpl !== 'function') return null;

  const start = performance?.now ? performance.now() : Date.now();
  const systemPrompt = buildA2uiSystemPrompt({ brand, surfaceId, catalog, cmsData, baseUrl });
  const userPrompt = [
    'BI-DIRECTIONAL A2UI userAction (STEP 2):',
    `Previous customer request: "${previousPrompt || 'Interactive experience'}"`,
    `User clicked action: "${actionName}"`,
    `Action context: ${JSON.stringify(actionContext)}`,
    `Captured user form/widget state: ${JSON.stringify(userState)}`,
    'Generate the NEXT interactive A2UI v1.0 screen responding directly to the user values above (e.g. tailored recipe/recommendation/rate confirmation + concrete next CTA). Bind all SKUs, prices, APRs, and disclosures strictly to GOVERNED CMS DATA.',
  ].join('\n');

  let rawText = '';
  if (config.provider === 'gemini') {
    rawText = await callGemini({ apiKey: config.apiKey, model: config.model, systemPrompt, userPrompt, fetchImpl });
  } else if (config.provider === 'openai') {
    rawText = await callOpenAi({ apiKey: config.apiKey, model: config.model, systemPrompt, userPrompt, fetchImpl });
  } else if (config.provider === 'worker') {
    rawText = await callWorker({ endpoint: config.endpoint, brand, surfaceId, catalog, cmsData, systemPrompt, userPrompt, fetchImpl });
  }

  const messages = extractJsonlMessages(rawText, surfaceId);
  const hasUpdate = messages.some((m) => (
    m.kind === 'updateComponents'
    || m.kind === 'createSurface'
    || m.updateComponents
    || m.createSurface
    || m.surfaceUpdate
  ));
  if (!hasUpdate) {
    throw new Error('LLM Step-2 response contained no valid A2UI updateComponents message.');
  }
  for (const m of messages) {
    if (m.payload && !m.payload.surfaceId) m.payload.surfaceId = surfaceId;
    if (m.updateComponents && !m.updateComponents.surfaceId) m.updateComponents.surfaceId = surfaceId;
    if (m.updateDataModel && !m.updateDataModel.surfaceId) m.updateDataModel.surfaceId = surfaceId;
  }

  const latencyMs = Math.round((performance?.now ? performance.now() : Date.now()) - start);
  const providerLabel = config.provider === 'worker' ? 'Live Worker' : `Live ${config.provider === 'gemini' ? 'Gemini' : 'OpenAI'}`;
  return {
    mode: 'live-llm',
    step: 2,
    source: `llm:${config.provider}:step2`,
    providerLabel,
    latencyMs,
    summary: `Step 2: ${providerLabel} handled userAction "${actionName}" in ${latencyMs}ms.`,
    messages,
    rawText,
  };
}
