// Modified by DSH-build: verify migration detection does not rewrite YAML.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hasLegacyInsert } from '../lib/install-profile.js';

test('recognizes the old installer insert with custom options', () => {
  assert.equal(hasLegacyInsert("# user file\n- insert:\n    - id: custom\n      name: 'dsh-qwen-mm-plugins' # ours\n      config: {baseUrl: custom}\n"), true);
});
test('allows unrelated inserts and the bundle row’s ordinary override', () => {
  assert.equal(hasLegacyInsert('- insert:\n    - id: other\n      name: other\n- id: qwen-mm-plugins\n  disabled: true\n'), false);
});
