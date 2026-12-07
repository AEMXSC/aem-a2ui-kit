/**
 * Shared framework-free A2UI DOM rendering engine.
 * Plugs into any approved catalog widget map (AEM EDS Blocks or Adobe Spectrum 2),
 * enforces guardrails, binds JSON Pointers, and records AEM Optel checkpoints.
 */
import { resolveProps } from './data-model.js';
import { validateSurface } from './guardrails.js';
import { buildUserAction } from './protocol.js';
import { OPTEL_CHECKPOINTS } from './telemetry.js';

export function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, val] of Object.entries(attrs || {})) {
    if (val === undefined || val === null || val === false) continue;
    if (key === 'className') node.className = val;
    else if (key === 'dataset' && typeof val === 'object') {
      for (const [dk, dv] of Object.entries(val)) {
        if (dv !== undefined && dv !== null) node.dataset[dk] = String(dv);
      }
    } else if (key.startsWith('on') && typeof val === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), val);
    } else if (key === 'value' && ('value' in node)) {
      node.value = String(val);
    } else if (key === 'checked' && ('checked' in node)) {
      node.checked = Boolean(val);
    } else if (val === true) {
      node.setAttribute(key, '');
    } else {
      node.setAttribute(key, String(val));
    }
  }
  for (const child of children.flat()) {
    if (child === undefined || child === null || child === false) continue;
    node.append(typeof child === 'string' || typeof child === 'number'
      ? document.createTextNode(String(child))
      : child);
  }
  return node;
}

export function renderSurface({
  container,
  surface,
  catalog,
  widgets,
  telemetry = null,
  onAction = null,
  theme = '',
  brand = '',
}) {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const { components, issues, stats } = validateSurface(surface, catalog);
  const modelSnapshot = surface.model.snapshot();

  if (telemetry) {
    for (const issue of issues) {
      if (issue.severity === 'fallback' || issue.severity === 'repaired') {
        telemetry.record(OPTEL_CHECKPOINTS.FALLBACK, {
          surfaceId: surface.surfaceId,
          source: `${issue.code.toLowerCase()}:${issue.originalType}`,
          target: issue.repairedType || 'fallback',
          meta: issue,
        });
      }
    }
  }

  function triggerAction(actionDef, sourceComponentId, extraContext = {}) {
    if (!actionDef) return;
    const name = typeof actionDef === 'string' ? actionDef : actionDef.name;
    if (!name) return;
    const resolvedCtx = typeof actionDef === 'object' && actionDef.context
      ? resolveProps(actionDef.context, surface.model.snapshot())
      : {};
    const context = { ...resolvedCtx, ...extraContext };
    const envelope = buildUserAction({
      surfaceId: surface.surfaceId,
      name,
      sourceComponentId,
      context,
    });
    if (telemetry) {
      const isConversion = Boolean(actionDef.conversion)
        || /checkout|bundle|lock|apply|book|schedule|submit|convert/i.test(name);
      telemetry.record(
        isConversion ? OPTEL_CHECKPOINTS.CONVERSION : OPTEL_CHECKPOINTS.USER_ACTION,
        {
          surfaceId: surface.surfaceId,
          source: `component:${sourceComponentId}`,
          target: `action:${name}`,
          meta: context,
        },
      );
    }
    if (typeof onAction === 'function') onAction(envelope, surface);
  }

  function updateBinding(pointer, value, sourceComponentId, actionDef = null) {
    if (pointer) {
      surface.model.set(pointer, value);
    }
    if (telemetry) {
      telemetry.record(OPTEL_CHECKPOINTS.USER_ACTION, {
        surfaceId: surface.surfaceId,
        source: `input:${sourceComponentId}`,
        target: `${pointer || sourceComponentId}=${String(value).slice(0, 32)}`,
      });
    }
    if (actionDef) {
      triggerAction(actionDef, sourceComponentId, { value, path: pointer });
    }
  }

  const visited = new Set();

  function renderNode(componentId, scopePrefix = '') {
    const comp = components.get(componentId);
    if (!comp || visited.has(`${componentId}:${scopePrefix}`)) return null;
    visited.add(`${componentId}:${scopePrefix}`);

    const resolvedProps = resolveProps(comp.props, modelSnapshot, scopePrefix);
    const widgetFn = widgets[comp.type] || widgets.Fallback;

    const childNodes = comp.children
      .map((childId) => renderNode(childId, scopePrefix))
      .filter(Boolean);

    const ctx = {
      id: comp.id,
      type: comp.type,
      props: resolvedProps,
      rawProps: comp.props,
      children: childNodes,
      renderChild: (id, nextScope = scopePrefix) => renderNode(id, nextScope),
      model: modelSnapshot,
      surface,
      triggerAction: (actionDef, extra) => triggerAction(actionDef, comp.id, extra),
      updateBinding: (pointer, value, actionDef) => updateBinding(pointer, value, comp.id, actionDef),
      h,
    };

    const el = widgetFn(ctx);
    if (el && comp.accessibility?.label) {
      el.setAttribute('aria-label', comp.accessibility.label);
    }
    if (el && el.dataset) {
      el.dataset.a2uiId = comp.id;
      el.dataset.a2uiType = comp.type;
    }
    return el;
  }

  const rootCompId = components.has(surface.rootId)
    ? surface.rootId
    : components.keys().next().value;

  const wrapper = h('div', {
    className: `a2ui-root ${theme}`.trim(),
    dataset: {
      surfaceId: surface.surfaceId,
      catalogId: catalog.catalogId,
      brand: brand || surface.metadata?.brand || 'default',
    },
  });

  if (rootCompId) {
    const tree = renderNode(rootCompId);
    if (tree) wrapper.append(tree);
  }

  container.replaceChildren(wrapper);

  const latencyMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - start;
  if (telemetry) {
    telemetry.record(OPTEL_CHECKPOINTS.SURFACE_RENDER, {
      surfaceId: surface.surfaceId,
      source: `catalog:${catalog.name || catalog.catalogId}`,
      target: `components:${stats.total}`,
      latencyMs,
      meta: stats,
    });
  }

  return { issues, stats, latencyMs };
}
/* aem-code-sync */
