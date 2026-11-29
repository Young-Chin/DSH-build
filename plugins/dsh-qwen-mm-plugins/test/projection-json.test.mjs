import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { CapabilityManager } from '../lib/capability-manager.js';
import { registerProjection } from '../lib/projection.js';

for (const phase of ['idle', 'installing', 'failed']) {
  test(`capability projection survives lossless JSON transport while ${phase}`, () => {
    const manager = new CapabilityManager({}, { venvPath: '' }, () => ({}));
    if (phase === 'installing') manager.installState.set('api', 'installing');
    if (phase === 'failed') manager.installState.set('api', { error: 'installation failed' });
    let projection;
    registerProjection({ sessionProjections: { register(value) { projection = value; } } },
      () => manager.statusOfAll());
    const state = projection.stateSchema.parse(projection.init());
    const view = projection.wire.viewSchema.parse(projection.wire.view(state));
    const summary = { projections: { values: { 'qwen-mm-caps': view } } };
    assert.deepEqual(JSON.parse(JSON.stringify(summary)), summary,
      'session summary must cross JSON without dropping undefined properties');
    const api = view.caps.find((cap) => cap.id === 'api');
    assert.equal(api.installing, phase === 'installing');
    if (phase === 'failed') assert.equal(api.installError, 'installation failed');
    else assert.equal(Object.hasOwn(api, 'installError'), false);
  });
}
