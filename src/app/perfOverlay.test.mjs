import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createFrameStats,
  formatPerf,
  startPerfOverlay,
} from './perfOverlay.js';

test('the window counts drawn frames of the last second and averages their cost', () => {
  let t = 0;
  const stats = createFrameStats(() => t);
  stats.add({ cpuMs: 4, gpuMs: 2 });
  t = 500;
  stats.add({ cpuMs: 6 });
  assert.deepEqual(
    { fps: stats.read().fps, cpu: stats.read().cpuMs, gpu: stats.read().gpuMs },
    { fps: 2, cpu: 5, gpu: 2 },
  );
  t = 1600; // both older than a second: parked
  const parked = stats.read();
  assert.equal(parked.fps, 0);
  assert.equal(parked.cpuMs, null);
});

test('the text names buffer size, msaa, mode and holds', () => {
  const text = formatPerf(
    {
      fps: 30,
      cpuMs: 3.21,
      gpuMs: null,
      last: {
        width: 3000,
        height: 1400,
        pixelRatio: 3,
        mode: 'continuous',
        holds: ['boot'],
      },
    },
    { msaa: 4, targetFps: 0 },
    3,
  );
  assert.match(text, /drawn 30\/s/);
  assert.match(text, /buffer 3000×1400 {2}scale 3\.00 {2}dpr 3/);
  assert.match(text, /msaa 4 {2}cap none/);
  assert.match(text, /holds boot/);
});

test('without perf=1 nothing is listened to', () => {
  const renderer = {
    quality: {
      signals: {
        on() {
          throw new Error('listened');
        },
      },
    },
  };
  assert.doesNotThrow(() =>
    startPerfOverlay(renderer, { location: { search: '?x=1' } })(),
  );
});
