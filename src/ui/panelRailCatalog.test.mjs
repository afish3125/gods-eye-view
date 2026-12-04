import test from 'node:test';
import assert from 'node:assert/strict';
import { isUnchangedRewrite } from './panelRailCatalog.js';

const record = (oldValue, now, type = 'attributes') => ({
  type,
  attributeName: 'class',
  oldValue,
  target: { getAttribute: () => now },
});

test('an attribute rewritten to the value it had is not a change', () => {
  assert.equal(isUnchangedRewrite(record('ui-scroll', 'ui-scroll')), true);
  // Absent before and still absent (a removeAttribute on a bare element).
  assert.equal(isUnchangedRewrite(record(null, null)), true);
});

test('a real change, an unobserved old value and other record types count as changes', () => {
  assert.equal(
    isUnchangedRewrite(record('ui-scroll', 'ui-scroll open')),
    false,
  );
  assert.equal(isUnchangedRewrite(record(null, 'open')), false);
  assert.equal(isUnchangedRewrite(record(undefined, 'ui-scroll')), false);
  assert.equal(isUnchangedRewrite(record('a', 'a', 'childList')), false);
});
