// Deterministic host-plugin tests: Config schema, credential → MCP mount env,
// credentials/updated live switch, bundled skill provider, command
// registration, and legacy config-file key migration into the credential
// store. (Full MCP child integration is covered by the dry-boot procedure in
// the README: the bare-cordis context does not drive mcp-client's subprocess
// lifecycle the way the real Host does.)
import { strict as assert } from 'node:assert';
import { writeFile, unlink, rm, mkdir, chmod } from 'node:fs/promises';
import { join } from 'node:path';
import { apply, Config, CREDENTIAL_REF, PackagedSkillProvider } from '../lib/index.js';

const MODELS_FILE = '/tmp/qmp-models-test.json';
await rm(MODELS_FILE, { force: true });
// Hermetic venv: spawnSpec() prefers an existing venv binary over uvx, so the
// mount-command assertion must not depend on any real machine's venv path.
const VENV_DIR = '/tmp/qmp-venv-test';
await rm(VENV_DIR, { recursive: true, force: true });
await mkdir(join(VENV_DIR, 'bin'), { recursive: true });
await writeFile(join(VENV_DIR, 'bin', 'qwen-mm-plugins-api'), '#!/bin/sh\nexit 0\n');
// Capability probes spawn `python -c "import …"` and check the exit code; a
// stub interpreter plus the search console script make "installed but not
// mounted" reproducible without a real venv.
await writeFile(join(VENV_DIR, 'bin', 'python'), '#!/bin/sh\nexit 0\n');
await writeFile(join(VENV_DIR, 'bin', 'qwen-mm-plugins-search'), '#!/bin/sh\nexit 0\n');
for (const stub of ['qwen-mm-plugins-api', 'python', 'qwen-mm-plugins-search']) {
  await chmod(join(VENV_DIR, 'bin', stub), 0o755);
}

// ── 1. Config schema ────────────────────────────────────────────────────────
const cfg = Config({
  venvPath: VENV_DIR,
  gitTag: 'qwen-mm-plugins-api-v1.0.3',
  modelsFilePath: MODELS_FILE,
});
assert.equal(cfg.serverName, 'qwen-mm-plugins-api');
assert.equal(cfg.vlModel, 'qwen3.7-plus');
console.log('[1] Config schema OK');

// ── shared stub machinery ───────────────────────────────────────────────────
function makeCtx(initialCredential) {
  const stored = { [CREDENTIAL_REF]: initialCredential ?? '' };
  const onHandlers = {};
  const ctx = {
    logger: console,
    credentials: {
      resolve: async (ref) => (stored[String(ref)] ? { value: stored[String(ref)], source: 'test' } : undefined),
      describe: async (ref) => ({ configured: Boolean(stored[String(ref)]), writable: true }),
      set: async (ref, value) => {
        stored[String(ref)] = value;
        onHandlers['credentials/updated']?.(ref);
      },
    },
    on: (name, cb) => ((onHandlers[name] = cb), () => {}),
    plugin(_entry, config) {
      ctx.lastMount = config;
      ctx.mounts.push(config);
      return Promise.resolve({ dispose: async () => {} });
    },
    effect() {
      return () => {};
    },
    skills: { registerProvider: (fn) => (ctx.skillFactory = fn) },
    commands: { register: (cmd) => (ctx.command = cmd) },
    sessionProjections: { register: (unit) => (ctx.projections[unit.key] = unit) },
    lastMount: null,
    mounts: [],
    skillFactory: null,
    command: null,
    projections: {},
  };
  return ctx;
}

// ── 2. apply(): credential → MCP mount env, skills, command ─────────────────
const ctx = makeCtx('sk-test-123');
await apply(ctx, cfg);
assert.ok(ctx.lastMount, 'mount happened');
assert.equal(ctx.lastMount.serverName, 'qwen-mm-plugins-api');
assert.equal(ctx.lastMount.env.DASHSCOPE_API_KEY, 'sk-test-123');
assert.equal(ctx.lastMount.env.QWEN_MM_API_VL_MODEL, 'qwen3.7-plus');
assert.equal(ctx.lastMount.command, join(VENV_DIR, 'bin', 'qwen-mm-plugins-api'));
assert.equal(ctx.lastMount.cwd, process.cwd());
assert.ok(ctx.skillFactory, 'skill provider registered');
assert.equal(ctx.command.name, 'qwen-mm');
console.log('[2] apply wiring OK (mount env carries credential + model defaults)');

