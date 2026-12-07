// Modified by DSH-build: read-only preflight for the standard DSH bundle.
import { readFile, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';

export const packageName = 'dsh-qwen-mm-plugins';

async function optionalFile(path) {
  try { return await readFile(path, 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return ''; throw error; }
}

/** Recognize the previous installer's row, without parsing or rewriting user YAML. */
export function hasLegacyInsert(text) {
  return text.split(/^(?=-\s)/m).some(block => /^-\s+insert\s*:/m.test(block) &&
    /(?:^|\s)(?:name\s*:\s*['"]?dsh-qwen-mm-plugins|id\s*:\s*['"]?qwen-mm-plugins)(?=['"\s#,}\]]|$)/m.test(block));
}

export async function preflight(dir, source) {
  const text = await optionalFile(join(dir, 'package.json'));
  if (!text) throw Error('Create the target DSH profile first.');
  const manifest = JSON.parse(text);
  if (hasLegacyInsert(await optionalFile(join(dir, 'cordis.patch.yml')))) {
    throw Error('Legacy Qwen insert detected. Migrate it first; see README → Migration. No files changed.');
  }
  const existing = manifest.dependencies?.[packageName];
  if (!existing) return;
  if (!manifest.dsh?.profile?.bundles?.includes(packageName)) {
    throw Error('Existing dependency is not selected as a bundle. Check the legacy migration instructions or enable it in Plugins; no files changed.');
  }
  const previous = typeof existing === 'string' && existing.startsWith('file:')
    ? await realpath(resolve(dir, existing.slice(5))).catch(() => null) : null;
  if (previous !== await realpath(source)) {
    throw Error('Existing bundle uses another source. Use Plugins to review it; no files changed.');
  }
}
