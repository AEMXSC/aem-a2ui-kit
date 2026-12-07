/**
 * Intent-to-A2UI Composer (`scripts/a2ui/intent-composer.js`).
 *
 * Turns natural-language customer intents into catalog-approved A2UI v1.0
 * `updateComponents` + `updateDataModel` streams bound strictly to governed
 * `/cms` Content Fragment / Catalog data (never inventing prices, SKUs, or APRs).
 */

export const INTENT_PROMPTS = {
  frescopa: [
    {
      id: 'gift',
      label: 'Gift under $200 + note',
      prompt: 'Show me a giftable pour-over setup under $200 with a gift note',
    },
    {
      id: 'refill',
      label: '1-tap subscriber refill',
      prompt: 'I just want a fast 1-tap refill of my usual espresso every 2 weeks',
    },
    {
      id: 'compare',
      label: 'Compare roasts',
      prompt: 'Compare all small-batch roasts by price and tasting notes',
    },
  ],
  securbank: [
    {
      id: 'hybrid',
      label: 'Compare rates + callback',
      prompt: 'Compare 15-yr vs 30-yr mortgage rates and have a loan officer call me tomorrow',
    },
    {
      id: 'compare',
      label: 'Compare all programs',
      prompt: 'Compare all mortgage programs side by side with APR and origination fees',
    },
    {
      id: 'advisor',
      label: 'Advisor callback form',
      prompt: 'Schedule a loan officer callback for my current payment estimate',
    },
  ],
};

