/**
 * Flagship vertical A2UI v1.0 presets:
 *  1. Fréscopa (Commerce): Guided Coffee & Equipment Finder + Bundle Builder
 *  2. SecurBank (FSI): Regulated Mortgage & Rate Advisor + Comparison Matrix
 *
 * Both presets strictly bind prices, SKUs, APRs, and compliance copy from governed
 * CMS data models (/cms/...) instead of hardcoding values into components.
 */

const KIT_BASE = new URL('../../', import.meta.url);

function resolveAssetUrl(src) {
  if (!src || typeof src !== 'string') return '';
  if (/^(https?:|\/|data:)/i.test(src)) return src;
  return new URL(src, KIT_BASE).href;
}

function computeFrescopaModel(cmsItems, prefs = {}) {
  const brew = prefs.brew || 'espresso';
  const cups = Number(prefs.cups ?? 3);
  const selectedSkus = Array.isArray(prefs.selectedSkus) ? prefs.selectedSkus : null;

  const beans = cmsItems.filter((p) => p.category === 'beans');
  const gear = cmsItems.filter((p) => p.category === 'gear');

  const rankedBeans = [...beans].sort((a, b) => (b.brew === brew ? 1 : 0) - (a.brew === brew ? 1 : 0));
  const topBean = rankedBeans[0] || beans[0];
  const recommendedGear = gear.find((g) => g.brew === brew) || gear[0];
  const altBean = rankedBeans[1] || beans[1];

  const featured = [topBean, recommendedGear, altBean].filter(Boolean);
  const activeSet = new Set(selectedSkus || [topBean?.sku, recommendedGear?.sku].filter(Boolean));

  const bagMultiplier = cups >= 4 ? 2 : 1;
  const recommendations = featured.map((item) => {
    const selected = activeSet.has(item.sku);
    return {
      ...item,
      image: resolveAssetUrl(item.image),
      selected,
      actionLabel: selected ? 'In Bundle ✓' : 'Add to Bundle',
      action: { name: 'toggle_sku', context: { sku: item.sku } },
    };
  });

  const selectedItems = recommendations.filter((i) => i.selected);
  const rawTotal = selectedItems.reduce((sum, item) => (
    sum + (item.category === 'beans' ? item.price * bagMultiplier : item.price)
  ), 0);
  const hasBundleDiscount = selectedItems.length >= 2;
  const discount = hasBundleDiscount ? Math.round(rawTotal * 0.15) : 0;
  const finalTotal = Math.max(0, rawTotal - discount);

  return {
    brand: 'frescopa',
    prefs: { brew, cups, bagMultiplier },
    recommendations,
    bundle: {
      count: selectedItems.length,
      itemsLabel: selectedItems.length
        ? `${selectedItems.map((i) => i.title).join(' + ')} (${bagMultiplier}× bean cadence)`
        : 'Select at least one coffee or piece of gear',
      total: finalTotal,
      savings: discount > 0 ? `Bundle saves $${discount} (15%)` : 'Add 2+ items for 15% off',
    },
    sourceLabel: 'da:/content/frescopa/products.json',
    disclosure: topBean?.disclosure || 'All SKUs and pricing hydrated live from governed DA sheet.',
  };
}

