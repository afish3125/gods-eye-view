import { msg } from '../i18n/index.js';

/** Class of the element each side stack hosts its rail in. */
export const PANEL_RAIL_HOST_CLASS = 'gev-panel-rail';

/** Glyph for a panel without a catalog entry, such as one a host adds. */
export const PANEL_RAIL_FALLBACK_ICON = 'more_horiz';

/**
 * How each side panel appears on its rail. Labels are the panels' own titles;
 * `context` is the label's translation context.
 */
export const PANEL_RAIL_ITEMS = Object.freeze({
  'data-panel': { icon: 'layers', label: msg('DATA LAYERS') },
  'utilities-panel': { icon: 'handyman', label: msg('UTILITIES') },
  'scene-panel': { icon: 'movie', label: msg('AUTHORING') },
  // `context` keeps the panel's name apart from the satellite class of the
  // same English word.
  'pp-toggles': { icon: 'palette', label: msg('VISUAL'), context: 'panel' },
  // Weather, News and Recent Imagery have list tabs in Context.
  // Space Missions shows its list in Inspect.
  'global-context-panel': { icon: 'radar', label: msg('CONTEXT') },
});

/**
 * Whether a mutation happened inside a panel rail, which no stack layout or
 * panel state depends on.
 * @param {MutationRecord} record Observed mutation.
 */
export function isPanelRailMutation(record) {
  const target =
    record.target.nodeType === 1 ? record.target : record.target.parentElement;
  return Boolean(target?.closest?.(`.${PANEL_RAIL_HOST_CLASS}`));
}

/**
 * An attribute record whose value is what it was. The layout passes rewrite
 * `class` and `data-layout-mode` on every run (`classList.remove` of an absent
 * class counts), and each rewrite is delivered as a record; treating it as a
 * change made the layout observers re-run the layout on every animation frame
 * for as long as the page was open (patch 8). A record without `oldValue`
 * (not observed with `attributeOldValue`) is judged changed.
 * @param {MutationRecord} record Observed mutation.
 */
export function isUnchangedRewrite(record) {
  return (
    record.type === 'attributes' &&
    record.oldValue !== undefined &&
    record.oldValue === record.target?.getAttribute?.(record.attributeName)
  );
}
