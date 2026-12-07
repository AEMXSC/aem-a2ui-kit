/**
 * Adobe Spectrum 2 A2UI Catalog Renderer.
 * Designed for Experience Workspace side panels, author previews, and Adobe internal apps.
 * Consumes Spectrum 2 CSS tokens (--s2-*) from da.live/nx2 with standalone S2 fallback.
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

export function createSpectrumWidgets() {
  return {
    Column({ props, children, h }) {
      return h('div', { className: `s2-col s2-gap-${props.gap || 'md'}` }, children);
    },

    Row({ props, children, h }) {
      const cols = props.columns ? `s2-cols-${props.columns}` : '';
      return h('div', { className: `s2-row ${cols} s2-gap-${props.gap || 'md'}`.trim() }, children);
    },

    Card({ props, children, h }) {
      return h(
        'section',
        { className: `s2-card ${props.highlight ? 'is-selected' : ''}`.trim() },
        props.eyebrow ? h('div', { className: 's2-eyebrow' }, props.eyebrow) : null,
        props.title ? h('h3', { className: 's2-heading-s' }, props.title) : null,
        children,
      );
    },

    List({ props, rawProps, renderChild, h }) {
      const items = Array.isArray(props.items) ? props.items : [];
      const basePath = rawProps.items?.['@path'] || rawProps.items?.path || '';
      return h(
        'div',
        { className: props.layout === 'stack' ? 's2-col s2-gap-sm' : 's2-grid' },
        items.map((_item, idx) => (
          props.templateId ? renderChild(props.templateId, `${basePath}/${idx}`) : null
        )),
      );
    },

    Tabs({ props, updateBinding, h }) {
      const options = Array.isArray(props.options) ? props.options : [];
      return h(
        'div',
        { className: 's2-tabs', role: 'tablist' },
        options.map((opt) => {
          const val = typeof opt === 'object' ? opt.value : opt;
          const label = typeof opt === 'object' ? opt.label : opt;
          const active = String(props.value) === String(val);
          return h('button', {
            type: 'button',
            role: 'tab',
            'aria-selected': String(active),
            className: `s2-tab ${active ? 'is-selected' : ''}`.trim(),
            onClick: () => updateBinding(props.bind, val, props.action),
          }, label);
        }),
      );
    },

    Divider({ h }) {
      return h('hr', { className: 's2-divider' });
    },

    Text({ props, h }) {
      const variant = props.variant || 'body';
      return h('p', { className: `s2-text s2-text-${variant}` }, props.text ?? '');
    },

    Image({ props, h }) {
      return h('img', { className: 's2-img', src: props.src || '', alt: props.alt || '', loading: 'lazy' });
    },

    Badge({ props, h }) {
      return h('span', { className: `s2-badge s2-badge-${props.tone || 'neutral'}` }, props.label || '');
    },

    Hero({ props, children, h }) {
      return h(
        'header',
        { className: 's2-hero' },
        h(
          'div',
          { className: 's2-hero-top' },
          props.eyebrow ? h('span', { className: 's2-eyebrow' }, props.eyebrow) : null,
          props.badge ? h('span', { className: 's2-badge s2-badge-accent' }, props.badge) : null,
        ),
        h('h2', { className: 's2-heading-l' }, props.title || ''),
        props.subtitle ? h('p', { className: 's2-body-muted' }, props.subtitle) : null,
        children,
      );
    },

    ProductCard({ props, triggerAction, h }) {
      const notes = Array.isArray(props.notes) ? props.notes : [];
      return h(
        'article',
        { className: `s2-card s2-product ${props.selected ? 'is-selected' : ''}`.trim() },
        h(
          'div',
          { className: 's2-product-head' },
          h(
            'div',
            {},
            props.badge ? h('span', { className: 's2-badge s2-badge-accent' }, props.badge) : null,
            h('h3', { className: 's2-heading-s' }, props.title || ''),
          ),
          h('strong', { className: 's2-price' }, formatMoney(props.price)),
        ),
        props.subtitle ? h('p', { className: 's2-body-muted' }, props.subtitle) : null,
        notes.length
          ? h('div', { className: 's2-tags' }, notes.map((n) => h('span', { className: 's2-tag' }, n)))
          : null,
        h(
          'div',
          { className: 's2-product-foot' },
          props.sku ? h('code', { className: 's2-code' }, props.sku) : null,
          props.action
            ? h('button', {
              type: 'button',
              className: `s2-btn ${props.selected ? 's2-btn-secondary' : 's2-btn-accent'}`,
              onClick: () => triggerAction(props.action, { sku: props.sku, title: props.title }),
            }, props.actionLabel || (props.selected ? 'Selected' : 'Select'))
            : null,
        ),
      );
    },

    BundleSummary({ props, triggerAction, h }) {
      return h(
        'aside',
        { className: 's2-action-bar' },
        h(
          'div',
          {},
          h('div', { className: 's2-eyebrow' }, props.title || 'Summary'),
          h('div', { className: 's2-body-muted' }, props.itemsLabel || ''),
        ),
        h(
          'div',
          { className: 's2-action-bar-right' },
          h('strong', { className: 's2-price-lg' }, formatMoney(props.total)),
          props.savings ? h('span', { className: 's2-badge s2-badge-success' }, props.savings) : null,
          props.action
            ? h('button', {
              type: 'button',
              className: 's2-btn s2-btn-accent',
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
        { className: 's2-table-wrap' },
        props.caption ? h('div', { className: 's2-table-caption' }, props.caption) : null,
        h(
          'table',
          { className: 's2-table' },
          h('thead', {}, h('tr', {}, columns.map((c, idx) => h('th', { className: idx === hi ? 'is-hi' : '' }, c)))),
          h('tbody', {}, rows.map((row) => h('tr', {}, (Array.isArray(row) ? row : []).map((cell, idx) => h('td', {
            className: idx === hi ? 'is-hi' : '',
          }, cell))))),
        ),
      );
    },

    QuoteCalculator({ props, triggerAction, h }) {
      const metrics = Array.isArray(props.metrics) ? props.metrics : [];
      return h(
        'section',
        { className: 's2-card s2-quote' },
        h(
          'div',
          { className: 's2-quote-head' },
          h(
            'div',
            {},
            props.badge ? h('span', { className: 's2-badge s2-badge-success' }, props.badge) : null,
            h('h3', { className: 's2-heading-s' }, props.headline || 'Estimate'),
          ),
          h(
            'div',
            { className: 's2-quote-num' },
            h('div', { className: 's2-price-lg' }, props.primaryValue || ''),
            props.primaryLabel ? h('span', { className: 's2-body-muted' }, props.primaryLabel) : null,
          ),
        ),
        metrics.length
          ? h('div', { className: 's2-metrics' }, metrics.map((m) => h(
            'div',
            { className: 's2-metric' },
            h('span', { className: 's2-metric-label' }, m.label || ''),
            h('strong', {}, m.value ?? ''),
          )))
          : null,
        props.action
          ? h('div', {}, h('button', {
            type: 'button',
            className: 's2-btn s2-btn-accent',
            onClick: () => triggerAction(props.action, { primaryValue: props.primaryValue }),
          }, props.ctaLabel || 'Continue'))
          : null,
      );
    },

    MetricStrip({ props, h }) {
      const items = Array.isArray(props.items) ? props.items : [];
      return h('div', { className: 's2-metrics' }, items.map((m) => h(
        'div',
        { className: 's2-metric' },
        h('span', { className: 's2-metric-label' }, m.label || ''),
        h('strong', {}, m.value ?? ''),
      )));
    },

    Disclaimer({ props, h }) {
      return h(
        'div',
        { className: 's2-inline-alert s2-alert-info', role: 'note' },
        h('p', {}, props.text || ''),
        props.source ? h('code', { className: 's2-code' }, props.source) : null,
      );
    },

    Button({ props, triggerAction, h }) {
      const cls = props.variant === 'secondary' ? 's2-btn-secondary' : 's2-btn-accent';
      return h('button', {
        type: 'button',
        className: `s2-btn ${cls}`,
        onClick: () => triggerAction(props.action),
      }, props.label || 'Action');
    },

    TextField({ id, props, updateBinding, h }) {
      return h(
        'label',
        { className: 's2-field', for: `s2-field-${id}` },
        h('span', { className: 's2-label' }, props.label || ''),
        h('input', {
          id: `s2-field-${id}`,
          type: 'text',
          className: 's2-input',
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
        { className: 's2-field' },
        props.label ? h('span', { className: 's2-label' }, props.label) : null,
        h(
          'div',
          { className: 's2-action-group', role: 'radiogroup' },
          options.map((opt) => {
            const val = typeof opt === 'object' ? opt.value : opt;
            const label = typeof opt === 'object' ? opt.label : opt;
            const active = String(props.value) === String(val);
            return h('button', {
              type: 'button',
              role: 'radio',
              'aria-checked': String(active),
              className: `s2-action-btn ${active ? 'is-selected' : ''}`.trim(),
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
      const readout = h('span', { className: 's2-slider-val' }, formatSliderValue(value, props.prefix, props.suffix));
      return h(
        'div',
        { className: 's2-field' },
        h(
          'div',
          { className: 's2-slider-head' },
          h('label', { className: 's2-label', for: `s2-slider-${id}` }, props.label || ''),
          readout,
        ),
        h('input', {
          id: `s2-slider-${id}`,
          type: 'range',
          className: 's2-slider',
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
        { className: 's2-checkbox', for: `s2-chk-${id}` },
        h('input', {
          id: `s2-chk-${id}`,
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
        { className: 's2-inline-alert s2-alert-notice', role: 'status' },
        h('span', { className: 's2-badge s2-badge-warning' }, 'Spectrum 2 Guardrail'),
        h('strong', {}, props.label || props.originalType || 'Blocked component'),
        h('p', {}, props.reason || 'Unapproved component blocked by Spectrum catalog.'),
      );
    },
  };
}
/* aem-code-sync */