export function buildFrescopaMessages(cmsData, prefs = {}, catalogId = 'urn:aem:catalog:eds-blocks:v1') {
  const cmsItems = cmsData?.items || [];
  const state = computeFrescopaModel(cmsItems, prefs);

  return [
    {
      version: '1.0',
      createSurface: {
        surfaceId: 'frescopa-finder',
        catalogId,
        rootId: 'root',
        metadata: { brand: 'frescopa', vertical: 'commerce' },
      },
    },
    {
      version: '1.0',
      updateDataModel: {
        surfaceId: 'frescopa-finder',
        path: '/',
        op: 'replace',
        value: { cms: cmsData, ...state },
      },
    },
    {
      version: '1.0',
      updateComponents: {
        surfaceId: 'frescopa-finder',
        components: [
          {
            id: 'root',
            component: 'Column',
            gap: 'md',
            children: ['hero', 'controls-card', 'results-list', 'bundle-bar', 'provenance'],
          },
          {
            id: 'hero',
            component: 'Hero',
            eyebrow: 'Fréscopa · A2UI Guided Finder',
            title: 'Build Your Morning Ritual',
            subtitle: 'Tailored in real time from governed DA product inventory — zero hallucinated SKUs or prices.',
            badge: 'Live A2UI Island',
          },
          {
            id: 'controls-card',
            component: 'Card',
            eyebrow: 'Step 1 · Your Brew Profile',
            children: ['controls-row'],
          },
          {
            id: 'controls-row',
            component: 'Row',
            columns: 2,
            gap: 'md',
            children: ['brew-picker', 'cups-slider'],
          },
          {
            id: 'brew-picker',
            component: 'ChoicePicker',
            label: 'How do you brew?',
            value: { '@path': '/prefs/brew' },
            bind: '/prefs/brew',
            action: { name: 'recompute_frescopa' },
            options: [
              { value: 'espresso', label: 'Espresso' },
              { value: 'pourover', label: 'Pour-Over' },
              { value: 'drip', label: 'Drip Carafe' },
              { value: 'coldbrew', label: 'Cold Brew' },
            ],
          },
          {
            id: 'cups-slider',
            component: 'Slider',
            label: 'Daily cups at home',
            min: 1,
            max: 6,
            step: 1,
            suffix: ' cups/day',
            value: { '@path': '/prefs/cups' },
            bind: '/prefs/cups',
            action: { name: 'recompute_frescopa' },
          },
          {
            id: 'results-list',
            component: 'List',
            layout: 'grid',
            items: { '@path': '/recommendations' },
            templateId: 'product-card-tpl',
          },
          {
            id: 'product-card-tpl',
            component: 'ProductCard',
            sku: { '@path': 'sku' },
            title: { '@path': 'title' },
            subtitle: { '@path': 'subtitle' },
            price: { '@path': 'price' },
            badge: { '@path': 'badge' },
            image: { '@path': 'image' },
            notes: { '@path': 'notes' },
            selected: { '@path': 'selected' },
            actionLabel: { '@path': 'actionLabel' },
            action: { '@path': 'action' },
          },
          {
            id: 'bundle-bar',
            component: 'BundleSummary',
            title: 'Your Custom Fréscopa Bundle',
            itemsLabel: { '@path': '/bundle/itemsLabel' },
            total: { '@path': '/bundle/total' },
            savings: { '@path': '/bundle/savings' },
            ctaLabel: 'Add Bundle to Bag',
            action: { name: 'checkout_bundle', conversion: true },
          },
          {
            id: 'provenance',
            component: 'Disclaimer',
            text: { '@path': '/disclosure' },
            source: { '@path': '/sourceLabel' },
          },
        ],
      },
    },
  ];
}

function calcMonthly(principal, apr, years) {
  const r = Number(apr) / 100 / 12;
  const n = Number(years) * 12;
  if (principal <= 0 || n <= 0) return 0;
  if (r <= 0) return Math.round(principal / n);
  const f = (1 + r) ** n;
  return Math.round((principal * r * f) / (f - 1));
}

function fmtUsd(n) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);
}

