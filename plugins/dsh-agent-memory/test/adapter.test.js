import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { apply, inject } from '../lib/index.js';

function host(root, cwd) {
  const registrations = [], lookups = [];
  const agent = { session: { header: { cwd: root } } };
  let command, provider;
  apply({
    commands: { register(def) { registrations.push('command'); command = def; } },
    skills: {
      registerProvider(make) { registrations.push('provider'); provider = make({}); },
      async snapshot(options) {
        assert.equal(options.scope, agent);
        assert.equal(options.cwd, await realpath(cwd));
        lookups.push(options);
        return { complete: true, skills: [{ name: 'agents-md-style', source: 'project-dsh', provider: 'filesystem' }] };
      },
    },
    workingDirectory: { get(session) { assert.equal(session, agent.session); return cwd; } },
  });
  const signal = new AbortController().signal;
  const run = (rawInput, overrides = {}) => command.handler({
    commandId: 'memory-check-test', rawInput, agent, attachments: [], signal, ...overrides,
  });
  return { command, provider, registrations, run, lookups, signal };
}

test('only a human command and lower-priority bundled provider are registered', async () => {
  const { command, provider, registrations } = host();
  assert.deepEqual(new Set(inject), new Set(['commands', 'skills', 'workingDirectory']));
  assert.deepEqual(registrations.sort(), ['command', 'provider']);
  assert.equal(command.name, 'memory');
  assert.equal(command.input.hint, 'check');
  const candidates = await provider.list();
  assert.equal(candidates.length, 1);
  const [candidate] = candidates;
  assert.equal(candidate.name, 'agents-md-style');
  assert.equal(candidate.source, 'bundled');
  assert.equal(candidate.rank, 600); // project-dsh = 100; DSH chooses the lowest rank.
  const skill = await provider.get(candidate);
  assert.match(skill.content, /^# /);
  assert.ok(skill.description);
  assert.equal(await provider.get({ ...candidate, locator: '/untrusted' }), undefined);
});

test('command uses the immutable root and the effective session cwd, not sibling scopes', async t => {
  const root = await mkdtemp(join(tmpdir(), 'memory-scope-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const cwd = join(root, 'app'), sibling = join(root, 'other');
  await mkdir(cwd); await mkdir(sibling);
  await writeFile(join(root, 'AGENTS.md'), '# 工作区\n');
  const entry = '- [P1] **决定**：下次核对。→ [依据](notes/example.md)\n';
  await writeFile(join(cwd, 'AGENTS.md'), '# 子项目\n' + entry);
  await writeFile(join(sibling, 'AGENTS.md'), entry);
  const { run, lookups, signal } = host(root, cwd);
  const result = await run('check');
  assert.equal(result.kind, 'success', result.text);
  assert.match(result.text, /2 份索引/);
  assert.ok(result.text.includes('app/AGENTS.md:2 [missing-date]'), result.text);
  assert.ok(result.text.includes('project-dsh / filesystem'));
  assert.ok(!result.text.includes('other/'));
  assert.equal(lookups[0].signal, signal);
});

test('unknown root or current directory and path arguments fail closed', async () => {
  for (const [root, cwd, input] of [[undefined, tmpdir(), 'check'], ['relative', tmpdir(), 'check'], [tmpdir(), undefined, 'check'], [tmpdir(), tmpdir(), 'check ../elsewhere']]) {
    const { run, lookups } = host(root, cwd);
    assert.equal((await run(input, { cwd: tmpdir(), workspace: { root: tmpdir() } })).kind, 'error');
    assert.equal(lookups.length, 0);
  }
});

test('outside cwd, including a symlink alias, is rejected before skill discovery', async t => {
  const base = await mkdtemp(join(tmpdir(), 'memory-boundary-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  const root = join(base, 'workspace'), other = join(base, 'workspace-other'), alias = join(root, 'alias');
  await mkdir(root); await mkdir(other); await symlink(other, alias, 'dir');
  for (const cwd of [other, alias]) {
    const { run, lookups } = host(root, cwd);
    const result = await run('check');
    assert.equal(result.kind, 'error');
    assert.match(result.text, /工作区之外/);
    assert.equal(lookups.length, 0);
  }
});
