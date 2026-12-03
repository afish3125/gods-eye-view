<script setup>
import { storeToRefs } from 'pinia';
import { t } from '../../i18n/index.js';
import { usePointerReticleStore } from '../stores/pointerReticle.js';
import PhoneTabBar from './panels/PhoneTabBar.vue';

// Where the user pointed (PointerReticle).
const { reticles } = storeToRefs(usePointerReticleStore());
</script>

<template>
  <!-- The command dock: the Omnibar and the phone tab bar (the voice control is gone in the Jarvis fork) -->
  <div id="command-dock" class="ui-scroll" :aria-label="t('Search')">
  <PhoneTabBar />
  <Teleport to="body">
    <div v-for="reticle in reticles" :key="reticle.owner.key" class="gev-pointer-reticle" aria-hidden="true" :hidden="!reticle.visible" :data-target="reticle.target" :style="{ left: `${reticle.left}px`, top: `${reticle.top}px` }"></div>
  </Teleport>
  </div>
</template>
