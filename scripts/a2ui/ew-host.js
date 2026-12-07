/**
 * Resolves the active Adobe Experience Workspace host (`author.aem.live` or `da.live`)
 * so SDK imports and workspace links always stay on the host the author opened EW from.
 */
const ALLOWED_EW_HOSTS = new Set(['author.aem.live', 'da.live']);
const DEFAULT_EW_ORIGIN = 'https://da.live';

export function detectWorkspaceOrigin({ ancestorOrigins = [], referrer = '', search = '' } = {}) {
  const params = new URLSearchParams(search || '');
  const override = params.get('host');
  if (override && ALLOWED_EW_HOSTS.has(override.toLowerCase())) {
    return `https://${override.toLowerCase()}`;
  }

  for (const candidate of [...(ancestorOrigins || []), referrer]) {
    if (!candidate) continue;
    try {
      const { hostname, protocol } = new URL(candidate);
      if (protocol === 'https:' && ALLOWED_EW_HOSTS.has(hostname.toLowerCase())) {
        return `https://${hostname.toLowerCase()}`;
      }
    } catch {
      // Ignore malformed referrer/origin
    }
  }

  return DEFAULT_EW_ORIGIN;
}

export function workspaceUrls(origin, { org = 'aemxsc', site = 'aem-a2ui-kit', path = '/index' } = {}) {
  const base = origin || DEFAULT_EW_ORIGIN;
  const cleanPath = String(path || '/index').startsWith('/') ? path : `/${path}`;
  return {
    origin: base,
    sdk: `${base}/nx/utils/sdk.js`,
    canvas: `${base}/canvas#/${org}/${site}${cleanPath}`,
    skills: `${base}/apps/skills#/${org}/${site}`,
    config: `${base}/config#/${org}/${site}/`,
    mobileAppEditor: `${base}/app/keepthebyte/a2ui-app-editor/tools/app-editor?site=${org}/${site}`,
  };
}