function computeSecurBankModel(cmsData, prefs = {}) {
  const items = cmsData?.items || [];
  const goal = prefs.goal || 'purchase';
  const homePrice = Number(prefs.homePrice ?? 550000);
  const downPercent = Number(prefs.downPercent ?? 20);
  const principal = Math.max(50000, Math.round(homePrice * (1 - downPercent / 100)));

  const matching = items.filter((p) => p.goal === goal);
  const ordered = matching.length ? [...matching, ...items.filter((p) => p.goal !== goal)] : items;
  const recommended = ordered[0] || items[0];
  const top3 = ordered.slice(0, 3);

  const recMonthly = recommended ? calcMonthly(principal, recommended.apr, recommended.termYears) : 0;
  const totalInterest = recommended ? Math.max(0, recMonthly * recommended.termYears * 12 - principal) : 0;

  return {
    brand: 'securbank',
    prefs: { goal, homePrice, downPercent, principal },
    recommended: {
      headline: recommended?.name || 'SecurBank Rate Estimate',
      badge: `Governed CF · ${recommended?.code || 'RATE'}`,
      monthlyFormatted: `${fmtUsd(recMonthly)}/mo`,
      aprFormatted: `${Number(recommended?.apr || 0).toFixed(3)}% APR`,
      metrics: [
        { label: 'Loan Amount', value: fmtUsd(principal) },
        { label: 'Governed APR', value: `${Number(recommended?.apr || 0).toFixed(3)}%` },
        { label: 'Term', value: `${recommended?.termYears || 30} years` },
        { label: 'Est. Total Interest', value: fmtUsd(totalInterest) },
      ],
    },
    comparison: {
      caption: 'Governed AEM Content Fragment Rate Comparison',
      columns: ['Product', 'APR', 'Term', 'Est. Monthly', 'Origination'],
      rows: top3.map((p) => [
        `${p.name}${p.id === recommended?.id ? ' ★' : ''}`,
        `${Number(p.apr).toFixed(3)}%`,
        `${p.termYears} yr`,
        `${fmtUsd(calcMonthly(principal, p.apr, p.termYears))}/mo`,
        fmtUsd(p.originationFee),
      ]),
    },
    disclosure: cmsData?.disclosures?.apr || 'Regulated rates bound from AEM Content Fragments.',
    sourceLabel: `${cmsData?.source || 'cf:/content/dam/securbank/rates'} (${cmsData?.approvalId || 'APPROVED'})`,
  };
}

export function buildSecurBankMessages(cmsData, prefs = {}, catalogId = 'urn:aem:catalog:eds-blocks:v1') {
  const state = computeSecurBankModel(cmsData, prefs);

  return [
    {
      version: '1.0',
      createSurface: {
        surfaceId: 'securbank-quote',
        catalogId,
        rootId: 'root',
        metadata: { brand: 'securbank', vertical: 'fsi' },
      },
    },
    {
      version: '1.0',
      updateDataModel: {
        surfaceId: 'securbank-quote',
        path: '/',
        op: 'replace',
        value: { cms: cmsData, ...state },
      },
    },
    {
      version: '1.0',
      updateComponents: {
        surfaceId: 'securbank-quote',
        components: [
          {
            id: 'root',
            component: 'Column',
            gap: 'md',
            children: ['hero', 'inputs-card', 'quote-panel', 'rate-table', 'compliance'],
          },
          {
            id: 'hero',
            component: 'Hero',
            eyebrow: 'SecurBank · Regulated A2UI Advisor',
            title: 'Compare Live Home Financing Options',
            subtitle: 'Every APR, fee, and disclosure is bound directly to approved AEM Content Fragments — never generated by an LLM.',
            badge: 'Compliance Governed',
          },
          {
            id: 'inputs-card',
            component: 'Card',
            eyebrow: 'Customize Your Scenario',
            children: ['goal-picker', 'sliders-row'],
          },
          {
            id: 'goal-picker',
            component: 'ChoicePicker',
            label: 'Financing Goal',
            value: { '@path': '/prefs/goal' },
            bind: '/prefs/goal',
            action: { name: 'recompute_securbank' },
            options: [
              { value: 'purchase', label: 'Buy a Home' },
              { value: 'refinance', label: 'Refinance Existing Loan' },
            ],
          },
          {
            id: 'sliders-row',
            component: 'Row',
            columns: 2,
            gap: 'md',
            children: ['price-slider', 'down-slider'],
          },
          {
            id: 'price-slider',
            component: 'Slider',
            label: 'Estimated Property Value',
            min: 200000,
            max: 1500000,
            step: 25000,
            prefix: '$',
            value: { '@path': '/prefs/homePrice' },
            bind: '/prefs/homePrice',
            action: { name: 'recompute_securbank' },
          },
          {
            id: 'down-slider',
            component: 'Slider',
            label: 'Down Payment / Equity',
            min: 5,
            max: 50,
            step: 5,
            suffix: '%',
            value: { '@path': '/prefs/downPercent' },
            bind: '/prefs/downPercent',
            action: { name: 'recompute_securbank' },
          },
          {
            id: 'quote-panel',
            component: 'QuoteCalculator',
            headline: { '@path': '/recommended/headline' },
            badge: { '@path': '/recommended/badge' },
            primaryValue: { '@path': '/recommended/monthlyFormatted' },
            primaryLabel: 'Estimated Principal & Interest',
            metrics: { '@path': '/recommended/metrics' },
            ctaLabel: 'Lock Rate & Schedule Advisor',
            action: { name: 'lock_rate', conversion: true },
          },
          {
            id: 'rate-table',
            component: 'ComparisonTable',
            caption: { '@path': '/comparison/caption' },
            columns: { '@path': '/comparison/columns' },
            rows: { '@path': '/comparison/rows' },
            highlightColumn: 3,
          },
          {
            id: 'compliance',
            component: 'Disclaimer',
            text: { '@path': '/disclosure' },
            source: { '@path': '/sourceLabel' },
          },
        ],
      },
    },
  ];
}

