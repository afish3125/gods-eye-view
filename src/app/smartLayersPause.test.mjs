import '../testSupport/registerDom.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { nextTick } from 'vue';
import { createSmartLayersController } from '../smartLayers/controller.js';
import { LAYER_POLICY, SETTLE_MS } from '../smartLayers/policy.js';
import {
  isCoreSmartLayersPaused,
  observeCoreSmartLayersPause,
} from './smartLayersPause.js';

function minimalControllerHarness(pausedFn) {
  const rows = new Map(
    Object.keys(LAYER_POLICY).map((id) => [
      id,
      {
        id,
        enabled: ['flights', 'satellites', 'ais-live-vessels'].includes(id),
        lifecycleState: 'idle',
        showInTogglePanel: true,
        stats: { lastUpdate: 1 },
      },
    ]),
  );
  const manager = {
    getAll: () => [...rows.values()].map((r) => ({ ...r })),
    isEnabled: (id) => Boolean(rows.get(id)?.enabled),
    async setEnabled(id, next) {
      const row = rows.get(id);
      if (row) row.enabled = Boolean(next);
      return true;
    },
  };
  const camera = {
    flying: false,
    pose: () => ({ lat: 42.36, lon: -71.06, height: 3_500_000 }),
    viewRectangle: () => null,
    on: () => () => {},
  };
  const mem = new Map();
  return {
    manager,
    controller: createSmartLayersController({
      manager,
      camera,
      paused: pausedFn,
      storage: {
        getItem: (k) => (mem.has(k) ? mem.get(k) : null),
        setItem: (k, v) => mem.set(k, String(v)),
      },
      startLayerIds: ['flights', 'satellites', 'ais-live-vessels'],
    }),
  };
}
