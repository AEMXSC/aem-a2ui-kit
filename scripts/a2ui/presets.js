/**
 * Flagship vertical A2UI v1.0 presets:
 *  1. Fréscopa (Commerce): Guided Coffee & Equipment Finder + Bundle Builder
 *  2. SecurBank (FSI): Real SecurBank 2026 Floating Mortgage Calculator + Rate Comparison
 *
 * Customer-facing copy stays 100% authentic to each brand (zero AI/LLM jargon).
 * All prices, SKUs, APRs, fees, and disclosures bind via @path JSON Pointers to /cms.
 */

const KIT_BASE = new URL('../../', import.meta.url);

function resolveAssetUrl(src) {
  if (!src || typeof src !== 'string') return '';
  if (/^(https?:|\/|data:)/i.test(src)) return src;
  return new URL(src, KIT_BASE).href;
}

export const COHORTS = {
  frescopa: [
    { id: 'everyone', label: 'Everyone (Default)', rule: 'All visitors', prefs: { brew: 'espresso', cups: 3 } },
    { id: 'new-visitor', label: 'New Visitor', rule: 'First visit · starter bundle', prefs: { brew: 'espresso', cups: 2 } },
    { id: 'returning-member', label: 'Returning Member', rule: 'Repeat buyer · 2× roast refill', prefs: { brew: 'pourover', cups: 5 } },
    { id: 'pour-over', label: 'Pour-Over Enthusiast', rule: 'Brew-guide arrival', prefs: { brew: 'pourover', cups: 3 } },
  ],
  securbank: [
    { id: 'everyone', label: 'Everyone (Default)', rule: 'All visitors', prefs: { goal: 'purchase', homePrice: 550000, downPercent: 20 } },
    { id: 'first-time-buyer', label: 'First-Time Buyer', rule: 'Search: first home · 5% down', prefs: { goal: 'purchase', homePrice: 425000, downPercent: 5 } },
    { id: 'refinance-saver', label: 'Refinance Saver', rule: 'Existing homeowner · 15-yr focus', prefs: { goal: 'refinance', homePrice: 650000, downPercent: 30 } },
    { id: 'move-up-buyer', label: 'Move-Up Buyer', rule: 'High-equity upgrade', prefs: { goal: 'purchase', homePrice: 875000, downPercent: 25 } },
  ],
};

export function getCohortPrefs(preset, cohortId) {
  const list = COHORTS[preset] || [];
  const match = list.find((c) => c.id === cohortId) || list[0];
  return match ? { cohort: match.id, ...match.prefs } : { cohort: 'everyone' };
}

function getSupplyTier(cups) {
  const n = Math.max(1, Math.min(6, Math.round(Number(cups) || 3)));
  if (n <= 1) return { cups: 1, bags: 1, tier: 'solo', tierLabel: 'Solo brewer', discountRate: 0.15 };
  if (n === 2) return { cups: 2, bags: 2, tier: 'solo', tierLabel: 'Daily duo', discountRate: 0.15 };
  if (n === 3) return { cups: 3, bags: 2, tier: 'daily', tierLabel: 'Daily ritual', discountRate: 0.15 };
  if (n === 4) return { cups: 4, bags: 3, tier: 'cadence', tierLabel: 'Busy kitchen', discountRate: 0.18 };
  if (n === 5) return { cups: 5, bags: 4, tier: 'studio', tierLabel: 'Household & Studio', discountRate: 0.20 };
  return { cups: 6, bags: 5, tier: 'studio', tierLabel: 'Home Office & Studio', discountRate: 0.20 };
}

