/**
 * RFC 6901 JSON Pointer helpers and reactive A2UI data model store.
 * Supports both A2UI v0.9 ({ path }) and v1.0 ({ @path }, { @call }) bindings.
 */

function decodeSegment(segment) {
  return segment.replace(/~1/g, '/').replace(/~0/g, '~');
}

export function parsePointer(pointer) {
  if (!pointer || pointer === '/') return [];
  if (typeof pointer !== 'string' || !pointer.startsWith('/')) {
    throw new Error(`Invalid JSON Pointer: "${pointer}"`);
  }
  return pointer.slice(1).split('/').map(decodeSegment);
}

export function getPointer(obj, pointer) {
  if (pointer === '' || pointer === '/') return obj;
  const segments = parsePointer(pointer);
  let cursor = obj;
  for (const key of segments) {
    if (cursor == null || typeof cursor !== 'object') return undefined;
    cursor = Array.isArray(cursor) ? cursor[Number(key)] : cursor[key];
  }
  return cursor;
}

export function setPointer(obj, pointer, value) {
  if (!pointer || pointer === '/') {
    return value && typeof value === 'object' ? structuredClone(value) : value;
  }
  const segments = parsePointer(pointer);
  const root = Array.isArray(obj) ? [...obj] : { ...(obj || {}) };
  let cursor = root;
  for (let i = 0; i < segments.length - 1; i += 1) {
    const key = segments[i];
    const nextKey = segments[i + 1];
    const existing = cursor[key];
    let next;
    if (existing && typeof existing === 'object') {
      next = Array.isArray(existing) ? [...existing] : { ...existing };
    } else {
      next = /^\d+$/.test(nextKey) ? [] : {};
    }
    cursor[key] = next;
    cursor = next;
  }
  cursor[segments[segments.length - 1]] = value;
  return root;
}

export function mergePointer(obj, pointer, patch) {
  if (patch == null || typeof patch !== 'object' || Array.isArray(patch)) {
    return setPointer(obj, pointer, patch);
  }
  const current = getPointer(obj, pointer);
  const merged = (current && typeof current === 'object' && !Array.isArray(current))
    ? { ...current, ...patch }
    : { ...patch };
  return setPointer(obj, pointer, merged);
}

const FUNCTIONS = {
  formatCurrency(amount, currency = 'USD') {
    const n = Number(amount);
    if (!Number.isFinite(n)) return '$0';
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: n % 1 === 0 ? 0 : 2,
    }).format(n);
  },
  formatPercent(value, decimals = 2) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '0%';
    return `${n.toFixed(Number(decimals))}%`;
  },
  monthlyPayment(principal, aprPercent, years = 30) {
    const p = Number(principal);
    const r = Number(aprPercent) / 100 / 12;
    const n = Number(years) * 12;
    if (!Number.isFinite(p) || p <= 0 || !Number.isFinite(n) || n <= 0) return 0;
    if (!Number.isFinite(r) || r <= 0) return Math.round(p / n);
    const factor = (1 + r) ** n;
    return Math.round((p * r * factor) / (factor - 1));
  },
  concat(...parts) {
    return parts.filter((v) => v != null).join('');
  },
  sum(...nums) {
    return nums.flat().reduce((acc, v) => acc + (Number(v) || 0), 0);
  },
  subtract(a, b) {
    return (Number(a) || 0) - (Number(b) || 0);
  },
  multiply(a, b) {
    return (Number(a) || 0) * (Number(b) || 0);
  },
  count(list) {
    return Array.isArray(list) ? list.length : 0;
  },
  ifElse(cond, yes, no) {
    return cond ? yes : no;
  },
  gte(a, b) {
    return Number(a) >= Number(b);
  },
};

function isBindingObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return ('path' in value) || ('@path' in value) || ('@call' in value) || ('literalString' in value) || ('literalNumber' in value);
}

export function resolveValue(value, model, scopePrefix = '') {
  if (value == null) return value;
  if (Array.isArray(value)) {
    return value.map((item) => resolveValue(item, model, scopePrefix));
  }
  if (!isBindingObject(value)) return value;

  if ('literalString' in value) return String(value.literalString);
  if ('literalNumber' in value) return Number(value.literalNumber);

  const rawPath = value['@path'] ?? value.path;
  if (typeof rawPath === 'string') {
    const fullPath = rawPath.startsWith('/')
      ? rawPath
      : `${scopePrefix.replace(/\/$/, '')}/${rawPath}`;
    const resolved = getPointer(model, fullPath);
    return resolved !== undefined ? resolved : value.default;
  }

  if (typeof value['@call'] === 'string') {
    const fn = FUNCTIONS[value['@call']];
    if (!fn) return value.default ?? '';
    const rawArgs = Array.isArray(value.args) ? value.args : [];
    const args = rawArgs.map((arg) => resolveValue(arg, model, scopePrefix));
    return fn(...args);
  }

  return value;
}

export function resolveProps(props, model, scopePrefix = '') {
  if (!props || typeof props !== 'object') return {};
  const out = {};
  for (const [k, v] of Object.entries(props)) {
    if (k === 'bind' || k === 'action' || k === 'children') {
      out[k] = v;
    } else {
      out[k] = resolveValue(v, model, scopePrefix);
    }
  }
  return out;
}

export function createDataModel(initial = {}) {
  let state = structuredClone(initial);
  const listeners = new Set();

  function notify(path) {
    for (const fn of listeners) fn(state, path);
  }

  return {
    snapshot() {
      return state;
    },
    get(pointer) {
      return getPointer(state, pointer);
    },
    set(pointer, value) {
      state = setPointer(state, pointer, value);
      notify(pointer);
      return state;
    },
    merge(pointer, patch) {
      state = mergePointer(state, pointer, patch);
      notify(pointer);
      return state;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
/* aem-code-sync */