// ── 3. bundled skill provider: list + get ───────────────────────────────────
const provider = ctx.skillFactory();
const skills = await provider.list();
assert.ok(skills.length >= 1, 'at least one bundled skill');
const apiSkill = skills.find((s) => s.name === 'qwen-mm-plugins-api');
assert.ok(apiSkill, 'qwen-mm-plugins-api skill discovered');
const def = await provider.get(apiSkill);
assert.ok(def.content.includes('#'), 'skill body loaded');
assert.equal(def.provider, 'qwen-mm-plugins');
console.log('[3] skill provider OK:', skills.map((s) => s.name).join(', '));

// ── 4. credentials/updated triggers live remount ────────────────────────────
await ctx.credentials.set(CREDENTIAL_REF, 'sk-test-456');
await new Promise((r) => setTimeout(r, 450)); // debounce is 200ms
assert.equal(ctx.lastMount.env.DASHSCOPE_API_KEY, 'sk-test-456', 'remounted child carries the new key');
console.log('[4] credentials/updated remounts child with new env OK');

// ── 5. legacy config-file key migration into the credential store ───────────
const legacy = '/tmp/qmp-legacy-config-test';
await writeFile(legacy, 'DASHSCOPE_API_KEY=sk-legacy-999\n');
const ctx2 = makeCtx('');
await apply(
  ctx2,
  Config({ venvPath: VENV_DIR, configFilePath: legacy, modelsFilePath: MODELS_FILE }),
);
await new Promise((r) => setTimeout(r, 600));
assert.equal(ctx2.lastMount.env.DASHSCOPE_API_KEY, 'sk-legacy-999', 'migrated key reaches the child env');
console.log('[5] legacy config key migration OK');
await unlink(legacy);

// ── 6. capability projection + command surface ──────────────────────────────
const ctx3 = makeCtx('sk-test');
await apply(ctx3, cfg);
const capsProjection = ctx3.projections['qwen-mm-caps'];
assert.ok(capsProjection, 'qwen-mm-caps projection registered');
assert.equal(capsProjection.stateVersion, 2, 'command-lifecycle fold invalidates old projection checkpoints');
assert.equal(typeof capsProjection.stateSchema.parse, 'function', 'projection state uses a Zod schema');
assert.equal(typeof capsProjection.wire?.viewSchema.parse, 'function', 'DSH 0.2.2 publishes only via wire');
const snapshot = capsProjection.init();
assert.deepEqual(capsProjection.wire.viewSchema.parse(capsProjection.wire.view(snapshot)), snapshot, 'projection snapshot passes its wire schema');
assert.equal(snapshot.caps.length, 8, '8 capabilities listed');
const byId = Object.fromEntries(snapshot.caps.map((c) => [c.id, c]));
assert.equal(byId.api.mounted, true, 'api is mounted by default');
assert.equal(byId.api.core, true, 'api is the plugin core');
assert.equal(byId['edu-agent'].skillOnly, true, 'edu-agent is skill-only');
for (const c of snapshot.caps) {
  assert.equal(typeof c.installed, 'boolean');
  assert.equal(typeof c.mounted, 'boolean');
}
const folded = capsProjection.apply(snapshot, { type: 'command/run', data: { name: 'qwen-mm', args: 'caps' } });
assert.ok(folded !== snapshot, 'command/run event (data.name) re-folds status');
const notFolded = capsProjection.apply(snapshot, { type: 'command/run', name: 'qwen-mm' });
assert.equal(notFolded, snapshot, 'wrong event shape does not refold');
const doneFolded = capsProjection.apply(snapshot, {
  type: 'command/done',
  data: { commandId: 'command-test', kind: 'success' },
});
assert.ok(doneFolded !== snapshot, 'command/done re-folds post-effect capability status');
console.log('[6] capability projection OK (8 caps; built-in command lifecycle re-fold)');

