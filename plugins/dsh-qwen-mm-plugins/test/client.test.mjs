// DSH-build modification: exercise the current settings registration contract.
// Client bundle smoke test: executes lib/client.js in a VM with a stubbed
// window.__ModuleLoader__ and a stubbed react, then runs exports.apply
// against a stub client ctx to assert the settings.section registration.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { strict as assert } from 'node:assert';

const code = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8');
const loaded = {};
const sandbox = { window: { __ModuleLoader__: { load: (entry) => (loaded.entry = entry) } } };
vm.createContext(sandbox);
vm.runInContext(code, sandbox);

assert.ok(loaded.entry, 'bundle registered via __ModuleLoader__');
assert.equal(loaded.entry.id, 'dsh-qwen-mm-plugins');

const react = {
  createElement: (tag, props, ...children) => ({ tag, props, children }),
  useState: (init) => [init, () => {}],
  useEffect: () => {},
  useCallback: (fn) => fn,
};
const clientExports = loaded.entry.factory((name) => {
  if (name === 'react') return react;
  throw new Error('unexpected require: ' + name);
});

assert.deepEqual([...clientExports.inject], ['slots', 'sessions', 'remote', 'remote.credentials']);
assert.equal(typeof clientExports.apply, 'function');

const registered = [];
const ctx = {
  get: (name) => {
    if (name === 'remote') return { credentials: { describe: async () => ({ ok: true, value: {} }) } };
    if (name === 'sessions') return {};
    return undefined;
  },
  slots: {
    inject: (_slot, fn) => fn(),
    register: (entry, component) => registered.push({ entry, component }),
  },
};
clientExports.apply(ctx);

assert.equal(registered.length, 1, 'exactly one slot registration');
const { entry, component } = registered[0];
assert.equal(entry.name, 'settings.section');
assert.equal(entry.id, 'qwen-mm-plugins');
assert.equal(entry.order, 50);
assert.equal(typeof entry.label, 'function');
assert.equal(typeof entry.label(), 'string');
assert.equal(typeof entry.inject, 'function');
const injected = entry.inject();
assert.ok(injected.api && injected.sessions, 'section receives remote api + sessions');
assert.equal(typeof component, 'function');
console.log('client bundle registration OK (settings.section id=qwen-mm-plugins, order=50)');