function buildFrescopaComponents(cups) {
  const { tier, discountRate, bags } = getSupplyTier(cups);
  const pct = Math.round(discountRate * 100);
  const rootChildren = tier === 'cadence' || tier === 'studio'
    ? ['controls-bar', 'supply-strip', 'cadence-card', 'results-list', 'bundle-bar']
    : ['controls-bar', 'supply-strip', 'results-list', 'bundle-bar'];

  const components = [
    {
      id: 'root',
      component: 'Column',
      gap: 'lg',
      children: rootChildren,
    },
    {
      id: 'controls-bar',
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
      action: { name: 'recompute_frescopa', context: { trigger: 'brew' } },
      options: [
        { value: 'espresso', label: 'Espresso' },
        { value: 'pourover', label: 'Pour-Over' },
        { value: 'drip', label: 'Drip' },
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
      suffix: ' cups / day',
      value: { '@path': '/prefs/cups' },
      bind: '/prefs/cups',
      action: { name: 'recompute_frescopa', context: { trigger: 'cups' } },
    },
    {
      id: 'supply-strip',
      component: 'MetricStrip',
      items: { '@path': '/supplyMetrics' },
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
      title: 'Your Fréscopa bundle',
      itemsLabel: { '@path': '/bundle/itemsLabel' },
      total: { '@path': '/bundle/total' },
      savings: { '@path': '/bundle/savings' },
      ctaLabel: 'Add bundle to bag',
      action: { name: 'checkout_bundle', conversion: true },
    },
  ];

  if (tier === 'cadence') {
    components.push(
      {
        id: 'cadence-card',
        component: 'Card',
        eyebrow: `High-frequency tier unlocked · ${pct}% bundle savings`,
        title: `Recurring roast delivery (${bags} bags / month)`,
        highlight: true,
        children: ['cadence-picker'],
      },
      {
        id: 'cadence-picker',
        component: 'ChoicePicker',
        label: 'Delivery cadence',
        value: { '@path': '/prefs/cadence' },
        bind: '/prefs/cadence',
        action: { name: 'recompute_frescopa', context: { trigger: 'cadence' } },
        options: [
          { value: 'biweekly', label: 'Every 2 weeks' },
          { value: 'monthly', label: 'Monthly' },
        ],
      },
    );
  } else if (tier === 'studio') {
    components.push(
      {
        id: 'cadence-card',
        component: 'Card',
        eyebrow: `Volume tier unlocked · ${pct}% bundle savings`,
        title: `Studio & home office supply (${bags} bags / month)`,
        highlight: true,
        children: ['cadence-row'],
      },
      {
        id: 'cadence-row',
        component: 'Row',
        columns: 2,
        gap: 'md',
        children: ['cadence-picker', 'office-label'],
      },
      {
        id: 'cadence-picker',
        component: 'ChoicePicker',
        label: 'Delivery cadence',
        value: { '@path': '/prefs/cadence' },
        bind: '/prefs/cadence',
        action: { name: 'recompute_frescopa', context: { trigger: 'cadence' } },
        options: [
          { value: 'biweekly', label: 'Every 2 weeks' },
          { value: 'monthly', label: 'Monthly' },
          { value: 'office', label: 'Office auto-ship' },
        ],
      },
      {
        id: 'office-label',
        component: 'TextField',
        label: 'Office or kitchen label',
        placeholder: 'e.g. Edmonton Studio Kitchen',
        value: { '@path': '/prefs/officeLabel' },
        bind: '/prefs/officeLabel',
      },
    );
  }

  return components;
}

function computeFrescopaModel(cmsItems, prefs = {}) {
  const cohort = prefs.cohort || 'everyone';
  const brew = prefs.brew || 'espresso';
  const supply = getSupplyTier(prefs.cups ?? 3);
  const { cups, bags: bagMultiplier, tier, tierLabel, discountRate } = supply;
  const cadence = prefs.cadence || (tier === 'studio' ? 'office' : 'biweekly');
  const officeLabel = prefs.officeLabel || '';
  const selectedSkus = Array.isArray(prefs.selectedSkus) ? prefs.selectedSkus : null;

  const beans = cmsItems.filter((p) => p.category === 'beans');
  const gear = cmsItems.filter((p) => p.category === 'gear');

  const rankedBeans = [...beans].sort((a, b) => (b.brew === brew ? 1 : 0) - (a.brew === brew ? 1 : 0));
  const topBean = rankedBeans[0] || beans[0];
  const recommendedGear = gear.find((g) => g.brew === brew) || gear[0];
  const altBean = rankedBeans[1] || beans[1];

  const featured = [topBean, recommendedGear, altBean].filter(Boolean);
  const activeSet = new Set(selectedSkus || [topBean?.sku, recommendedGear?.sku].filter(Boolean));

  const recommendations = featured.map((item) => {
    const selected = activeSet.has(item.sku);
    return {
      ...item,
      image: resolveAssetUrl(item.image),
      selected,
      actionLabel: selected ? 'In bundle ✓' : 'Add to cart →',
      action: { name: 'toggle_sku', context: { sku: item.sku } },
    };
  });

  const selectedItems = recommendations.filter((i) => i.selected);
  const rawTotal = selectedItems.reduce((sum, item) => (
    sum + (item.category === 'beans' ? item.price * bagMultiplier : item.price)
  ), 0);
  const hasBundleDiscount = selectedItems.length >= 2 || tier === 'studio';
  const discountPct = Math.round(discountRate * 100);
  const discount = hasBundleDiscount ? Math.round(rawTotal * discountRate) : 0;
  const finalTotal = Math.max(0, rawTotal - discount);

  const primaryBeanPrice = Number(selectedItems.find((i) => i.category === 'beans')?.price ?? topBean?.price ?? 17);
  const effectiveBeanCost = primaryBeanPrice * bagMultiplier * (hasBundleDiscount ? (1 - discountRate) : 1);
  const costPerCup = `$${(effectiveBeanCost / (cups * 30)).toFixed(2)}`;
  const grams = (bagMultiplier * 340).toLocaleString('en-US');
  const cadenceLabel = cadence === 'office' ? 'Office auto-ship' : (cadence === 'monthly' ? 'Monthly' : 'Every 2 weeks');

  const supplyMetrics = [
    { label: 'Monthly supply', value: `${bagMultiplier} bag${bagMultiplier > 1 ? 's' : ''} (${grams}g)` },
    { label: 'Est. cost per cup', value: `${costPerCup} / cup` },
    { label: 'Bundle tier', value: `${discountPct}% off · ${tierLabel}` },
  ];

  const supplySummary = tier === 'studio'
    ? `A2UI composed Studio & Home Office layout (${cups} cups/day · injected Delivery Cadence + Office Label · ${discountPct}% volume tier from /cms)`
    : tier === 'cadence'
      ? `A2UI injected Recurring Roast Cadence card (${cups} cups/day · ${bagMultiplier} bags/mo · ${discountPct}% tier from /cms)`
      : `Updated governed supply to ${bagMultiplier} bag${bagMultiplier > 1 ? 's' : ''}/mo (${costPerCup}/cup from /cms catalog)`;

  return {
    brand: 'frescopa',
    cohort,
    prefs: { cohort, brew, cups, bagMultiplier, tier, cadence, officeLabel },
    supplyTier: tier,
    supplyMetrics,
    supplySummary,
    recommendations,
    bundle: {
      count: selectedItems.length,
      itemsLabel: selectedItems.length
        ? `${selectedItems.map((i) => i.title).join(' + ')} · ${bagMultiplier}× bags (${cadenceLabel})`
        : 'Select coffee or equipment above to build your bundle',
      total: finalTotal,
      savings: discount > 0 ? `Save $${discount} (${discountPct}%)` : `Bundle 2+ items to save ${discountPct}%`,
    },
    sourceLabel: 'da:/content/frescopa/products.json',
    disclosure: 'Roasted to order in small batches. Free shipping on bundles over $75.',
  };
}

export function buildFrescopaMessages(cmsData, prefs = {}, catalogId = 'urn:aem:catalog:eds-blocks:v1') {
  const cmsItems = cmsData?.items || [];
  const mergedPrefs = prefs.cohort ? { ...getCohortPrefs('frescopa', prefs.cohort), ...prefs } : prefs;
  const state = computeFrescopaModel(cmsItems, mergedPrefs);
  if (cmsData?.source) state.sourceLabel = cmsData.source;

  return [
    {
      version: '1.0',
      createSurface: {
        surfaceId: 'frescopa-finder',
        catalogId,
        rootId: 'root',
        metadata: { brand: 'frescopa', vertical: 'commerce', cohort: state.cohort },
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
        components: buildFrescopaComponents(state.prefs.cups),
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
  const cohort = prefs.cohort || 'everyone';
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
    cohort,
    prefs: { cohort, goal, homePrice, downPercent, principal },
    recommended: {
      headline: recommended?.name || '30-Year Fixed Advantage',
      badge: `${Number(recommended?.apr || 0).toFixed(3)}% APR`,
      monthlyFormatted: `${fmtUsd(recMonthly)}/mo`,
      aprFormatted: `${Number(recommended?.apr || 0).toFixed(3)}% APR`,
      metrics: [
        { label: 'Loan amount', value: fmtUsd(principal) },
        { label: 'Term', value: `${recommended?.termYears || 30} years` },
        { label: 'Origination fee', value: fmtUsd(recommended?.originationFee || 0) },
        { label: 'Est. total interest', value: fmtUsd(totalInterest) },
      ],
    },
    comparison: {
      caption: 'Compare mortgage rates',
      columns: ['Mortgage', 'APR', 'Term', 'Est. monthly', 'Fee'],
      rows: top3.map((p) => [
        p.name,
        `${Number(p.apr).toFixed(3)}%`,
        `${p.termYears} yr`,
        `${fmtUsd(calcMonthly(principal, p.apr, p.termYears))}/mo`,
        fmtUsd(p.originationFee),
      ]),
    },
    disclosure: 'Example rates for a fictitious bank, for illustration only. Excludes property taxes and insurance.',
    sourceLabel: `${cmsData?.source || 'cf:/content/dam/securbank/rates'} (${cmsData?.approvalId || 'SB-RATE-2026-Q4'})`,
  };
}

/**
 * SecurBank calculator surface — mirrors markszulc/securbank26's `.calc` card:
 * segmented pill tabs, rate line with soft-mint APR chip, clean sliders,
 * dashed result rows, full-width Confident Teal CTA, and subtle legal note.
 */
export function buildSecurBankMessages(cmsData, prefs = {}, catalogId = 'urn:aem:catalog:eds-blocks:v1') {
  const mergedPrefs = prefs.cohort ? { ...getCohortPrefs('securbank', prefs.cohort), ...prefs } : prefs;
  const state = computeSecurBankModel(cmsData, mergedPrefs);

  return [
    {
      version: '1.0',
      createSurface: {
        surfaceId: 'securbank-quote',
        catalogId,
        rootId: 'root',
        metadata: { brand: 'securbank', vertical: 'fsi', cohort: state.cohort },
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
            children: ['goal-tabs', 'price-slider', 'down-slider', 'quote-panel', 'compliance'],
          },
          {
            id: 'goal-tabs',
            component: 'Tabs',
            value: { '@path': '/prefs/goal' },
            bind: '/prefs/goal',
            action: { name: 'recompute_securbank' },
            options: [
              { value: 'purchase', label: 'Buy a home' },
              { value: 'refinance', label: 'Refinance' },
            ],
          },
          {
            id: 'price-slider',
            component: 'Slider',
            label: 'Property value',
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
            label: 'Down payment',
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
            primaryLabel: 'Est. monthly payment',
            metrics: { '@path': '/recommended/metrics' },
            ctaLabel: 'Get a mortgage offer',
            action: { name: 'lock_rate', conversion: true },
          },
          {
            id: 'compliance',
            component: 'Disclaimer',
            text: { '@path': '/disclosure' },
          },
        ],
      },
    },
  ];
}

export function handlePresetAction(preset, actionEnvelope, surface) {
  const action = actionEnvelope?.userAction;
  if (!action) return null;
  const current = surface.model.snapshot();

  if (preset === 'frescopa') {
    const prefs = { ...(current.prefs || {}) };
    const prevTier = current.supplyTier || getSupplyTier(prefs.cups ?? 3).tier;
    const currentSelected = (current.recommendations || []).filter((r) => r.selected).map((r) => r.sku);

    if (action.name === 'toggle_sku' && action.context?.sku) {
      const set = new Set(currentSelected);
      if (set.has(action.context.sku)) set.delete(action.context.sku);
      else set.add(action.context.sku);
      prefs.selectedSkus = [...set];
    } else if (action.name === 'recompute_frescopa') {
      const trigger = action.context?.trigger || 'brew';
      if (trigger === 'brew') {
        prefs.selectedSkus = null;
      } else {
        prefs.selectedSkus = currentSelected;
      }
    } else {
      return null;
    }

    const next = computeFrescopaModel(current.cms?.items || [], prefs);
    const dataMsg = {
      version: '1.0',
      updateDataModel: {
        surfaceId: surface.surfaceId,
        path: '/',
        op: 'merge',
        value: next,
      },
    };

    if (action.name === 'recompute_frescopa' && (action.context?.trigger === 'cups' || next.supplyTier !== prevTier)) {
      return [
        dataMsg,
        {
          version: '1.0',
          updateComponents: {
            surfaceId: surface.surfaceId,
            components: buildFrescopaComponents(next.prefs.cups),
          },
        },
      ];
    }

    return dataMsg;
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
