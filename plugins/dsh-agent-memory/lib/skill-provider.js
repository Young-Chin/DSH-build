import { readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SKILL_NAME = 'agents-md-style';
const file = fileURLToPath(new URL('../skills/agents-md-style/SKILL.md', import.meta.url));
// DSH 0.2.2 dsh-skill's BUNDLED_SKILL_RANK. Lower numbers win (project-dsh: 100).
const BUNDLED_RANK = 600;

export function createSkillProvider() {
  const name = 'dsh-agent-memory';
  // The package ships one controlled, single-line description in frontmatter.
  // Neither lookup options nor a candidate's locator can select a file to read.
  let cached;
  async function load() {
    if (cached) return cached;
    const text = (await readFile(file, 'utf8')).replaceAll('\r\n', '\n');
    const match = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(text);
    const description = match && /^description:[ 	]+(.+)$/m.exec(match[1])?.[1].trim();
    if (!description || !/^name: agents-md-style$/m.test(match[1])) {
      throw new Error('随包 agents-md-style 的元数据无效。');
    }
    const candidate = {
      name: SKILL_NAME, description, provider: name, source: 'bundled', rank: BUNDLED_RANK,
      path: file, locator: file, resourceBase: { kind: 'directory', path: dirname(file) },
      invocation: { modelInvocable: true, userInvocable: true },
    };
    cached = { candidate, content: text.slice(match[0].length).trimStart() };
    return cached;
  }
  return {
    name,
    async list() { return [(await load()).candidate]; },
    async get(candidate) {
      if (candidate.name !== SKILL_NAME || candidate.locator !== file) return undefined;
      const { candidate: { rank, locator, ...definition }, content } = await load();
      return { ...definition, content };
    },
  };
}
