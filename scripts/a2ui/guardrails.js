/**
 * Enterprise A2UI catalog validation & hallucination repair middleware.
 * Ensures agents can only render whitelisted brand components, repairs common
 * LLM alias drift, and emits structured diagnostics for AEM Optel telemetry.
 */

const COMMON_ALIASES = {
  Heading: { target: 'Text', patch: { variant: 'h2' } },
  Title: { target: 'Text', patch: { variant: 'h2' } },
  Paragraph: { target: 'Text', patch: { variant: 'body' } },
  CTA: { target: 'Button', patch: { variant: 'primary' } },
  ActionButton: { target: 'Button', patch: {} },
  Grid: { target: 'Row', patch: { wrap: true } },
  Stack: { target: 'Column', patch: {} },
  Select: { target: 'ChoicePicker', patch: {} },
  Input: { target: 'TextField', patch: {} },
  Range: { target: 'Slider', patch: {} },
  Table: { target: 'ComparisonTable', patch: {} },
  Notice: { target: 'Disclaimer', patch: {} },
};

const DANGEROUS_URL = /^(javascript|vbscript|data:text\/html):/i;

export function sanitizeUrl(url) {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed || DANGEROUS_URL.test(trimmed)) return '';
  return trimmed;
}

export function validateComponent(component, catalog) {
  const allowed = catalog?.components || {};
  const issues = [];
  let resolved = {
    ...component,
    props: { ...(component.props || {}) },
  };

  // 1. Check whitelist & repair known LLM aliases
  if (!allowed[resolved.type]) {
    const alias = COMMON_ALIASES[resolved.type];
    if (alias && allowed[alias.target]) {
      issues.push({
        severity: 'repaired',
        code: 'ALIAS_REPAIRED',
        componentId: resolved.id,
        originalType: resolved.type,
        repairedType: alias.target,
        message: `Mapped hallucinated "${resolved.type}" -> "${alias.target}"`,
      });
      resolved = {
        ...resolved,
        type: alias.target,
        props: { ...alias.patch, ...resolved.props },
      };
    } else {
      issues.push({
        severity: 'fallback',
        code: 'UNKNOWN_COMPONENT',
        componentId: resolved.id,
        originalType: resolved.type,
        repairedType: 'Fallback',
        message: `Blocked unapproved component "${resolved.type}" not in catalog "${catalog?.catalogId || 'unknown'}"`,
      });
      resolved = {
        ...resolved,
        type: 'Fallback',
        props: {
          originalType: component.type,
          reason: `Component "${component.type}" is not in the approved catalog.`,
          label: component.props?.title || component.props?.text || component.props?.label || component.id,
        },
      };
      return { component: resolved, issues };
    }
  }

  // 2. Validate required props and sanitize URLs
  const schema = allowed[resolved.type] || {};
  const required = Array.isArray(schema.required) ? schema.required : [];
  for (const field of required) {
    if (resolved.props[field] === undefined || resolved.props[field] === null) {
      issues.push({
        severity: 'warning',
        code: 'MISSING_REQUIRED_PROP',
        componentId: resolved.id,
        originalType: resolved.type,
        message: `Component "${resolved.id}" (${resolved.type}) missing required prop "${field}"`,
      });
    }
  }

  for (const urlProp of ['src', 'href', 'image', 'url']) {
    if (typeof resolved.props[urlProp] === 'string') {
      const clean = sanitizeUrl(resolved.props[urlProp]);
      if (resolved.props[urlProp] && !clean) {
        issues.push({
          severity: 'repaired',
          code: 'UNSAFE_URL_BLOCKED',
          componentId: resolved.id,
          originalType: resolved.type,
          message: `Blocked unsafe URL in "${urlProp}" on "${resolved.id}"`,
        });
      }
      resolved.props[urlProp] = clean;
    }
  }

  return { component: resolved, issues };
}

export function validateSurface(surface, catalog) {
  const validated = new Map();
  const issues = [];
  for (const [id, comp] of surface.components.entries()) {
    const result = validateComponent(comp, catalog);
    validated.set(id, result.component);
    issues.push(...result.issues);
  }
  return {
    components: validated,
    issues,
    stats: {
      total: validated.size,
      repaired: issues.filter((i) => i.severity === 'repaired').length,
      fallbacks: issues.filter((i) => i.severity === 'fallback').length,
      warnings: issues.filter((i) => i.severity === 'warning').length,
    },
  };
}
/* aem-code-sync */
