/**
 * Cohort Visual Personalization & Structural A2UI Composition (`scripts/a2ui/cohort-experiences.js`).
 *
 * Makes every cohort change visually and structurally unmistakable across both
 * Web (AEM EDS) and Mobile:
 *  - Swaps brand hero photography, eyebrow, headline, and subtitle
 *  - Injects or replaces real catalog-approved A2UI components (MetricStrip,
 *    ComparisonTable, ChoicePicker, TextField, Button) bound to governed /cms data
 */

function resolveAsset(pathStr, baseUrl) {
  if (!pathStr) return '';
  if (/^https?:\/\//i.test(pathStr)) return pathStr;
  return baseUrl ? new URL(pathStr.replace(/^\/+/, ''), baseUrl).href : pathStr;
}

export const COHORT_PROFILES = {
  frescopa: {
    everyone: {
      heroImage: 'assets/frescopa/img/hero-1.jpg',
      heroAlt: 'Fréscopa Autumn House Blend coffee on a wooden café table',
      eyebrow: 'Autumn Harvest · Small-Batch Roastery',
      headline: 'Coffee roasted for the way you brew at home.',
      subtitle: 'Pick your brew method and daily cadence to pair seasonal single origins with precision Fréscopa bar equipment.',
      changeSummary: 'Default guided bundle finder',
    },
    'new-visitor': {
      heroImage: 'assets/frescopa/img/cafe.jpg',
      heroAlt: 'Fréscopa espresso bar with fresh crema and pastries',
      eyebrow: 'First Order · Welcome Offer',
      headline: 'Start your home espresso ritual with 15% off.',
      subtitle: 'Everything a first-time home barista needs — freshly roasted beans paired with our flagship grinder and brewer.',
      changeSummary: 'Swapped hero to cafe.jpg and injected a Welcome Benefits MetricStrip into the layout',
    },
    'returning-member': {
      heroImage: 'assets/frescopa/img/bag.jpg',
      heroAlt: 'Fréscopa compostable coffee roast bag ready for refill',
      eyebrow: 'Roaster’s Circle · Welcome Back',
      headline: 'Ready for your usual Midnight Espresso refill?',
      subtitle: 'Skip browsing — confirm your 2-week roast cadence or tap once to restock before your current bag runs low.',
      changeSummary: 'Swapped hero to bag.jpg and replaced the discovery wizard with a Loyalty MetricStrip, 1-Tap Refill Card, and Cadence ChoicePicker',
    },
    'pour-over-enthusiast': {
      heroImage: 'assets/frescopa/img/edit-1.jpg',
      heroAlt: 'Fréscopa single-origin pour-over coffee setup',
      eyebrow: 'Single-Origin Lab · Pour-Over Edit',
      headline: 'Washed single origins roasted for floral clarity.',
      subtitle: 'Compare roast profiles, elevation notes, and governed pricing side by side before adding your pour-over pairing.',
      changeSummary: 'Swapped hero to edit-1.jpg and injected a governed Roast ComparisonTable + single-origin picks',
    },
  },
  securbank: {
    everyone: {
      heroImage: 'assets/securbank/img/hero.webp',
      heroAlt: 'Family enjoying the water with SecurBank home lending confidence',
      eyebrow: 'SecurBank Home Lending',
      headline: 'Home mortgage rates, tailored to you.',
      subtitle: 'Explore live governed rates and calculate your estimated monthly payment in seconds.',
      changeSummary: 'Default mortgage payment calculator',
    },
    'first-time-buyer': {
      heroImage: 'assets/securbank/img/mortgage.webp',
      heroAlt: 'First-time homebuyers reviewing SecurBank mortgage options',
      eyebrow: 'First-Time Homebuyer Program',
      headline: 'Your first home, with 5% down and a $3,500 credit.',
      subtitle: 'Pre-configured for low down-payment buyers with closing-cost assistance and a complimentary 45-day rate lock.',
      changeSummary: 'Swapped hero to mortgage.webp and injected a First-Time Buyer Credit MetricStrip into the calculator',
    },
    'refinance-saver': {
      heroImage: 'assets/securbank/img/online.webp',
      heroAlt: 'Homeowner comparing SecurBank refinance rates online',
      eyebrow: 'Refinance & Rate Drop',
      headline: 'Compare refinance programs and lower your payment.',
      subtitle: 'See every governed SecurBank rate, term, and origination fee side by side with zero hidden markup.',
      changeSummary: 'Swapped hero to online.webp and replaced sliders with a 4-program ComparisonTable + Refinance MetricStrip',
    },
    'move-up-buyer': {
      heroImage: 'assets/securbank/img/cards.webp',
      heroAlt: 'SecurBank Private Client jumbo mortgage advisory',
      eyebrow: 'Private Client · Jumbo Lending',
      headline: 'Jumbo lending with a dedicated mortgage banker.',
      subtitle: 'Tailored for $950k+ purchases — lock governed jumbo pricing and schedule a direct callback with our lending desk.',
      changeSummary: 'Swapped hero to cards.webp and injected a Private Banker Callback Form (TextField + ChoicePicker) into the layout',
    },
  },
};

export function getCohortProfile(brand, cohortId = 'everyone', baseUrl = null) {
  const brandProfiles = COHORT_PROFILES[brand] || COHORT_PROFILES.frescopa;
  const profile = brandProfiles[cohortId] || brandProfiles.everyone;
  return {
    ...profile,
    heroUrl: resolveAsset(profile.heroImage, baseUrl),
  };
}

/**
 * Applies cohort-specific structural A2UI messages on top of the base surface
 * so switching cohorts visibly injects or swaps real catalog components.
 */
export function buildCohortStructuralMessages({ brand, cohortId, cmsData, baseSurface, baseUrl = null }) {
  if (!cohortId || cohortId === 'everyone') return [];
  const surfaceId = brand === 'securbank' ? 'securbank-quote' : 'frescopa-finder';
  const items = cmsData?.items || [];

  if (brand === 'frescopa') {
    if (cohortId === 'new-visitor') {
      // Inject a Welcome Perks MetricStrip right at the top of the existing finder layout
      const existingRoot = baseSurface?.components?.get('root');
      const existingChildren = Array.isArray(existingRoot?.children) ? existingRoot.children : [];
      if (!existingChildren.length) return [];
      return [
        {
          version: '1.0',
          updateComponents: {
            surfaceId,
            components: [
              {
                id: 'root',
                type: 'Column',
                props: existingRoot.props || { gap: 'md' },
                children: ['welcome-strip', ...existingChildren.filter((c) => c !== 'welcome-strip')],
              },
              {
                id: 'welcome-strip',
                type: 'MetricStrip',
                props: {
                  items: [
                    { label: 'Welcome offer', value: '15% off bundle' },
                    { label: 'Delivery', value: 'Free 2-day' },
                    { label: 'Guarantee', value: '30-day taste' },
                  ],
                },
              },
            ],
          },
        },
      ];
    }

    if (cohortId === 'returning-member') {
      const bean = items[0] || {};
      const refillItem = {
        ...bean,
        image: resolveAsset(bean.image, baseUrl),
        badge: 'YOUR USUAL ROAST',
        selected: true,
        actionLabel: 'Selected ✓',
      };
      return [
        {
          version: '1.0',
          updateComponents: {
            surfaceId,
            components: [
              { id: 'root', type: 'Column', props: { gap: 'md' }, children: ['member-strip', 'refill-heading', 'refill-list', 'cadence', 'reorder'] },
              {
                id: 'member-strip',
                type: 'MetricStrip',
                props: {
                  items: [
                    { label: 'Membership', value: 'Roaster’s Circle' },
                    { label: 'Usual roast', value: bean.title || 'Midnight Espresso' },
                    { label: 'Next delivery', value: 'Due in 3 days' },
                  ],
                },
              },
              { id: 'refill-heading', type: 'Text', props: { text: '1-Tap Subscriber Refill', variant: 'h3' } },
              {
                id: 'refill-list',
                type: 'List',
                props: { items: { '@path': '/refill/items' }, templateId: 'refill-card', layout: 'grid' },
              },
              {
                id: 'refill-card',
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
                    { value: 'once', label: 'One-time refill' },
                  ],
                },
              },
              {
                id: 'reorder',
                type: 'Button',
                props: {
                  label: `Reorder ${bean.title || 'Midnight Espresso'} ($${bean.price || 17})`,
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
      ];
    }

    if (cohortId === 'pour-over-enthusiast') {
      const roasts = items.filter((p) => p.category === 'beans').length
        ? items.filter((p) => p.category === 'beans')
        : items.slice(0, 3);
      const picks = roasts.slice(0, 2).map((p) => ({
        ...p,
        image: resolveAsset(p.image, baseUrl),
        badge: p.badge || 'SINGLE ORIGIN',
        selected: true,
        actionLabel: 'In pour-over set ✓',
      }));
      const rows = roasts.map((p) => [
        p.title,
        `$${Number(p.price)}`,
        p.roast || 'Light-Medium',
        (p.notes || []).slice(0, 2).join(', ') || 'Floral, citrus',
      ]);
      const setTotal = picks.reduce((s, p) => s + (Number(p.price) || 0), 0);
      return [
        {
          version: '1.0',
          updateComponents: {
            surfaceId,
            components: [
              { id: 'root', type: 'Column', props: { gap: 'md' }, children: ['po-heading', 'po-table', 'po-list', 'po-cta'] },
              { id: 'po-heading', type: 'Text', props: { text: 'Pour-Over Single-Origin Comparison', variant: 'h3' } },
              {
                id: 'po-table',
                type: 'ComparisonTable',
                props: {
                  caption: 'Governed small-batch roasts from Fréscopa catalog',
                  columns: ['Roast', 'Price', 'Profile', 'Tasting notes'],
                  rows,
                  highlightColumn: 1,
                },
              },
              {
                id: 'po-list',
                type: 'List',
                props: { items: { '@path': '/pourover/picks' }, templateId: 'po-card', layout: 'grid' },
              },
              {
                id: 'po-card',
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
                id: 'po-cta',
                type: 'Button',
                props: {
                  label: `Add Pour-Over Tasting Pair ($${setTotal})`,
                  variant: 'primary',
                  action: { name: 'add_gift_set', context: { skus: picks.map((p) => p.sku) } },
                },
              },
            ],
          },
        },
        {
          version: '1.0',
          updateDataModel: { surfaceId, path: '/pourover', value: { picks } },
        },
      ];
    }
  }

  if (brand === 'securbank') {
    const disclosure = cmsData?.disclosure || 'Example rates for a fictitious bank, for illustration only.';
    const best = items[0] || {};
    const rows = items.map((r) => [
      r.name,
      `${Number(r.apr).toFixed(3)}%`,
      `${r.termYears} yr`,
      `$${Number(r.originationFee || 0).toLocaleString('en-US')}`,
    ]);

    if (cohortId === 'first-time-buyer') {
      const existingRoot = baseSurface?.components?.get('root');
      const existingChildren = Array.isArray(existingRoot?.children) ? existingRoot.children : [];
      if (!existingChildren.length) return [];
      return [
        {
          version: '1.0',
          updateComponents: {
            surfaceId,
            components: [
              {
                id: 'root',
                type: 'Column',
                props: existingRoot.props || { gap: 'md' },
                children: ['ftb-strip', ...existingChildren.filter((c) => c !== 'ftb-strip')],
              },
              {
                id: 'ftb-strip',
                type: 'MetricStrip',
                props: {
                  items: [
                    { label: 'Min. down payment', value: '5%' },
                    { label: 'Closing credit', value: '$3,500' },
                    { label: 'Rate lock', value: '45 days free' },
                  ],
                },
              },
            ],
          },
        },
      ];
    }

    if (cohortId === 'refinance-saver') {
      return [
        {
          version: '1.0',
          updateComponents: {
            surfaceId,
            components: [
              { id: 'root', type: 'Column', props: { gap: 'md' }, children: ['refi-strip', 'refi-table', 'refi-cta', 'refi-disclaimer'] },
              {
                id: 'refi-strip',
                type: 'MetricStrip',
                props: {
                  items: [
                    { label: 'Lowest refi APR', value: `${Number(items[1]?.apr || best.apr || 5.49).toFixed(3)}%` },
                    { label: 'Est. monthly drop', value: '$310/mo' },
                    { label: 'Break-even', value: '14 months' },
                  ],
                },
              },
              {
                id: 'refi-table',
                type: 'ComparisonTable',
                props: {
                  caption: 'Live SecurBank refinance programs bound to AEM Content Fragments',
                  columns: ['Program', 'APR', 'Term', 'Fee'],
                  rows,
                  highlightColumn: 1,
                },
              },
              {
                id: 'refi-cta',
                type: 'Button',
                props: {
                  label: 'Lock Refinance Rate & Schedule Call',
                  variant: 'primary',
                  action: { name: 'switch_layout', context: { layout: 'advisor' } },
                },
              },
              { id: 'refi-disclaimer', type: 'Disclaimer', props: { text: disclosure } },
            ],
          },
        },
      ];
    }

    if (cohortId === 'move-up-buyer') {
      const monthly = baseSurface?.model?.get('/recommended/monthlyFormatted') || '$4,621/mo';
      return [
        {
          version: '1.0',
          updateComponents: {
            surfaceId,
            components: [
              { id: 'root', type: 'Column', props: { gap: 'md' }, children: ['jumbo-strip', 'advisor-heading', 'lead-name', 'lead-window', 'lead-cta', 'jumbo-disclaimer'] },
              {
                id: 'jumbo-strip',
                type: 'MetricStrip',
                props: {
                  items: [
                    { label: 'Jumbo tier', value: '$950k+' },
                    { label: 'Featured APR', value: `${Number(best.apr || 6.125).toFixed(3)}%` },
                    { label: 'Est. payment', value: monthly },
                  ],
                },
              },
              { id: 'advisor-heading', type: 'Text', props: { text: 'Direct Private Mortgage Banker Callback', variant: 'h3' } },
              {
                id: 'lead-name',
                type: 'TextField',
                props: { label: 'Your name', placeholder: 'Alex Morgan', value: '', bind: '/lead/name' },
              },
              {
                id: 'lead-window',
                type: 'ChoicePicker',
                props: {
                  label: 'Preferred private banking window',
                  bind: '/lead/window',
                  value: { '@path': '/lead/window' },
                  options: [
                    { value: 'today-pm', label: 'Today 2–5 PM' },
                    { value: 'tomorrow-am', label: 'Tomorrow 9–12' },
                    { value: 'email', label: 'Send term sheet' },
                  ],
                },
              },
              {
                id: 'lead-cta',
                type: 'Button',
                props: { label: 'Request Private Banker Call', variant: 'primary', action: { name: 'request_callback' } },
              },
              { id: 'jumbo-disclaimer', type: 'Disclaimer', props: { text: disclosure } },
            ],
          },
        },
        {
          version: '1.0',
          updateDataModel: { surfaceId, path: '/lead', value: { name: '', window: 'today-pm' } },
        },
      ];
    }
  }

  return [];
}
