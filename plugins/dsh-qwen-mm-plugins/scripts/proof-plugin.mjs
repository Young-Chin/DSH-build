// Test-only Host row; loaded from the smoke test's isolated invocation overlay.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
export const inject = ['commands', 'agents', 'profileContext'];
export function apply(ctx) {
  async function proof() {
    await ctx.get('loader')?.await();
    assert.equal(ctx.profileContext.name, 'qwen-test');
    const { agent } = await ctx.agents.create({
      sessionId: 'qwen-offline-' + Date.now(), meta: { cwd: process.cwd() }, agentOptions: {},
    });
    await agent.whenIdle();
    const reply = await ctx.commands.execute(agent, '/qwen-mm status', [], new AbortController().signal);
    assert.equal(reply?.result?.kind, 'success');
    assert.match(reply.result.text, /apiKey=NOT configured/);
    const marker = join(process.env.DSH_HOME, 'tools-listed');
    const deadline = Date.now() + 12_000;
    while (!existsSync(marker) && Date.now() < deadline) await delay(50);
    assert.ok(existsSync(marker), 'offline stdio server never received tools/list');
    console.log('QWEN_NATIVE_OK');
  }
  proof().then(() => ctx.get('appExit')(0), error => { console.error(error); ctx.get('appExit')(1); });
}
