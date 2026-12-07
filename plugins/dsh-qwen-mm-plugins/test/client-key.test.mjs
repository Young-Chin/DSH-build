// DSH-build: exercise the credential form without a browser or credential provider.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';

for (const success of [true, false]) test(`key field forgets draft on submit (success=${success})`, async () => {
  const state = [], effects = [];
  let cursor, Section;
  const react = {
    createElement: (tag, props, ...children) => ({ tag, props, children }),
    useState(initial) {
      const i = cursor++;
      if (!(i in state)) state[i] = initial;
      return [state[i], next => { state[i] = typeof next === 'function' ? next(state[i]) : next; }];
    },
    useEffect: effect => effects.push(effect),
    useCallback: fn => fn,
  };
  let entry;
  vm.runInNewContext(readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8'), {
    window: { __ModuleLoader__: { load: v => { entry = v; } } }, setTimeout() {},
  });
  const client = entry.factory(() => react);
  client.apply({ get() {}, slots: { inject: (_, fn) => fn(), register: (_, section) => { Section = section; } } });
  const secret = 'synthetic-draft-only';
  let finish, saved;
  const api = { credentials: {
    async describe() { return { ok: true, value: { QMP_DASHSCOPE_API_KEY: { configured: true } } }; },
    set(_ref, value) { saved = value; return new Promise(resolve => { finish = resolve; }); },
  } };
  const render = () => { cursor = 0; effects.length = 0; return Section({ api, sessions: {} }); };
  const card = () => {
    const element = render().children.find(el => el?.props?.k);
    return element.tag(element.props);
  };
  const controls = () => card().children[1].children;
  render(); await effects[0](); await new Promise(setImmediate);
  const [input] = controls();
  assert.equal(input.props.type, 'password');
  assert.equal(input.props.value, '');
  input.props.onChange({ target: { value: secret } });
  controls()[1].props.onClick();
  assert.equal(saved, secret);
  assert.equal(controls()[0].props.value, '', 'blank before the RPC completes');
  finish(success ? { ok: true } : { ok: false, error: { message: secret } });
  await new Promise(setImmediate);
  assert.equal(controls()[0].props.value, '');
  assert.ok(!JSON.stringify(state).includes(secret), 'no plaintext draft or echoed remote error retained');
});
