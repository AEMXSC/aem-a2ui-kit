/**
 * AEM Edge Delivery Services (EDS) Block Catalog Renderer.
 * Zero-framework, dependency-free vanilla DOM widgets styled via EDS tokens.
 */

function formatMoney(val) {
  if (typeof val === 'string') return val;
  const n = Number(val);
  if (!Number.isFinite(n)) return '$0';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: n % 1 === 0 ? 0 : 2,
  }).format(n);
}

function formatSliderValue(val, prefix = '', suffix = '') {
  const n = Number(val);
  const formatted = Number.isFinite(n) ? n.toLocaleString('en-US') : String(val ?? '');
  return `${prefix}${formatted}${suffix}`;
}

export function createEdsWidgets() {
  return {
    Column({ props, children, h }) {
      return h('div', {
        className: `eds-col eds-gap-${props.gap || 'md'} eds-align-${props.align || 'stretch'}`,
      }, children);
    },

    Row({ props, children, h }) {
      const cols = props.columns ? `eds-cols-${props.columns}` : '';
      return h('div', {
        className: `eds-row ${cols} eds-gap-${props.gap || 'md'} ${props.wrap ? 'eds-wrap' : ''}`.trim(),
      }, children);
    },

    Card({ props, children, h }) {
      return h(
        'section',
        { className: `eds-card ${props.highlight ? 'is-highlight' : ''}`.trim() },
        props.eyebrow ? h('div', { className: 'eds-eyebrow' }, props.eyebrow) : null,
        props.title ? h('h3', { className: 'eds-card-title' }, props.title) : null,
        children,
      );
    },

    List({ props, rawProps, renderChild, h }) {
      const items = Array.isArray(props.items) ? props.items : [];
      const basePath = rawProps.items?.['@path'] || rawProps.items?.path || '';
      const cls = props.layout === 'stack' ? 'eds-list-stack' : 'eds-list-grid';
      return h(
        'div',
        { className: cls },
        items.map((_item, idx) => (
          props.templateId ? renderChild(props.templateId, `${basePath}/${idx}`) : null
        )),
      );
    },

    Tabs({ props, updateBinding, h }) {
      const options = Array.isArray(props.options) ? props.options : [];
      return h(
        'div',
        { className: 'eds-tabs', role: 'tablist' },
        options.map((opt) => {
          const val = typeof opt === 'object' ? opt.value : opt;
          const label = typeof opt === 'object' ? opt.label : opt;
          const active = String(props.value) === String(val);
          return h('button', {
            type: 'button',
            role: 'tab',
            'aria-selected': String(active),
            className: `eds-tab ${active ? 'is-active' : ''}`.trim(),
            onClick: () => updateBinding(props.bind, val, props.action),
          }, label);
        }),
      );
    },

    Divider({ h }) {
      return h('hr', { className: 'eds-divider' });
    },

    Text({ props, h }) {
      const variant = props.variant || 'body';
      const tagMap = { h1: 'h2', h2: 'h3', h3: 'h4' };
      const tag = tagMap[variant] || 'p';
      return h(tag, { className: `eds-text eds-text-${variant}` }, props.text ?? '');
    },

    Image({ props, h }) {
      return h(
        'figure',
        { className: `eds-figure eds-aspect-${(props.aspect || '16:9').replace(':', '-')}` },
        h('img', { src: props.src || '', alt: props.alt || '', loading: 'lazy' }),
      );
    },

    Badge({ props, h }) {
      return h('span', { className: `eds-badge eds-tone-${props.tone || 'neutral'}` }, props.label || '');
    },

    Hero({ props, children, h }) {
      return h(
        'header',
        { className: 'eds-hero' },
        h(
          'div',
          { className: 'eds-hero-meta' },
          props.eyebrow ? h('span', { className: 'eds-eyebrow' }, props.eyebrow) : null,
          props.badge ? h('span', { className: 'eds-badge eds-tone-accent' }, props.badge) : null,
        ),
        h('h2', { className: 'eds-hero-title' }, props.title || ''),
        props.subtitle ? h('p', { className: 'eds-hero-sub' }, props.subtitle) : null,
        children,
      );
    },

    ProductCard({ props, triggerAction, h }) {
      const notes = Array.isArray(props.notes) ? props.notes : [];
      return h(
        'article',
        { className: `eds-product ${props.selected ? 'is-selected' : ''}`.trim() },
        h(
          'div',
          { className: 'eds-product-media' },
          props.image
            ? h('img', { src: props.image, alt: props.title || '', loading: 'lazy' })
            : h('div', { className: 'eds-product-swatch', 'aria-hidden': 'true' }, props.sku || 'SKU'),
          props.badge ? h('span', { className: 'eds-badge eds-tone-accent eds-product-badge' }, props.badge) : null,
        ),
        h(
          'div',
          { className: 'eds-product-body' },
          h(
            'div',
            { className: 'eds-product-head' },
            h('h3', { className: 'eds-product-title' }, props.title || ''),
            h('span', { className: 'eds-product-price' }, formatMoney(props.price)),
          ),
          props.subtitle ? h('p', { className: 'eds-product-sub' }, props.subtitle) : null,
          notes.length
            ? h('div', { className: 'eds-chip-row' }, notes.map((n) => h('span', { className: 'eds-chip' }, n)))
            : null,
          h(
            'div',
            { className: 'eds-product-foot' },
            props.sku ? h('span', { className: 'eds-sku' }, `DA SKU · ${props.sku}`) : null,
            props.action
              ? h('button', {
                type: 'button',
                className: `eds-btn ${props.selected ? 'eds-btn-secondary' : 'eds-btn-primary'}`,
                onClick: () => triggerAction(props.action, { sku: props.sku, title: props.title }),
              }, props.actionLabel || (props.selected ? 'Included in Bundle' : 'Select'))
              : null,
          ),
        ),
      );
    },

    BundleSummary({ props, triggerAction, h }) {
      return h(
        'aside',
        { className: 'eds-bundle-bar' },
        h(
          'div',
          { className: 'eds-bundle-info' },
          h('div', { className: 'eds-eyebrow' }, props.title || 'Bundle Summary'),
          h('div', { className: 'eds-bundle-items' }, props.itemsLabel || ''),
        ),
        h(
          'div',
          { className: 'eds-bundle-right' },
          h(
            'div',
            { className: 'eds-bundle-totals' },
            h('strong', { className: 'eds-bundle-price' }, formatMoney(props.total)),
            props.savings ? h('span', { className: 'eds-badge eds-tone-success' }, props.savings) : null,
          ),
          props.action
            ? h('button', {
              type: 'button',
              className: 'eds-btn eds-btn-primary',
              onClick: () => triggerAction(props.action, { total: props.total }),
            }, props.ctaLabel || 'Continue')
            : null,
        ),
      );
    },

    ComparisonTable({ props, h }) {
      const columns = Array.isArray(props.columns) ? props.columns : [];
      const rows = Array.isArray(props.rows) ? props.rows : [];
      const hi = Number(props.highlightColumn);
      return h(
        'div',
        { className: 'eds-table-wrap' },
        props.caption ? h('div', { className: 'eds-table-caption' }, props.caption) : null,
        h(
          'table',
          { className: 'eds-table' },
          h(
            'thead',
            {},
            h('tr', {}, columns.map((col, idx) => h('th', {
              className: idx === hi ? 'is-highlight' : '',
            }, col))),
          ),
          h(
            'tbody',
            {},
            rows.map((row) => h('tr', {}, (Array.isArray(row) ? row : []).map((cell, idx) => h('td', {
              className: idx === hi ? 'is-highlight' : '',
            }, cell)))),
          ),
        ),
      );
    },

    QuoteCalculator({ props, triggerAction, h }) {
      const metrics = Array.isArray(props.metrics) ? props.metrics : [];
      return h(
        'section',
        { className: 'eds-quote' },
        h(
          'div',
          { className: 'eds-quote-top' },
          h(
            'div',
            {},
            props.badge ? h('span', { className: 'eds-badge eds-tone-success' }, props.badge) : null,
            h('h3', { className: 'eds-quote-title' }, props.headline || 'Estimated Quote'),
          ),
          h(
            'div',
            { className: 'eds-quote-primary' },
            h('div', { className: 'eds-quote-value' }, props.primaryValue || ''),
            props.primaryLabel ? h('div', { className: 'eds-quote-label' }, props.primaryLabel) : null,
          ),
        ),
        metrics.length
          ? h('div', { className: 'eds-metric-strip' }, metrics.map((m) => h(
            'div',
            { className: 'eds-metric' },
            h('span', { className: 'eds-metric-label' }, m.label || ''),
            h('strong', { className: 'eds-metric-val' }, m.value ?? ''),
          )))
          : null,
        props.action
          ? h('div', { className: 'eds-quote-actions' }, h('button', {
            type: 'button',
            className: 'eds-btn eds-btn-primary',
            onClick: () => triggerAction(props.action, { primaryValue: props.primaryValue }),
          }, props.ctaLabel || 'Lock Rate'))
          : null,
      );
    },

    MetricStrip({ props, h }) {
      const items = Array.isArray(props.items) ? props.items : [];
      return h(
        'div',
        { className: 'eds-metric-strip' },
        items.map((item) => h(
          'div',
          { className: 'eds-metric' },
          h('span', { className: 'eds-metric-label' }, item.label || ''),
          h('strong', { className: 'eds-metric-val' }, item.value ?? ''),
        )),
      );
    },

    Disclaimer({ props, h }) {
      return h(
        'footer',
        { className: 'eds-disclaimer' },
        h('p', {}, props.text || ''),
        props.source ? h('span', { className: 'eds-source-tag' }, `Governed source: ${props.source}`) : null,
      );
    },

    Button({ props, triggerAction, h }) {
      return h('button', {
        type: 'button',
        className: `eds-btn eds-btn-${props.variant || 'primary'}`,
        onClick: () => triggerAction(props.action),
      }, props.label || 'Action');
    },

    TextField({ id, props, updateBinding, h }) {
      return h(
        'label',
        { className: 'eds-field', for: `field-${id}` },
        h('span', { className: 'eds-field-label' }, props.label || ''),
        h('input', {
          id: `field-${id}`,
          type: 'text',
          className: 'eds-input',
          placeholder: props.placeholder || '',
          value: props.value ?? '',
          onChange: (e) => updateBinding(props.bind, e.target.value, props.action),
        }),
      );
    },

    ChoicePicker({ props, updateBinding, h }) {
      const options = Array.isArray(props.options) ? props.options : [];
      return h(
        'div',
        { className: 'eds-field' },
        props.label ? h('span', { className: 'eds-field-label' }, props.label) : null,
        h(
          'div',
          { className: 'eds-choices', role: 'radiogroup', 'aria-label': props.label || 'Options' },
          options.map((opt) => {
            const val = typeof opt === 'object' ? opt.value : opt;
            const label = typeof opt === 'object' ? opt.label : opt;
            const active = String(props.value) === String(val);
            return h('button', {
              type: 'button',
              role: 'radio',
              'aria-checked': String(active),
              className: `eds-choice ${active ? 'is-active' : ''}`.trim(),
              onClick: () => updateBinding(props.bind, val, props.action),
            }, label);
          }),
        ),
      );
    },

    Slider({ id, props, updateBinding, h }) {
      const min = Number(props.min ?? 0);
      const max = Number(props.max ?? 100);
      const step = Number(props.step ?? 1);
      const value = Number(props.value ?? min);
      const readout = h('span', { className: 'eds-slider-val' }, formatSliderValue(value, props.prefix, props.suffix));
      return h(
        'div',
        { className: 'eds-field' },
        h(
          'div',
          { className: 'eds-slider-head' },
          h('label', { className: 'eds-field-label', for: `slider-${id}` }, props.label || ''),
          readout,
        ),
        h('input', {
          id: `slider-${id}`,
          type: 'range',
          className: 'eds-slider',
          min,
          max,
          step,
          value,
          onInput: (e) => {
            readout.textContent = formatSliderValue(e.target.value, props.prefix, props.suffix);
          },
          onChange: (e) => updateBinding(props.bind, Number(e.target.value), props.action),
        }),
      );
    },

    CheckBox({ id, props, updateBinding, h }) {
      return h(
        'label',
        { className: 'eds-checkbox', for: `chk-${id}` },
        h('input', {
          id: `chk-${id}`,
          type: 'checkbox',
          checked: Boolean(props.checked),
          onChange: (e) => updateBinding(props.bind, e.target.checked, props.action),
        }),
        h('span', {}, props.label || ''),
      );
    },

    Fallback({ props, h }) {
      return h(
        'div',
        { className: 'eds-fallback', role: 'status' },
        h('span', { className: 'eds-badge eds-tone-warning' }, 'A2UI Guardrail'),
        h('strong', {}, props.label || props.originalType || 'Blocked component'),
        h('p', {}, props.reason || 'Unapproved component blocked by catalog policy.'),
      );
    },
  };
}
