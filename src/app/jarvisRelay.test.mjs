import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RELAY_URL,
  readApiKey,
  startJarvisRelay,
  commandsFromFrames,
  withCamera,
} from './jarvisRelay.js';
import { SHOW_VIEW_EVENT } from './embed.js';

const storage = (value) => ({ getItem: () => value });

test("the key comes from the chat's stored settings, and a broken store gives none", () => {
  assert.equal(readApiKey(storage(JSON.stringify({ apiKey: 'k1' }))), 'k1');
  assert.equal(readApiKey(storage('not json')), '');
  assert.equal(readApiKey(storage(null)), '');
  assert.equal(
    readApiKey({
      getItem: () => {
        throw new Error('blocked');
      },
    }),
    '',
  );
});

test('only data frames with a view come through; hello, keepalives and junk are skipped', () => {
  const text =
    'event: hello\ndata: {"open":1}\n\n' +
    ': keepalive\n\n' +
    'data: {"view":{"layers":["military"]}}\n\n' +
    'data: not json\n\n' +
    'data: {"other":1}\n\n' +
    'data: {"view":["x"]}\n\n' +
    'data: {"view":{"follow":{"kind":"satellite","id":"25544"}}}\n\n' +
    'data: {"link":"#v=2&lat=1&lon=2"}\n\n' +
    'data: {"link":"https://evil.example/"}\n\n' +
    'data: {"link":"#v=2 <b>"}\n\n';
  assert.deepEqual(commandsFromFrames(text), [
    { view: { layers: ['military'] } },
    { view: { follow: { kind: 'satellite', id: '25544' } } },
    { link: '#v=2&lat=1&lon=2' },
  ]);
});

test('a view without a camera takes the one on screen; with none to take it is dropped', () => {
  const here = '#v=2&lat=47.5&lon=7.6&alt=300000&heading=0';
  assert.deepEqual(withCamera({ layers: ['military'] }, here).camera, {
    lat: 47.5,
    lon: 7.6,
    altitude_m: 300000,
  });
  const own = { camera: { lat: 1, lon: 2 }, layers: [] };
  assert.equal(withCamera(own, here), own);
  assert.equal(withCamera({ layers: ['military'] }, ''), null);
});

function fakeStream(chunks) {
  const enc = new TextEncoder();
  let i = 0;
  return {
    ok: true,
    status: 200,
    body: {
      getReader: () => ({
        read: async () =>
          i < chunks.length
            ? { done: false, value: enc.encode(chunks[i++]) }
            : { done: true },
      }),
    },
  };
}

test('the relay sends the key, shows each view (split across chunks too) and stops on demand', async () => {
  const win = new EventTarget();
  const shown = [];
  win.addEventListener(SHOW_VIEW_EVENT, (e) => shown.push(e.detail.view));
  const calls = [];
  let n = 0;
  const fetchImpl = async (url, init) => {
    calls.push([url, init.headers.Authorization]);
    return n++ === 0
      ? fakeStream([
          'event: hello\ndata: {"open":1}\n\ndata: {"view":{"layers":["flights"],"camera"',
          ':{"lat":1,"lon":2}}}\n\n',
        ])
      : new Promise(() => {}); // the second connection just waits
  };
  const stop = startJarvisRelay({
    fetchImpl,
    storage: storage(JSON.stringify({ apiKey: 'k1' })),
    windowRef: win,
    location: { search: '', hash: '' },
    retryMinMs: 1,
  });
  for (let t = 0; t < 20 && shown.length < 1; t++)
    await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(shown, [
    { layers: ['flights'], camera: { lat: 1, lon: 2 } },
  ]);
  assert.deepEqual(calls[0], [RELAY_URL, 'Bearer k1']);
  stop();
});

test('a link is applied as a hash change on the page', async () => {
  const location = { search: '', hash: '#v=2&lat=0&lon=0' };
  let n = 0;
  const fetchImpl = async () =>
    n++ === 0
      ? fakeStream(['data: {"link":"#v=2&lat=47.5&lon=7.6&alt=300000"}\n\n'])
      : new Promise(() => {});
  const stop = startJarvisRelay({
    fetchImpl,
    storage: storage(JSON.stringify({ apiKey: 'k1' })),
    windowRef: new EventTarget(),
    location,
    retryMinMs: 1,
  });
  for (let t = 0; t < 20 && location.hash.includes('lat=0'); t++)
    await new Promise((r) => setTimeout(r, 5));
  assert.equal(location.hash, '#v=2&lat=47.5&lon=7.6&alt=300000');
  stop();
});

test('no key, an embedded frame or a 401 mean no relay', async () => {
  let called = 0;
  const fetchImpl = async () => (called++, { ok: false, status: 401 });
  startJarvisRelay({
    fetchImpl,
    storage: storage(null),
    location: { search: '' },
  })();
  startJarvisRelay({
    fetchImpl,
    storage: storage(JSON.stringify({ apiKey: 'k' })),
    location: { search: '?embed=1' },
  })();
  assert.equal(called, 0);
  const stop = startJarvisRelay({
    fetchImpl,
    storage: storage(JSON.stringify({ apiKey: 'k' })),
    windowRef: new EventTarget(),
    location: { search: '' },
    retryMinMs: 1,
  });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(called, 1, 'a 401 is not retried');
  stop();
});