const capsText = (await ctx3.command.handler({ rawInput: 'caps' })).text;
for (const id of ['core', 'api', 'search', 'video-memory', 'video-edit', 'blender', 'freecad', 'edu-agent']) {
  assert.ok(capsText.includes(id), `caps output mentions ${id}`);
}
const disableApi = await ctx3.command.handler({ rawInput: 'disable api' });
assert.equal(disableApi.kind, 'error', 'core capability cannot be disabled');
const installUnknown = await ctx3.command.handler({ rawInput: 'install bogus' });
assert.equal(installUnknown.kind, 'error', 'unknown capability rejected');
console.log('[7] command surface OK (caps / disable guard / install guard)');

// ── 8. the exact flows the user exercised: enable / disable cycles ──────────
const appended = [];
const agentStub = { session: { append: (type, data) => appended.push({ type, data }) } };
// search is "installed but not mounted" in the real venv (binary exists).
const mountsBefore = ctx3.mounts.length;
const disableIdle = await ctx3.command.handler({ agent: agentStub, rawInput: 'disable search' });
assert.equal(disableIdle.kind, 'success');
assert.ok(disableIdle.text.includes('nothing to disable'), 'disabling an idle capability reports the truth');
assert.equal(ctx3.mounts.length, mountsBefore, 'no mount churn on idle disable');

const enableSearch = await ctx3.command.handler({ agent: agentStub, rawInput: 'install search' });
assert.equal(enableSearch.kind, 'success');
assert.equal(ctx3.mounts.length, mountsBefore + 1, 'enable mounts the capability server');
assert.equal(ctx3.mounts[ctx3.mounts.length - 1].serverName, 'qwen-mm-plugins-search');

const disableLive = await ctx3.command.handler({ agent: agentStub, rawInput: 'disable search' });
assert.equal(disableLive.kind, 'success');
assert.ok(disableLive.text.includes('stopped and its tools removed'), 'disabling a mounted capability stops it');
assert.deepEqual(appended, [], 'plugin never appends out-of-tree event types to the durable session log');
console.log('[8] enable/disable lifecycle OK (without custom durable events)');

// ── 9. model configuration card surface ─────────────────────────────────────
const modelsProjection = ctx3.projections['qwen-mm-models'];
assert.ok(modelsProjection, 'qwen-mm-models projection registered');
assert.equal(typeof modelsProjection.wire?.viewSchema.parse, 'function', 'models projection publishes via wire');
assert.equal(modelsProjection.stateVersion, 2, 'catalog-carrying state bumps the checkpoint version');
const initialModels = modelsProjection.init();
assert.deepEqual(initialModels, { vl: 'qwen3.7-plus', omni: 'qwen3.5-omni-plus', options: [], rev: 0 }, 'defaults when no models file exists');
assert.ok(ctx3.command.input && typeof ctx3.command.input.hint === 'string', 'command declares an input hint so arguments are intercepted by the composer');

const modelsText = (await ctx3.command.handler({ rawInput: 'model' })).text;
assert.ok(modelsText.includes('vl=qwen3.7-plus') && modelsText.includes('omni=qwen3.5-omni-plus'), 'model command reports defaults');

const setVl = await ctx3.command.handler({ rawInput: 'model set vl qwen-vl-max' });
assert.equal(setVl.kind, 'success', 'model set vl succeeds');
await new Promise((r) => setTimeout(r, 450)); // remount debounce is 200ms
assert.equal(ctx3.lastMount.env.QWEN_MM_API_VL_MODEL, 'qwen-vl-max', 'remounted child carries the new VL model');

const setBad = await ctx3.command.handler({ rawInput: 'model set bogus x' });
assert.equal(setBad.kind, 'error', 'unknown model kind rejected');
const setInvalid = await ctx3.command.handler({ rawInput: 'model set vl "bad id!"' });
assert.equal(setInvalid.kind, 'error', 'invalid model id rejected');

const afterModels = modelsProjection.apply(initialModels, { type: 'command/done', data: { commandId: 'c', kind: 'success' } });
assert.equal(afterModels.vl, 'qwen-vl-max', 'models projection re-folds post-effect value');
console.log('[9] model card surface OK (get/set via command, projection re-fold, live remount)');

await rm(MODELS_FILE, { force: true });
await rm(VENV_DIR, { recursive: true, force: true });
console.log('ALL TESTS PASSED');
