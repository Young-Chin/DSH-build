import { realpath } from 'node:fs/promises';
import { isAbsolute, relative, sep } from 'node:path';
import { checkMemory } from './check.js';
import { createSkillProvider, SKILL_NAME } from './skill-provider.js';

export const name = 'dsh-agent-memory';
export const inject = ['skills', 'commands', 'workingDirectory'];
const error = text => ({ kind: 'error', text });
const SHOW = 12;

async function skillSource(ctx, agent, cwd, signal) {
  try {
    const catalog = await ctx.skills.snapshot({ cwd, scope: agent, signal });
    if (!catalog.complete) return '未知（技能目录不完整）';
    const winner = catalog.skills.find(skill => skill.name === SKILL_NAME);
    return winner ? winner.source + ' / ' + winner.provider : '未发现';
  } catch {
    signal.throwIfAborted();
    return '未知（技能目录不可用）';
  }
}

function report({ files, issues, chain, omittedIssues = 0 }, skill) {
  const lines = [
    '记忆检查：' + files.length + ' 份索引，' + chain.indexBytes + ' 字节，' + (issues.length + omittedIssues) + ' 个问题。',
    '生效技能 ' + SKILL_NAME + '：' + skill + '。',
    '宿主指令链：启用状态、实际预算与截断情况未知；文件大小不等于已加载量。',
  ];
  for (const { file, bytes } of files.slice(0, SHOW)) lines.push(file + '：' + bytes + ' 字节');
  if (files.length > SHOW) lines.push('另有 ' + (files.length - SHOW) + ' 份索引未列出。');
  for (const { file, line, code, message } of issues.slice(0, SHOW)) {
    lines.push(file + ':' + line + ' [' + code + '] ' + message);
  }
  const rest = omittedIssues + Math.max(0, issues.length - SHOW);
  if (rest) lines.push('另有 ' + rest + ' 个问题未展开。');
  return { kind: 'success', text: lines.join('\n') };
}

export function apply(ctx) {
  ctx.skills.registerProvider(createSkillProvider);
  ctx.commands.register({
    name: 'memory', description: '只读检查当前工作区的记忆索引', recordInput: false, input: { hint: 'check' },
    async handler({ rawInput, agent, signal }) {
      if (rawInput.trim() !== 'check') return error('用法：/memory check（不接受路径）。');
      // DSH attaches workspace sessions by validating header.cwd against the workspace root.
      // The effective cwd is a separate, mutable session projection, not a command argument.
      const session = agent?.session;
      const original = session?.header?.cwd;
      if (typeof original !== 'string' || !isAbsolute(original)) return error('无法确定会话工作区，未执行检查。');
      try {
        const current = ctx.workingDirectory.get(session);
        if (typeof current !== 'string' || !isAbsolute(current)) return error('无法确定会话当前目录，未执行检查。');
        const [root, cwd] = await Promise.all([realpath(original), realpath(current)]);
        const rel = relative(root, cwd);
        if (rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel)) {
          return error('会话当前目录在工作区之外，未执行检查。');
        }
        signal.throwIfAborted();
        const result = await checkMemory(root, { cwd });
        return report(result, await skillSource(ctx, agent, cwd, signal));
      } catch {
        signal.throwIfAborted();
        return error('记忆检查失败：请确认会话目录及索引可读。');
      }
    },
  });
}
