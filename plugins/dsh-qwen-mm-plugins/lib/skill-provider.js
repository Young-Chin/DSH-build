// Packaged skill provider: serves the bundled `skills/` directories through
// the DSH skill registry.
import { BUNDLED_SKILL_RANK } from '@deepseek-ai/dsh-skill';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

export function parseFrontmatter(text) {
  const match = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  const meta = {};
  if (match) {
    for (const line of match[1].split('\n')) {
      const idx = line.indexOf(':');
      if (idx > 0) meta[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
    }
    return { meta, body: text.slice(match[0].length) };
  }
  return { meta, body: text };
}

export class PackagedSkillProvider {
  constructor(root) {
    this.name = 'qwen-mm-plugins';
    this.root = root;
  }

  async list() {
    let entries = [];
    try {
      entries = await readdir(this.root, { withFileTypes: true });
    } catch {
      return [];
    }
    const out = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const dir = join(this.root, entry.name);
      const skillFile = join(dir, 'SKILL.md');
      let text;
      try {
        text = await readFile(skillFile, 'utf8');
      } catch {
        continue;
      }
      const { meta } = parseFrontmatter(text);
      out.push({
        name: meta.name ?? entry.name,
        description: meta.description ?? '',
        ...(meta.whenToUse ? { whenToUse: meta.whenToUse } : {}),
        source: 'bundled',
        provider: this.name,
        rank: BUNDLED_SKILL_RANK,
        locator: { path: skillFile },
        path: skillFile,
        invocation: { modelInvocable: true, userInvocable: true },
        resourceBase: { kind: 'directory', path: dir },
      });
    }
    return out;
  }

  async get(candidate) {
    const file = candidate.locator?.path ?? candidate.path;
    let text;
    try {
      text = await readFile(file, 'utf8');
    } catch {
      return undefined;
    }
    const { body } = parseFrontmatter(text);
    return {
      name: candidate.name,
      description: candidate.description,
      ...(candidate.whenToUse ? { whenToUse: candidate.whenToUse } : {}),
      content: body,
      path: file,
      source: candidate.source,
      provider: this.name,
      invocation: candidate.invocation,
      resourceBase: candidate.resourceBase,
    };
  }
}
