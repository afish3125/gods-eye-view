/**
 * Sub-path hosting (our fork, gev patch 1): serve the app at a path such as
 * /apps/globe/ instead of the origin root, so Jarvis can host it same-origin.
 *
 * Vite's `base` moves the built assets and the HTML, but not (a) the root
 * paths the app's source spells as string literals ('/api/…' and the public
 * folders) and (b) the server's own /api and /mcp middleware, which stay at
 * the root. This plugin covers both with no edit to the ~83 source files that
 * hold those literals, so upstream merges stay clean:
 *  - build/serve transform: a quoted '/api/…' or '/models/…' in the app's
 *    source becomes '<base>api/…' / '<base>models/…';
 *  - first middleware: a request under '<base>api/' or '<base>mcp' is
 *    rewritten to the root path before the host check and the providers.
 *  - after a build: vite-plugin-cesium copies Cesium to <outDir>/<base>cesium,
 *    but the app is served from <outDir>, so it is moved to <outDir>/cesium.
 * With the default base '/' the plugin does nothing.
 */
import { access, mkdir, rename, rm, rmdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

/** The public folders and files the source refers to by absolute path. */
const PUBLIC_DIRS = ['events', 'icons', 'models', 'sprites'];
const PUBLIC_FILES = [
  'logo.svg',
  'mic.svg',
  'pin.svg',
  'location.svg',
  'visual-presets.svg',
  'quebec-cameras.json',
  'manifest.webmanifest',
];

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const LITERAL = new RegExp(
  `(['"\`])/(api/|(?:${PUBLIC_DIRS.join('|')})/|(?:${PUBLIC_FILES.map(escapeRe).join('|')})\\1)`,
  'g',
);

/** '/apps/globe' → '/apps/globe/'; empty or '/' → '/'. */
export function normalizeBase(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed || trimmed === '/') return '/';
  return `/${trimmed.replace(/^\/+|\/+$/g, '')}/`;
}

/** Prefix the app's root-path string literals with the base. */
export function prefixRootPaths(code, base) {
  if (base === '/') return code;
  return code.replace(LITERAL, (_m, quote, rest) => `${quote}${base}${rest}`);
}

/** The app's own sources only: never dependencies, tests or the server. */
export function isAppSource(id, root) {
  const path = id.split('?')[0];
  return (
    path.startsWith(`${root}src/`) &&
    /\.(?:js|mjs|vue)$/.test(path) &&
    !/\.test\.mjs$/.test(path)
  );
}

/** The request path as the server's own middleware expects it. */
export function stripBase(url, base) {
  if (base === '/' || !url?.startsWith(base)) return url;
  const rest = url.slice(base.length);
  return /^(?:api\/|mcp(?:[/.?]|$))/.test(rest) ? `/${rest}` : url;
}

/** Move Cesium from where vite-plugin-cesium puts it under a base to <outDir>/cesium. */
export async function relocateCesium(outDir, base) {
  if (base === '/') return false;
  const from = join(outDir, base, 'cesium');
  try {
    await access(from);
  } catch {
    return false;
  }
  const to = join(outDir, 'cesium');
  await rm(to, { recursive: true, force: true });
  await mkdir(dirname(to), { recursive: true });
  await rename(from, to);
  // Drop the emptied <base> folders (only if nothing else is in them).
  const parts = base.split('/').filter(Boolean);
  for (let i = parts.length; i > 0; i--) {
    await rmdir(join(outDir, ...parts.slice(0, i))).catch(() => {});
  }
  return true;
}

export function apiBasePlugin(base, root) {
  let outDir;
  const install = (server) => {
    if (base === '/') return;
    server.middlewares.use((req, _res, next) => {
      req.url = stripBase(req.url, base);
      next();
    });
  };
  return {
    name: 'gev-api-base',
    enforce: 'pre',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle: {
      order: 'post',
      sequential: true,
      async handler() {
        if (outDir) await relocateCesium(outDir, base);
      },
    },
    transform(code, id) {
      if (base === '/' || !isAppSource(id, root)) return null;
      const out = prefixRootPaths(code, base);
      return out === code ? null : { code: out, map: null };
    },
    configureServer: install,
    configurePreviewServer: install,
  };
}
