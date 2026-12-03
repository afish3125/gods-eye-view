<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { storeToRefs } from 'pinia';
import { useHudStore } from '../stores/hud.js';
import { vRootClass } from '../rail/rootClass.js';
import { vTextData } from '../rail/textData.js';

// The readouts, visibility, layout variant and colors IntelHUD publishes.
const hudStore = useHudStore();
const { hud } = storeToRefs(hudStore);
// The corners and edges render from mount, before IntelHUD presents them:
// the panel layout controllers register them as obstacles synchronously,
// right after IntelHUD is built.
const EMPTY = Object.freeze({ vessel: {}, sensor: [], recShown: null });
const view = computed(() => hud.value ?? EMPTY);
// Whether the HUD is on screen: a stylesheet can give #intel-hud or a parent
// `display: none` (the Cockpit does). IntelHUD does no readout work while it
// is not, and shows current readouts as soon as it is again. A resize
// observer reports the box appearing and going; it runs after layout, so
// asking for the box costs no extra layout.
const root = ref(null);
let observer = null;
onMounted(() => {
  const el = root.value;
  const Observer = el?.ownerDocument?.defaultView?.ResizeObserver;
  // Without one there is no telling: the HUD works as if displayed.
  if (!Observer) {
    hudStore.setDisplayed(true);
    return;
  }
  observer = new Observer(() =>
    hudStore.setDisplayed(el.getClientRects().length > 0),
  );
  observer.observe(el);
});
// A view that goes leaves the HUD at rest until a mounted view reports it
// displayed.
onBeforeUnmount(() => {
  observer?.disconnect();
  observer = null;
  hudStore.setDisplayed(false);
});
</script>

<template>
  <div
    id="intel-hud"
    ref="root"
    :class="{ active: hud?.active }"
    v-root-class="{
      'hud-minimal-active': Boolean(hud?.active) && hud?.variant === 'minimal',
      'hud-tactical-active':
        Boolean(hud?.active) && hud?.variant === 'tactical',
    }"
    :data-variant="hud?.variant"
    :data-hud-style="hud?.style"
    :data-time-state="hud?.timeState"
    :data-caret="hud?.caret"
    :data-recording="hud?.recording ? 'on' : undefined"
    :data-identity-accent="hud?.identityAccent ? 'on' : undefined"
    :style="hud?.colors ?? undefined"
  >
    <div class="hud-corner hud-top-right">
      <div class="hud-content" style="text-align: right">
        <div class="hud-readout"><div class="hud-rec"><span id="hud-rec-dot" :style="view.recShown === null ? undefined : { visibility: view.recShown ? 'visible' : 'hidden' }">●</span><template v-if="view.rec">{{ ' ' }}<span class="hud-rec-label">{{ view.rec }}</span>{{ '  ' }}</template><span id="hud-timestamp" v-text-data="view.timestamp"></span></div></div>
        <div class="hud-readout"><div class="hud-orbital">{{ view.orbital }}</div></div>
      </div>
    </div>
    <div class="hud-corner hud-bottom-left">
      <div class="hud-content">
        <div class="hud-readout"><div id="hud-latlon" v-text-data="view.latlon"></div></div>
      </div>
    </div>
    <div class="hud-corner hud-bottom-right">
      <div class="hud-content" style="text-align: right">
        <div class="hud-readout"><div id="hud-alt" v-text-data="view.alt"></div></div>
        <div class="hud-readout"><div id="hud-ais-vessel" :class="['hud-ais-vessel', { active: view.vessel.active }]" v-text-data="view.vessel.text"></div></div>
      </div>
    </div>
  </div>
</template>
