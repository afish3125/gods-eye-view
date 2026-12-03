import assert from 'node:assert/strict';
import test from 'node:test';
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  apiBasePlugin,
  isAppSource,
  normalizeBase,
  prefixRootPaths,
  relocateCesium,
  stripBase,
} from './apiBase.js';

const BASE = '/apps/globe/';

test('the base is normalised to a leading and trailing slash', () => {
  assert.equal(normalizeBase(undefined), '/');
  assert.equal(normalizeBase(''), '/');
  assert.equal(normalizeBase('/'), '/');
  assert.equal(normalizeBase('apps/globe'), BASE);
  assert.equal(normalizeBase('/apps/globe'), BASE);
  assert.equal(normalizeBase('/apps/globe/'), BASE);
});

test('quoted root paths get the base, other strings are left alone', () => {
  const source = [
    "fetch('/api/geocode?q=a')",
    'fetch(`/api/rail/${id}`)',
    'img.src = "/sprites/a.png"',
    "load('/models/x.glb', '/icons/i.png', '/events/e.json')",
    "const logo = '/logo.svg'",
    "const manifest = '/manifest.webmanifest'",
  ].join('\n');
  const out = prefixRootPaths(source, BASE);
  assert.equal(
    out,
    [
      "fetch('/apps/globe/api/geocode?q=a')",
      'fetch(`/apps/globe/api/rail/${id}`)',
      'img.src = "/apps/globe/sprites/a.png"',
      "load('/apps/globe/models/x.glb', '/apps/globe/icons/i.png', '/apps/globe/events/e.json')",
      "const logo = '/apps/globe/logo.svg'",
      "const manifest = '/apps/globe/manifest.webmanifest'",
    ].join('\n'),
  );
  for (const same of [
    "'/apiary'",
    "'/api'",
    "'https://x/api/y'",
    "'api/x'",
    "'/logo.svg.bak'",
    "'/modelsX/a'",
    '/^\\/api\\//',
  ]) {
    assert.equal(prefixRootPaths(same, BASE), same);
  }
});

test('with the default base nothing changes', () => {
  const code = "fetch('/api/news')";
  assert.equal(prefixRootPaths(code, '/'), code);
  assert.equal(stripBase('/api/news', '/'), '/api/news');
  const plugin = apiBasePlugin('/', '/repo/');
  assert.equal(plugin.transform(code, '/repo/src/a.js'), null);
  const used = [];
  plugin.configureServer({ middlewares: { use: (f) => used.push(f) } });
  assert.equal(used.length, 0);
});

test('only the app source is rewritten', () => {
  const root = '/repo/';
  assert.equal(isAppSource('/repo/src/a.js', root), true);
  assert.equal(isAppSource('/repo/src/ui/V.vue?vue&type=script', root), true);
  assert.equal(isAppSource('/repo/src/a.test.mjs', root), false);
  assert.equal(isAppSource('/repo/node_modules/x/src/a.js', root), false);
  assert.equal(isAppSource('/repo/server/providers/a.js', root), false);
  assert.equal(isAppSource('/repo/src/style.css', root), false);
  const plugin = apiBasePlugin(BASE, root);
  assert.equal(plugin.enforce, 'pre');
  const hit = plugin.transform("fetch('/api/x')", '/repo/src/a.js');
  assert.equal(hit.code, "fetch('/apps/globe/api/x')");
  assert.equal(plugin.transform("fetch('/api/x')", '/repo/server/a.js'), null);
  assert.equal(plugin.transform('const a = 1', '/repo/src/a.js'), null);
});

test('requests under the base reach the root /api and /mcp middleware', () => {
  assert.equal(stripBase('/apps/globe/api/news?a=1', BASE), '/api/news?a=1');
  assert.equal(stripBase('/apps/globe/mcp', BASE), '/mcp');
  assert.equal(stripBase('/apps/globe/mcp.json', BASE), '/mcp.json');
  assert.equal(
    stripBase('/apps/globe/assets/a.js', BASE),
    '/apps/globe/assets/a.js',
  );
  assert.equal(stripBase('/apps/globe/', BASE), '/apps/globe/');
  assert.equal(stripBase('/api/news', BASE), '/api/news');
  assert.equal(stripBase('/apps/globe/mcpx', BASE), '/apps/globe/mcpx');
  const plugin = apiBasePlugin(BASE, '/repo/');
  const used = [];
  plugin.configurePreviewServer({ middlewares: { use: (f) => used.push(f) } });
  const req = { url: '/apps/globe/api/layer-counts' };
  let called = false;
  used[0](req, {}, () => (called = true));
  assert.equal(req.url, '/api/layer-counts');
  assert.equal(called, true);
});

test('Cesium is moved from <outDir>/<base>cesium to <outDir>/cesium', async () => {
  const out = await mkdtemp(join(tmpdir(), 'gev-base-'));
  try {
    await mkdir(join(out, 'apps/globe/cesium/Workers'), { recursive: true });
    await writeFile(join(out, 'apps/globe/cesium/Cesium.js'), 'c');
    await writeFile(join(out, 'index.html'), 'h');
    assert.equal(await relocateCesium(out, BASE), true);
    assert.equal(await readFile(join(out, 'cesium/Cesium.js'), 'utf8'), 'c');
    assert.deepEqual((await readdir(out)).sort(), ['cesium', 'index.html']);
    assert.equal(await relocateCesium(out, BASE), false);
    assert.equal(await relocateCesium(out, '/'), false);
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});
