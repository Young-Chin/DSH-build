import { strict as assert } from 'node:assert';
import { selectPnpmRunner, upsertPluginPatch } from '../lib/install-profile.js';

assert.deepEqual(selectPnpmRunner((name) => name === 'pnpm'), {
  command: 'pnpm',
  prefixArgs: [],
});
assert.deepEqual(selectPnpmRunner((name) => name === 'corepack'), {
  command: 'corepack',
  prefixArgs: ['pnpm'],
});
assert.equal(selectPnpmRunner(() => false), undefined);

const options = {
  pluginName: 'dsh-qwen-mm-plugins',
  entryId: 'qwen-mm-plugins',
  venvPath: "/Users/test user/.dsh/mcp-envs/qwen's plugins",
};

const template = [
  '# Your patch layer for this dsh profile, applied after every bundle layer:',
  '# a top-level YAML array of loader patch entries.',
  '[]',
  '',
].join('\n');
const fromTemplate = upsertPluginPatch(template, options);
assert.ok(fromTemplate.startsWith('# Your patch layer'));
assert.ok(!fromTemplate.split('\n').includes('[]'));
assert.equal((fromTemplate.match(/- insert:/g) ?? []).length, 1);
assert.ok(fromTemplate.includes("venvPath: '/Users/test user/.dsh/mcp-envs/qwen''s plugins'"));

const malformed = `${template}${fromTemplate.slice(fromTemplate.indexOf('- insert:'))}`;
const repaired = upsertPluginPatch(malformed, options);
assert.ok(!repaired.split('\n').includes('[]'));
assert.equal((repaired.match(/name: 'dsh-qwen-mm-plugins'/g) ?? []).length, 1);
assert.equal(upsertPluginPatch(repaired, options), repaired, 'second update is byte-for-byte idempotent');

const existing = [
  '- insert:',
  '    - id: another-plugin',
  "      name: 'another-plugin'",
  '',
].join('\n');
const appended = upsertPluginPatch(existing, { ...options, installSource: "file:/tmp/Qwen's source" });
assert.ok(appended.includes("name: 'another-plugin'"));
assert.ok(appended.includes("installSource: 'file:/tmp/Qwen''s source'"));
assert.equal((appended.match(/- insert:/g) ?? []).length, 2);

console.log('installer patch normalization OK');
