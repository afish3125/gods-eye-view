// `?perf=1`: a small frame-cost readout for measuring the globe on a device
// (GE4c, docs/patches/gods-eye-view.md). It listens to the renderer's quality
// frame signals, which also switches on GPU timing where the browser has it.
// Off by default: without `perf=1` in the URL nothing is built or listened to.

const WINDOW_MS = 1000;

/**
 * A rolling window over frame signals.
 * @param {() => number} [now]
 */
export function createFrameStats(now = () => performance.now()) {
  /** @type {Array<{at: number, cpuMs: number, gpuMs?: number}>} */
  let frames = [];
  let last = null;
  return {
    add(signal) {
      const at = now();
      frames.push({ at, cpuMs: signal.cpuMs, gpuMs: signal.gpuMs });
      last = signal;
    },
    read() {
      const from = now() - WINDOW_MS;
      frames = frames.filter((frame) => frame.at >= from);
      const mean = (values) =>
        values.length
          ? values.reduce((sum, value) => sum + value, 0) / values.length
          : null;
      return {
        fps: frames.length,
        cpuMs: mean(frames.map((frame) => frame.cpuMs)),
        gpuMs: mean(
          frames
            .filter((frame) => frame.gpuMs !== undefined)
            .map((f) => f.gpuMs),
        ),
        last,
      };
    },
  };
}

/** Plain text for the readout. */
export function formatPerf(stats, settings = {}, devicePixelRatio = 1) {
  const ms = (value) => (value === null ? '–' : `${value.toFixed(1)} ms`);
  const last = stats.last;
  return [
    `drawn ${stats.fps}/s`,
    `cpu ${ms(stats.cpuMs)}  gpu ${ms(stats.gpuMs)}`,
    last
      ? `buffer ${last.width}×${last.height}  scale ${last.pixelRatio.toFixed(2)}  dpr ${devicePixelRatio}`
      : 'no frame drawn yet',
    `msaa ${settings.msaa ?? '?'}  cap ${settings.targetFps || 'none'}`,
    last
      ? `mode ${last.mode}  holds ${last.holds.length ? last.holds.join(',') : 'none'}`
      : '',
  ].join('\n');
}

/**
 * Show the readout when the URL asks for it.
 * @returns {() => void} stop
 */
export function startPerfOverlay(
  renderer,
  { location = globalThis.location, document = globalThis.document } = {},
) {
  if (!/(^|[?&])perf=1(&|$)/.test(location?.search ?? '')) return () => {};
  const stats = createFrameStats();
  const off = renderer.quality.signals.on('frame', (signal) =>
    stats.add(signal),
  );
  const box = document.createElement('pre');
  box.id = 'gev-perf';
  box.style.cssText =
    'position:fixed;left:8px;bottom:70px;z-index:2147483000;margin:0;padding:6px 8px;' +
    'background:rgba(0,0,0,.85);color:#9fe;font:11px/1.35 monospace;pointer-events:none;border-radius:6px';
  document.body.append(box);
  const timer = setInterval(() => {
    box.textContent = formatPerf(
      stats.read(),
      renderer.quality.get(),
      globalThis.devicePixelRatio ?? 1,
    );
  }, 500);
  return () => {
    clearInterval(timer);
    off?.();
    box.remove();
  };
}