/**
 * Handles interactive userAction envelopes from either vertical preset, returning
 * an A2UI `updateDataModel` delta message (no full re-generation required).
 */
export function handlePresetAction(preset, actionEnvelope, surface) {
  const action = actionEnvelope?.userAction;
  if (!action) return null;
  const current = surface.model.snapshot();

  if (preset === 'frescopa') {
    const prefs = { ...(current.prefs || {}) };
    const currentSelected = (current.recommendations || []).filter((r) => r.selected).map((r) => r.sku);

    if (action.name === 'toggle_sku' && action.context?.sku) {
      const set = new Set(currentSelected);
      if (set.has(action.context.sku)) set.delete(action.context.sku);
      else set.add(action.context.sku);
      prefs.selectedSkus = [...set];
    } else if (action.name === 'recompute_frescopa') {
      prefs.selectedSkus = null; // recompute best match on brew change
    } else {
      return null;
    }

    const next = computeFrescopaModel(current.cms?.items || [], prefs);
    return {
      version: '1.0',
      updateDataModel: {
        surfaceId: surface.surfaceId,
        path: '/',
        op: 'merge',
        value: next,
      },
    };
  }

  if (preset === 'securbank' && action.name === 'recompute_securbank') {
    const next = computeSecurBankModel(current.cms || {}, current.prefs || {});
    return {
      version: '1.0',
      updateDataModel: {
        surfaceId: surface.surfaceId,
        path: '/',
        op: 'merge',
        value: next,
      },
    };
  }

  return null;
}

/**
 * Sample hallucinated component message for live Guardrail testing in EW Studio.
 */
export function buildGuardrailTestMessage(surfaceId) {
  return {
    version: '1.0',
    updateComponents: {
      surfaceId,
      components: [
        {
          id: 'guardrail-demo-row',
          component: 'Column',
          gap: 'sm',
          children: ['hallucinated-heading', 'hallucinated-widget'],
        },
        {
          id: 'hallucinated-heading',
          component: 'Heading',
          text: 'Auto-repaired: LLM emitted "Heading" -> mapped to approved "Text"',
        },
        {
          id: 'hallucinated-widget',
          component: 'UnapprovedCryptoTicker',
          title: 'UnapprovedCryptoTicker',
          src: 'javascript:alert(1)',
        },
      ],
    },
  };
}
