import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import {
  mkdtempSync,
  readFileSync,
  existsSync,
  rmSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { overpassProxy } from 'gods-eye-view/server/providers/overpass';
import { militaryInstallationsProxy } from 'gods-eye-view/server/providers/military-installations';
import {
  regionalBriefProxy,
  weatherEffectsProxy,
} from 'gods-eye-view/server/providers/regional';
import { attachVoiceResult } from '../voice/speech.js';
import { createApplicationRequestServices } from '../services/requests.js';

function install(plugin, preview = false) {
  const routes = new Map();
  plugin[preview ? 'configurePreviewServer' : 'configureServer']({
    middlewares: { use: (route, handler) => routes.set(route, handler) },
    restart: async () => {},
  });
  return routes;
}
function request(
  handler,
  {
    method = 'GET',
    url = '/',
    body = '',
    origin = 'http://localhost:4173',
    remoteAddress = '127.0.0.1',
  } = {},
) {
  return new Promise((resolve, reject) => {
    const req = Readable.from(body ? [Buffer.from(body)] : []);
    Object.assign(req, {
      method,
      url,
      headers: {
        host: 'localhost:4173',
        origin,
        'content-type': 'application/json',
      },
      socket: { remoteAddress },
    });
    const headers = {};
    const res = {
      statusCode: 200,
      setHeader(name, value) {
        headers[name.toLowerCase()] = value;
      },
      writeHead(status, values) {
        this.statusCode = status;
        for (const [k, v] of Object.entries(values)) this.setHeader(k, v);
      },
      end(body = '') {
        resolve({
          status: this.statusCode,
          headers,
          body: String(body),
          json: () => JSON.parse(String(body)),
        });
      },
    };
    Promise.resolve(handler(req, res)).catch(reject);
  });
}
function env(t, name, value) {
  const old = process.env[name];
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
  t.after(() => {
    if (old === undefined) delete process.env[name];
    else process.env[name] = old;
  });
}
function root(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'gev-services-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('standalone service guards run in development and preview without upstream acquisition', async (t) => {
  t.mock.method(globalThis, 'fetch', () => {
    throw Error('invalid requests must not fetch');
  });
  for (const preview of [false, true]) {
    for (const [factory, route] of [
      [overpassProxy, '/api/overpass'],
      [militaryInstallationsProxy, '/api/military-installations'],
      [regionalBriefProxy, '/api/regional-brief'],
      [weatherEffectsProxy, '/api/weather-effects'],
    ]) {
      const routes = install(factory(), preview);
      assert.equal(
        (await request(routes.get(route), { method: 'DELETE' })).status,
        405,
      );
      assert.equal(
        (
          await request(routes.get(route), {
            method: route === '/api/overpass' ? 'POST' : 'GET',
          })
        ).status,
        400,
      );
    }
  }
});

test('weather-only requests share upstream work and retain fresh and stale responses', async (t) => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls++;
    assert.equal(new URL(url).hostname, 'api.open-meteo.com');
    if (calls > 1) throw Error('offline');
    await new Promise((resolve) => setTimeout(resolve, 10));
    return Response.json({
      current: {
        time: '2026-09-12T12:00',
        temperature_2m: 20,
        weather_code: 0,
        wind_speed_10m: 10,
      },
    });
  });
  const handler = install(weatherEffectsProxy()).get('/api/weather-effects');
  const query = { url: '/?latitude=34.61&longitude=-112.43' };
  const pair = await Promise.all([
    request(handler, query),
    request(handler, query),
  ]);
  assert.deepEqual(pair.map((r) => r.headers['x-weather-effects']).sort(), [
    'INFLIGHT',
    'MISS',
  ]);
  assert.equal(pair[0].json().weather.source, 'open-meteo');
  assert.equal(calls, 1);
  assert.equal(
    (await request(handler, query)).headers['x-weather-effects'],
    'HIT',
  );
  now += 6 * 60_000;
  assert.equal(
    (await request(handler, query)).headers['x-weather-effects'],
    'STALE',
  );
});

test('the Inspector weather service separates exact points across a zone border and rereads a repeated point', async (t) => {
  const handler = install(weatherEffectsProxy()).get('/api/weather-effects');
  const { weather } = createApplicationRequestServices({
    fetchImpl: async (url) => {
      const result = await request(handler, { url });
      return Response.json(result.json(), { status: result.status });
    },
  });
  const longitudes = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    const lon = Number(new URL(url).searchParams.get('longitude'));
    longitudes.push(lon);
    return Response.json({
      timezone: lon === -114.735 ? 'America/Phoenix' : 'America/Los_Angeles',
      current: { temperature_2m: 21, weather_code: 0 },
    });
  });
  for (const [lon, expected] of [
    [-114.735, 'America/Phoenix'],
    [-114.746, 'America/Los_Angeles'],
    [-114.746, 'America/Los_Angeles'],
  ]) {
    const response = await weather.getConditions(36.015, lon, {
      exactPoint: true,
    });
    assert.equal(response.weather.timeZone, expected);
    assert.equal(response.coordinates.longitude, lon);
  }
  assert.deepEqual(longitudes, [-114.735, -114.746, -114.746]);
});

test('exact weather reads are not cached and do not evict coarse weather', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ current: { temperature_2m: 20 } }),
  );
  const handler = install(weatherEffectsProxy()).get('/api/weather-effects');
  const coarse = { url: '/?latitude=56.34&longitude=12.41' };
  const exact = (index) => ({
    url: `/?latitude=56.34&longitude=${(12.41 + index / 100_000).toFixed(5)}&exactPoint=1`,
  });
  const cacheStatus = async (query) => {
    const response = await request(handler, {
      ...query,
      remoteAddress: '127.0.0.2',
    });
    assert.equal(response.status, 200);
    return response.headers;
  };
  assert.equal((await cacheStatus(coarse))['x-weather-effects'], 'MISS');
  for (const index of [0, 1, 0]) {
    const headers = await cacheStatus(exact(index));
    assert.equal(headers['x-weather-effects'], undefined);
    assert.equal(headers['cache-control'], 'private, no-store');
  }
  assert.equal((await cacheStatus(coarse))['x-weather-effects'], 'HIT');
});
