/**
 * A2UI v0.9 & v1.0 protocol parser, normalizer, and surface state store.
 * Handles createSurface, updateComponents, updateDataModel, deleteSurface,
 * and client -> agent userAction envelopes.
 */
import { createDataModel } from './data-model.js';

export const PROTOCOL_VERSIONS = ['0.9', '1.0'];

/**
 * Normalizes a component definition across A2UI v0.9 and v1.0 shapes into:
 * { id, type, props, children, catalogId, accessibility, metadata }
 */
export function normalizeComponent(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Component entry must be an object');
  }
  const id = String(raw.id || '').trim();
  if (!id) throw new Error('Component is missing required "id"');

  // Support flat v0.9/v1.0 ({ id, component: "Button", label, ... })
  // and wrapped v0.8/v0.9 ({ id, component: { Button: { label } } })
  let type = raw.type || '';
  let props = {};

  if (typeof raw.component === 'string') {
    type = raw.component;
    const {
      id: _id, component: _c, children: _ch, '@catalogId': _cat,
      '@accessibility': _a11y, '@metadata': _meta, ...rest
    } = raw;
    props = rest;
  } else if (raw.component && typeof raw.component === 'object') {
    const entries = Object.entries(raw.component);
    if (entries.length === 1) {
      [[type, props]] = entries;
      props = props && typeof props === 'object' ? { ...props } : {};
    }
  } else if (type) {
    const {
      id: _id, type: _t, children: _ch, props: explicitProps,
      '@catalogId': _cat, '@accessibility': _a11y, '@metadata': _meta, ...rest
    } = raw;
    props = explicitProps && typeof explicitProps === 'object' ? { ...explicitProps, ...rest } : rest;
  }

  const children = Array.isArray(raw.children)
    ? [...raw.children]
    : (Array.isArray(props.children) ? [...props.children] : []);

  if ('children' in props) delete props.children;

  return {
    id,
    type: String(type || 'Unknown'),
    props,
    children,
    catalogId: raw['@catalogId'] || raw.catalogId || null,
    accessibility: raw['@accessibility'] || raw.accessibility || null,
    metadata: raw['@metadata'] || raw.metadata || null,
  };
}

/**
 * Normalizes a single A2UI envelope message into { kind, version, payload }.
 */
export function normalizeMessage(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new Error('A2UI message must be a JSON object');
  }
  const version = raw.version || (raw.createSurface?.components ? '1.0' : '0.9');

  for (const kind of ['createSurface', 'updateComponents', 'updateDataModel', 'deleteSurface']) {
    if (raw[kind] && typeof raw[kind] === 'object') {
      return { kind, version, payload: raw[kind] };
    }
  }

  // Flat { type: "createSurface", ... } convenience shape
  if (typeof raw.type === 'string'
    && ['createSurface', 'updateComponents', 'updateDataModel', 'deleteSurface'].includes(raw.type)) {
    const { type: kind, version: _v, ...payload } = raw;
    return { kind, version, payload };
  }

  throw new Error(`Unsupported A2UI message envelope: ${Object.keys(raw).join(', ')}`);
}

/**
 * Parses JSONL or SSE ("data: {...}") text into normalized A2UI messages.
 */
export function parseJsonl(text) {
  const messages = [];
  const lines = String(text || '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    let line = lines[i].trim();
    if (!line || line.startsWith(':') || line.startsWith('event:')) continue;
    if (line.startsWith('data:')) line = line.slice(5).trim();
    if (!line || line === '[DONE]') continue;
    let parsed;
    try {
      parsed = JSON.parse(line);
    } catch (err) {
      throw new Error(`Invalid JSON on line ${i + 1}: ${err.message}`);
    }
    messages.push(normalizeMessage(parsed));
  }
  return messages;
}

/**
 * Builds a spec-compliant client -> agent userAction envelope.
 */
export function buildUserAction({ surfaceId, name, sourceComponentId, context = {} }) {
  return {
    version: '1.0',
    userAction: {
      surfaceId,
      name,
      sourceComponentId,
      timestamp: new Date().toISOString(),
      context,
    },
  };
}

/**
 * Multi-surface A2UI state store.
 */
export function createSurfaceStore() {
  const surfaces = new Map();
  const listeners = new Set();

  function emit(event) {
    for (const fn of listeners) fn(event);
  }

  function ensureSurface(surfaceId, catalogId = 'urn:aem:catalog:eds-blocks:v1', rootId = 'root') {
    if (!surfaces.has(surfaceId)) {
      const model = createDataModel({});
      const surface = {
        surfaceId,
        catalogId,
        rootId,
        components: new Map(),
        model,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        metadata: {},
      };
      model.subscribe((_state, path) => {
        surface.updatedAt = Date.now();
        emit({ type: 'data', surfaceId, path, surface });
      });
      surfaces.set(surfaceId, surface);
    }
    return surfaces.get(surfaceId);
  }

  function applyComponents(surface, list = []) {
    for (const rawComp of list) {
      const comp = normalizeComponent(rawComp);
      surface.components.set(comp.id, comp);
    }
    surface.updatedAt = Date.now();
  }

  function apply(rawMessage) {
    const msg = rawMessage.kind ? rawMessage : normalizeMessage(rawMessage);
    const { kind, payload } = msg;
    const surfaceId = payload.surfaceId || 'main';

    if (kind === 'createSurface') {
      const surface = ensureSurface(
        surfaceId,
        payload.catalogId || 'urn:aem:catalog:eds-blocks:v1',
        payload.rootId || 'root',
      );
      if (payload.catalogId) surface.catalogId = payload.catalogId;
      if (payload.rootId) surface.rootId = payload.rootId;
      if (payload.metadata) surface.metadata = { ...surface.metadata, ...payload.metadata };
      // v1.0 single-message instantiation support
      if (payload.dataModel && typeof payload.dataModel === 'object') {
        surface.model.merge('/', payload.dataModel);
      }
      if (Array.isArray(payload.components)) {
        applyComponents(surface, payload.components);
      }
      emit({ type: 'createSurface', surfaceId, surface });
      return surface;
    }

    if (kind === 'updateComponents') {
      const surface = ensureSurface(surfaceId);
      applyComponents(surface, payload.components || []);
      emit({ type: 'updateComponents', surfaceId, surface });
      return surface;
    }

    if (kind === 'updateDataModel') {
      const surface = ensureSurface(surfaceId);
      const path = payload.path || '/';
      if (payload.op === 'replace') {
        surface.model.set(path, payload.value ?? payload.contents);
      } else {
        surface.model.merge(path, payload.value ?? payload.contents ?? {});
      }
      emit({ type: 'updateDataModel', surfaceId, path, surface });
      return surface;
    }

    if (kind === 'deleteSurface') {
      surfaces.delete(surfaceId);
      emit({ type: 'deleteSurface', surfaceId });
      return null;
    }

    return null;
  }

  return {
    apply,
    applyMany(messages) {
      return messages.map((m) => apply(m));
    },
    get(surfaceId) {
      return surfaces.get(surfaceId) || null;
    },
    list() {
      return [...surfaces.values()];
    },
    clear() {
      surfaces.clear();
      emit({ type: 'clear' });
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
/* aem-code-sync */
