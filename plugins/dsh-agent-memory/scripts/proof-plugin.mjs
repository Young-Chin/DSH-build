// Loaded by native-smoke only, via an invocation overlay in its fresh profile.
import assert from 'node:assert/strict';
import { join } from 'node:path';

export const inject = ['pluginManager', 'commands', 'skills', 'agents', 'workingDirectory', 'profileContext'];
export function apply(ctx) {
  async function proof() {
    await ctx.get('loader')?.await();
    const { DSH_HOME: home, MEMORY_SMOKE_HOME: expected, MEMORY_SMOKE_MODE: mode } = process.env;
    assert.ok(expected && expected === home);
    assert.equal(ctx.profileContext.dir, join(expected, 'profiles', 'memory-test'));
    const manager = ctx.pluginManager;
    const bundle = (await manager.listBundles()).find(b => b.name === 'dsh-agent-memory');
    assert.ok(bundle?.installed && !bundle.error);
    assert.equal(bundle.rows.length, 1);
    const [row] = bundle.rows;
    assert.equal(row.moduleName, bundle.name);
    for (const meta of [bundle.meta, row.meta]) {
      assert.ok(!meta.error && meta.icon);
      assert.equal(meta.title.en, 'Workspace memory');
      assert.equal(meta.title.zh, '工作区记忆');
      assert.ok(meta.description.en.includes('/memory check') && meta.description.zh.includes('/memory check'));
    }
    const resultOK = result => assert.ok(['applied', 'restart-required'].includes(result.application), JSON.stringify(result));
    if (mode === 'bundle-off') {
      assert.equal(bundle.enabled, false);
      assert.ok(!row.entryId);
    } else if (mode === 'disable-bundle') {
      resultOK(await manager.setBundleEnabled(bundle.name, false));
    } else if (mode === 'disable-row') {
      resultOK(await manager.setPluginEnabled(row.entryId, false));
    } else if (mode === 'row-off') {
      const plugin = (await manager.listPlugins()).find(p => p.entryId === row.entryId);
      assert.equal(plugin?.enabled, false);
    } else {
      assert.ok(bundle.enabled && row.entryId);
      const cwd = process.cwd();
      const { agent } = await ctx.agents.create({ sessionId: 'session-proof-' + Date.now(), meta: { cwd }, agentOptions: {} });
      await agent.whenIdle();
      const signal = new AbortController().signal;
      const skill = await ctx.skills.get('agents-md-style', { cwd, scope: agent, signal });
      const reply = await ctx.commands.execute(agent, '/memory check', [], signal);
      assert.ok(skill?.content.includes('200'));
      assert.equal(reply?.result.kind, 'success');
      assert.ok(reply.result.text.includes('0 个问题'));
      assert.ok(reply.result.text.includes(mode === 'bundled' ? 'bundled / dsh-agent-memory' : 'project-dsh'));
    }
    console.log('NATIVE_MEMORY_PROOF ' + mode);
  }
  proof().then(() => ctx.get('appExit')(0), error => { console.error(error); ctx.get('appExit')(1); });
}
