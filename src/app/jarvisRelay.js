// The Jarvis relay (GE5b, docs/patches/gods-eye-view.md): an open globe page listens to the
// hub for views Jarvis sends it (the web chat's "Show on the globe", the panel's voice row
// "show the ISS") and shows them without a reload. The hub is the same origin, the key is
// the one Jarvis keeps in this browser's localStorage. A command is only a view
// (camera / layers / style / map / follow): `createView` validates it and the app's own
// actions apply it (src/app/embed.js), so nothing on this channel names a tool or carries text.

import { SHOW_VIEW_EVENT } from './embed.js';
import { viewFromHash } from './askJarvis.js';

export const RELAY_URL = '/hub/api/globe/stream';
const RETRY_MIN_MS = 3000;
const RETRY_MAX_MS = 30_000;

/** The Jarvis API key the chat stored in this browser, or ''. */
export function readApiKey(storage = globalThis.localStorage) {
  try {
    return (
      JSON.parse(storage?.getItem('openjarvis-settings') || '{}').apiKey || ''
    );
  } catch {
    return '';
  }
}

// A share-link hash, as the hub lets it through (jarvis-hub globe.py): no spaces, quotes or markup.
const LINK = /^#v=[A-Za-z0-9_.,:;=&%+-]{1,3000}$/;

/** The commands in a chunk of SSE text: `[{view} | {link}]`; comments, `hello` and junk are skipped. */
export function commandsFromFrames(text) {
  const commands = [];
  for (const block of String(text).split('\n\n')) {
    let event = 'message';
    let data = '';
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) data += line.slice(5).trim();
    }
    if (event !== 'message' || !data) continue;
    try {
      const { view, link } = JSON.parse(data) ?? {};
      if (typeof link === 'string' && LINK.test(link)) commands.push({ link });
      else if (view && typeof view === 'object' && !Array.isArray(view))
        commands.push({ view });
    } catch {
      /* not ours */
    }
  }
  return commands;
}

/** A view with no camera takes the one the globe shows now (from the address bar); null when there is none. */
export function withCamera(view, hash = globalThis.location?.hash ?? '') {
  if (Number.isFinite(view?.camera?.lat) && Number.isFinite(view?.camera?.lon))
    return view;
  const here = viewFromHash(hash);
  if (!here) return null;
  return {
    ...view,
    camera: {
      lat: here.center.lat,
      lon: here.center.lon,
      ...(Number.isFinite(here.heightM) ? { altitude_m: here.heightM } : {}),
    },
  };
}

/**
 * Listen to the hub while the page is open. Returns the stop function. Without a key
 * (or in an embedded frame) it does nothing; a 401 stops it, any other failure retries.
 */
export function startJarvisRelay({
  fetchImpl = globalThis.fetch?.bind(globalThis),
  storage,
  windowRef = globalThis.window,
  location = globalThis.location,
  retryMinMs = RETRY_MIN_MS,
} = {}) {
  const key = readApiKey(storage);
  if (!key || !fetchImpl || /(^|[?&])embed=1(&|$)/.test(location?.search ?? ''))
    return () => {};
  const stop = new AbortController();
  const deliver = (command) => {
    // A link is restored the way a link pasted into the open tab is
    // (src/sharelink.js listens to hashchange).
    if (command.link) {
      if (location) location.hash = command.link;
      return;
    }
    const shown = withCamera(command.view, location?.hash ?? '');
    if (shown)
      windowRef.dispatchEvent(
        new CustomEvent(SHOW_VIEW_EVENT, { detail: { view: shown } }),
      );
  };
  (async () => {
    let wait = retryMinMs;
    while (!stop.signal.aborted) {
      try {
        const response = await fetchImpl(RELAY_URL, {
          headers: { Authorization: `Bearer ${key}` },
          signal: stop.signal,
        });
        if (response.status === 401 || response.status === 403) return;
        if (!response.ok || !response.body)
          throw new Error(`relay ${response.status}`);
        wait = retryMinMs;
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let pending = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          pending += decoder.decode(value, { stream: true });
          const end = pending.lastIndexOf('\n\n');
          if (end < 0) continue;
          for (const command of commandsFromFrames(pending.slice(0, end + 2)))
            deliver(command);
          pending = pending.slice(end + 2);
        }
      } catch {
        if (stop.signal.aborted) return;
      }
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, wait);
        stop.signal.addEventListener(
          'abort',
          () => (clearTimeout(timer), resolve()),
          { once: true },
        );
      });
      wait = Math.min(wait * 2, RETRY_MAX_MS);
    }
  })();
  return () => stop.abort();
}