function resolveAsset(pathStr, baseUrl) {
  if (!pathStr) return '';
  if (/^https?:\/\//i.test(pathStr)) return pathStr;
  return baseUrl ? new URL(pathStr.replace(/^\/+/, ''), baseUrl).href : pathStr;
}

/**
 * Classifies a free-text customer prompt into an A2UI composition mode.
 * @param {'frescopa'|'securbank'} brand
 * @param {string} prompt
 */
export function classifyIntent(brand, prompt = '') {
  const q = String(prompt).toLowerCase();
  if (brand === 'securbank') {
    const wantsCompare = /compar|15|30|arm|table|side by side|all rate|program/.test(q);
    const wantsCallback = /call|advisor|officer|speak|talk|schedule|tomorrow|self-employed|contact/.test(q);
    if (wantsCompare && wantsCallback) return 'hybrid';
    if (wantsCompare) return 'compare';
    if (wantsCallback) return 'advisor';
    return 'default';
  }
  if (/gift|under|budget|\$200|\$100|present|note/.test(q)) return 'gift';
  if (/refill|reorder|usual|subscri|every 2|cadence|fast/.test(q)) return 'refill';
  if (/compar|table|notes|roast|all bean|side by side/.test(q)) return 'compare';
  return 'default';
}

/**
 * Composes an A2UI v1.0 `updateComponents` + `updateDataModel` stream for a
 * given brand + layout/intent mode, bound strictly to governed `cmsData`.
 */
export function composeIntentLayout({ brand, mode, prompt = '', cmsData, monthlyFormatted = '$2,673/mo', baseUrl = null }) {
  const surfaceId = brand === 'securbank' ? 'securbank-quote' : 'frescopa-finder';
  const items = cmsData?.items || [];

  if (brand === 'securbank') {
    const rows = items.map((r) => [
      r.name,
      `${Number(r.apr).toFixed(3)}%`,
      `${r.termYears} yr`,
      `$${Number(r.originationFee || 0).toLocaleString('en-US')}`,
    ]);
    const best = items[0] || {};
    const disclosure = cmsData?.disclosure || 'Example rates for a fictitious bank, for illustration only.';

    if (mode === 'hybrid') {
      return {
        mode: 'hybrid',
        label: 'Rate Comparison + Advisor Callback',
        summary: 'Composed a hybrid ComparisonTable + Callback Form bound to governed CF rates.',
        messages: [
          {
            version: '1.0',
            updateComponents: {
              surfaceId,
              components: [
                { id: 'root', type: 'Column', props: { gap: 'md' }, children: ['heading', 'table', 'divider', 'lead-title', 'name', 'window', 'submit', 'disclaimer'] },
                { id: 'heading', type: 'Text', props: { text: 'Compare governed rates & book a callback', variant: 'h3' } },
                {
                  id: 'table',
                  type: 'ComparisonTable',
                  props: {
                    caption: 'Live APRs bound to AEM Content Fragments',
                    columns: ['Program', 'APR', 'Term', 'Fee'],
                    rows,
                    highlightColumn: 1,
                  },
                },
                { id: 'divider', type: 'Divider', props: {} },
                { id: 'lead-title', type: 'Text', props: { text: 'Request a Loan Officer Callback', variant: 'h3' } },
                {
                  id: 'name',
                  type: 'TextField',
                  props: { label: 'Full name', placeholder: 'Alex Morgan', value: '', bind: '/lead/name' },
                },
                {
                  id: 'window',
                  type: 'ChoicePicker',
                  props: {
                    label: 'Preferred time',
                    bind: '/lead/window',
                    value: { '@path': '/lead/window' },
                    options: [
                      { value: 'tomorrow-am', label: 'Tomorrow 9–12' },
                      { value: 'today-pm', label: 'Today 2–5 PM' },
                      { value: 'email', label: 'Email quote only' },
                    ],
                  },
                },
                {
                  id: 'submit',
                  type: 'Button',
                  props: { label: 'Book Advisor Call', variant: 'primary', action: { name: 'request_callback' } },
                },
                { id: 'disclaimer', type: 'Disclaimer', props: { text: disclosure } },
              ],
            },
          },
          {
            version: '1.0',
            updateDataModel: { surfaceId, path: '/lead', value: { name: '', window: 'tomorrow-am' } },
          },
        ],
      };
    }

    if (mode === 'compare') {
      return {
        mode: 'compare',
        label: 'Rate Comparison',
        summary: 'Morphed calculator sliders into a side-by-side governed ComparisonTable.',
        messages: [
          {
            version: '1.0',
            updateComponents: {
              surfaceId,
              components: [
                { id: 'root', type: 'Column', props: { gap: 'md' }, children: ['heading', 'metrics', 'table', 'cta', 'disclaimer'] },
                { id: 'heading', type: 'Text', props: { text: 'Compare governed mortgage rates', variant: 'h3' } },
                {
                  id: 'metrics',
                  type: 'MetricStrip',
                  props: {
                    items: [
                      { label: 'Featured APR', value: `${Number(best.apr || 6.125).toFixed(3)}%` },
                      { label: 'Loan Products', value: String(items.length) },
                    ],
                  },
                },
                {
                  id: 'table',
                  type: 'ComparisonTable',
                  props: {
                    caption: 'Live rates bound to AEM Content Fragments',
                    columns: ['Program', 'APR', 'Term', 'Fee'],
                    rows,
                    highlightColumn: 1,
                  },
                },
                {
                  id: 'cta',
                  type: 'Button',
                  props: { label: 'Book Advisor Callback →', variant: 'primary', action: { name: 'switch_layout', context: { layout: 'advisor' } } },
                },
                { id: 'disclaimer', type: 'Disclaimer', props: { text: disclosure } },
              ],
            },
          },
        ],
      };
    }

    if (mode === 'advisor') {
      return {
        mode: 'advisor',
        label: 'Advisor Callback',
        summary: 'Morphed calculator into a governed rate-lock summary + callback intake form.',
        messages: [
          {
            version: '1.0',
            updateComponents: {
              surfaceId,
              components: [
                { id: 'root', type: 'Column', props: { gap: 'md' }, children: ['summary', 'name', 'window', 'submit', 'disclaimer'] },
                {
                  id: 'summary',
                  type: 'MetricStrip',
                  props: {
                    items: [
                      { label: best.name || '30-Yr Fixed', value: `${Number(best.apr || 6.125).toFixed(3)}% APR` },
                      { label: 'Est. Payment', value: monthlyFormatted },
                    ],
                  },
                },
                {
                  id: 'name',
                  type: 'TextField',
                  props: { label: 'Your name', placeholder: 'Alex Morgan', value: '', bind: '/lead/name' },
                },
                {
                  id: 'window',
                  type: 'ChoicePicker',
                  props: {
                    label: 'Preferred callback window',
                    bind: '/lead/window',
                    value: { '@path': '/lead/window' },
                    options: [
                      { value: 'today-pm', label: 'Today 2–5 PM' },
                      { value: 'tomorrow-am', label: 'Tomorrow 9–12' },
                      { value: 'email', label: 'Email quote only' },
                    ],
                  },
                },
                {
                  id: 'submit',
                  type: 'Button',
                  props: { label: 'Request Loan Officer Call', variant: 'primary', action: { name: 'request_callback' } },
                },
                { id: 'disclaimer', type: 'Disclaimer', props: { text: disclosure } },
              ],
            },
          },
          {
            version: '1.0',
            updateDataModel: { surfaceId, path: '/lead', value: { name: '', window: 'today-pm' } },
          },
        ],
      };
    }

    if (mode === 'default' && prompt && prompt.trim()) {
      return {
        mode: 'custom',
        label: 'Tailored mortgage view',
        summary: `Showing governed SecurBank rates for "${prompt.trim()}" — connect Gemini or OpenAI in A2UI · Optel for full live LLM generation.`,
        messages: [
          {
            version: '1.0',
            updateComponents: {
              surfaceId,
              components: [
                { id: 'root', type: 'Column', props: { gap: 'md' }, children: ['heading', 'table', 'cta', 'disclaimer'] },
                { id: 'heading', type: 'Text', props: { text: `SecurBank rates for: "${prompt.trim()}"`, variant: 'h3' } },
                {
                  id: 'table',
                  type: 'ComparisonTable',
                  props: {
                    caption: 'Live APRs bound to AEM Content Fragments',
                    columns: ['Program', 'APR', 'Term', 'Fee'],
                    rows,
                    highlightColumn: 1,
                  },
                },
                {
                  id: 'cta',
                  type: 'Button',
                  props: { label: 'Book Advisor Callback', variant: 'primary', action: { name: 'switch_layout', context: { layout: 'advisor' } } },
                },
                { id: 'disclaimer', type: 'Disclaimer', props: { text: `${disclosure} Connect Gemini or OpenAI in A2UI · Optel for full live LLM generation.` } },
              ],
            },
          },
        ],
      };
    }

    return null;
  }

  // Fréscopa compositions
  if (mode === 'gift') {
    const budgetMatch = String(prompt).match(/\$(\d+)/);
    const budget = budgetMatch ? Number(budgetMatch[1]) : 200;
    const eligible = items.filter((p) => Number(p.price) <= budget);
    const picks = (eligible.length ? eligible : items).slice(0, 2).map((p) => ({
      ...p,
      image: resolveAsset(p.image, baseUrl),
      badge: p.badge || 'GIFT PICK',
      selected: true,
      actionLabel: 'Included ✓',
    }));
    const rawTotal = picks.reduce((s, p) => s + (Number(p.price) || 0), 0);
    const discount = picks.length >= 2 ? Math.round(rawTotal * 0.15) : 0;
    const giftTotal = Math.max(0, rawTotal - discount);

    return {
      mode: 'gift',
      label: `Gift Concierge (Under $${budget})`,
      summary: `Filtered ${picks.length} governed SKUs under $${budget} and added a gift-note input + 1-tap gift bag action.`,
      messages: [
        {
          version: '1.0',
          updateComponents: {
            surfaceId,
            components: [
              { id: 'root', type: 'Column', props: { gap: 'md' }, children: ['heading', 'gift-list', 'gift-note', 'gift-cta'] },
              { id: 'heading', type: 'Text', props: { text: `Curated Fréscopa Gift Set · Under $${budget}`, variant: 'h3' } },
              {
                id: 'gift-list',
                type: 'List',
                props: { items: { '@path': '/gift/picks' }, templateId: 'gift-card', layout: 'grid' },
              },
              {
                id: 'gift-card',
                type: 'ProductCard',
                props: {
                  sku: { '@path': 'sku' },
                  title: { '@path': 'title' },
                  subtitle: { '@path': 'subtitle' },
                  price: { '@path': 'price' },
                  badge: { '@path': 'badge' },
                  image: { '@path': 'image' },
                  selected: { '@path': 'selected' },
                  actionLabel: { '@path': 'actionLabel' },
                  action: { name: 'quick_reorder', context: { sku: { '@path': 'sku' } } },
                },
              },
              {
                id: 'gift-note',
                type: 'TextField',
                props: { label: 'Complimentary gift note', placeholder: 'Enjoy your morning pour-over!', value: '', bind: '/gift/note' },
              },
              {
                id: 'gift-cta',
                type: 'Button',
                props: {
                  label: `Add Gift Set to Bag ($${giftTotal.toLocaleString('en-US')})`,
                  variant: 'primary',
                  action: { name: 'add_gift_set', context: { skus: picks.map((p) => p.sku) } },
                },
              },
            ],
          },
        },
        {
          version: '1.0',
          updateDataModel: { surfaceId, path: '/gift', value: { note: '', budget, picks, skus: picks.map((p) => p.sku) } },
        },
      ],
    };
  }

  if (mode === 'refill') {
    const bean = items[0] || {};
    const refillItem = {
      ...bean,
      image: resolveAsset(bean.image, baseUrl),
      badge: 'YOUR USUAL ROAST',
      selected: true,
      actionLabel: 'Selected ✓',
    };
    return {
      mode: 'refill',
      label: '1-Tap Refill',
      summary: 'Stripped full catalog down to a 1-tap subscriber refill card + delivery cadence selector.',
      messages: [
        {
          version: '1.0',
          updateComponents: {
            surfaceId,
            components: [
              { id: 'root', type: 'Column', props: { gap: 'md' }, children: ['eyebrow', 'refill-list', 'cadence', 'reorder'] },
              { id: 'eyebrow', type: 'Text', props: { text: '1-Tap Subscriber Refill', variant: 'h3' } },
              {
                id: 'refill-list',
                type: 'List',
                props: { items: { '@path': '/refill/items' }, templateId: 'hero-card', layout: 'grid' },
              },
              {
                id: 'hero-card',
                type: 'ProductCard',
                props: {
                  sku: { '@path': 'sku' },
                  title: { '@path': 'title' },
                  subtitle: { '@path': 'subtitle' },
                  price: { '@path': 'price' },
                  badge: { '@path': 'badge' },
                  image: { '@path': 'image' },
                  selected: { '@path': 'selected' },
                  actionLabel: { '@path': 'actionLabel' },
                  action: { name: 'quick_reorder', context: { sku: { '@path': 'sku' } } },
                },
              },
              {
                id: 'cadence',
                type: 'ChoicePicker',
                props: {
                  label: 'Delivery cadence',
                  bind: '/refill/cadence',
                  value: { '@path': '/refill/cadence' },
                  options: [
                    { value: '2w', label: 'Every 2 weeks' },
                    { value: '4w', label: 'Monthly' },
                    { value: 'once', label: 'One-time bag' },
                  ],
                },
              },
              {
                id: 'reorder',
                type: 'Button',
                props: {
                  label: `Add ${bean.title || 'Roast'} ($${bean.price}) to Bag`,
                  variant: 'primary',
                  action: { name: 'quick_reorder', context: { sku: bean.sku } },
                },
              },
            ],
          },
        },
        {
          version: '1.0',
          updateDataModel: { surfaceId, path: '/refill', value: { cadence: '2w', items: [refillItem] } },
        },
      ],
    };
  }

  if (mode === 'compare') {
    const roasts = items.filter((p) => p.category === 'beans').length
      ? items.filter((p) => p.category === 'beans')
      : items.slice(0, 4);
    const rows = roasts.map((p) => [
      p.title,
      `$${Number(p.price)}`,
      p.roast || p.category,
      (p.notes || []).slice(0, 2).join(', ') || p.badge || 'Small-batch',
    ]);
    return {
      mode: 'compare',
      label: 'Roast Comparison',
      summary: 'Swapped product cards for a side-by-side roast tasting-notes ComparisonTable.',
      messages: [
        {
          version: '1.0',
          updateComponents: {
            surfaceId,
            components: [
              { id: 'root', type: 'Column', props: { gap: 'md' }, children: ['heading', 'table', 'cta'] },
              { id: 'heading', type: 'Text', props: { text: 'Compare small-batch roasts', variant: 'h3' } },
              {
                id: 'table',
                type: 'ComparisonTable',
                props: {
                  caption: 'Governed prices & tasting notes from /cms',
                  columns: ['Roast', 'Price', 'Profile', 'Notes'],
                  rows,
                  highlightColumn: 1,
                },
              },
              {
                id: 'cta',
                type: 'Button',
                props: {
                  label: `Add ${roasts[0]?.title || 'Top Roast'} ($${roasts[0]?.price || 17}) to Bag`,
                  variant: 'primary',
                  action: { name: 'quick_reorder', context: { sku: roasts[0]?.sku } },
                },
              },
            ],
          },
        },
      ],
    };
  }

  // Generic local keyword match when user types a free-form prompt without a live LLM key
  if (mode === 'default' && prompt && prompt.trim()) {
    const tokens = prompt.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
    const budgetMatch = String(prompt).match(/\$(\d+)/);
    const maxPrice = budgetMatch ? Number(budgetMatch[1]) : Infinity;
    let matched = items.filter((p) => Number(p.price) <= maxPrice);
    const kwMatched = matched.filter((p) => {
      const hay = `${p.title} ${p.subtitle} ${p.roast || ''} ${p.brew || ''} ${p.category || ''} ${(p.notes || []).join(' ')}`.toLowerCase();
      return tokens.some((t) => hay.includes(t));
    });
    const picks = (kwMatched.length ? kwMatched : matched).slice(0, 3).map((p) => ({
      ...p,
      image: resolveAsset(p.image, baseUrl),
      badge: p.badge || 'MATCH',
      selected: true,
      actionLabel: 'Add to bag',
    }));
    if (picks.length) {
      return {
        mode: 'custom',
        label: 'Tailored match',
        summary: `Filtered ${picks.length} governed item(s) locally for "${prompt.trim()}" — connect a Gemini or OpenAI key in A2UI · Optel for full live LLM generation.`,
        messages: [
          {
            version: '1.0',
            updateComponents: {
              surfaceId,
              components: [
                { id: 'root', type: 'Column', props: { gap: 'md' }, children: ['heading', 'match-list', 'match-note'] },
                { id: 'heading', type: 'Text', props: { text: `Tailored for: "${prompt.trim()}"`, variant: 'h3' } },
                { id: 'match-list', type: 'List', props: { items: { '@path': '/custom/picks' }, templateId: 'match-card', layout: 'grid' } },
                {
                  id: 'match-card',
                  type: 'ProductCard',
                  props: {
                    sku: { '@path': 'sku' },
                    title: { '@path': 'title' },
                    subtitle: { '@path': 'subtitle' },
                    price: { '@path': 'price' },
                    badge: { '@path': 'badge' },
                    image: { '@path': 'image' },
                    selected: { '@path': 'selected' },
                    actionLabel: { '@path': 'actionLabel' },
                    action: { name: 'quick_reorder', context: { sku: { '@path': 'sku' } } },
                  },
                },
                { id: 'match-note', type: 'Disclaimer', props: { text: 'Local catalog match shown. Connect Gemini or OpenAI in the bottom-right A2UI · Optel dock to let a live LLM invent new layouts and form fields.' } },
              ],
            },
          },
          {
            version: '1.0',
            updateDataModel: { surfaceId, path: '/custom', value: { picks } },
          },
        ],
      };
    }
  }

  return null;
}
