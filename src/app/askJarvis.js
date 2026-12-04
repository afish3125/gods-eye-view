// "Ask Jarvis about this view" (GE5, docs/patches/gods-eye-view.md): the question the
// globe hands to the Jarvis chat, and the address that opens the chat with it in the
// box. Jarvis lives at the origin's root; the text is only typed there, never sent.

/** Metres as the nearest round figure a person says ("120 km", "800 m"). */
function altitudeText(metres) {
  if (!Number.isFinite(metres)) return null;
  if (metres >= 10_000)
    return `${Math.round(metres / 1000).toLocaleString('en-US')} km`;
  if (metres >= 1000) return `${(metres / 1000).toFixed(1)} km`;
  return `${Math.round(metres)} m`;
}

/**
 * The live view from the address bar, which follows the camera (`#v=2&lat=…&lon=…&alt=…`,
 * src/sharelink.js), so it is there whether or not any panel has read the view.
 * @param {string} [hash]
 * @returns {{center: {lat: number, lon: number}, heightM: number}|null}
 */
export function viewFromHash(hash = globalThis.location?.hash ?? '') {
  const params = new URLSearchParams(String(hash).replace(/^#/, ''));
  const lat = Number.parseFloat(params.get('lat'));
  const lon = Number.parseFloat(params.get('lon'));
  const heightM = Number.parseFloat(params.get('alt'));
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { center: { lat, lon }, heightM };
}

/**
 * @param {{center?: {lat: number, lon: number}, heightM?: number}|null|undefined} view
 * @param {Array<{layerName?: string, count?: number|null}>} [groups] what the layers show in view
 * @returns {string|null} null without a view
 */
export function askAboutViewText(view, groups = []) {
  const lat = view?.center?.lat;
  const lon = view?.center?.lon;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const where = `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(2)}°${lon >= 0 ? 'E' : 'W'}`;
  const up = altitudeText(view.heightM);
  const shown = groups
    .filter(
      (group) =>
        group?.layerName && Number.isFinite(group.count) && group.count > 0,
    )
    .map(
      (group) => `${group.count.toLocaleString('en-US')} ${group.layerName}`,
    );
  return (
    `What am I looking at? My globe view is centred on ${where}` +
    (up ? ` from about ${up} up` : '') +
    (shown.length ? `, showing ${shown.join(', ')}` : '') +
    '. What is there and what stands out? Use the globe tools to look around if that helps.'
  );
}

/** The chat's address with the question in its box (same origin, path `/`). */
export function askJarvisUrl(text, origin = globalThis.location?.origin ?? '') {
  return `${origin}/?ask=${encodeURIComponent(text)}`;
}
