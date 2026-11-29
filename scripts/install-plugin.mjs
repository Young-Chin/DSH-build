#!/usr/bin/env node
// DSH-build unified plugin installer.
//
//   node scripts/install-plugin.mjs <plugin-name> [--profile <name>] [installer args...]
//
// Delegates to plugins/<name>/install.js (each plugin owns its profile wiring,
// venv/bootstrap specifics). Plugins without an installer print the manual
// two-step recipe from docs/DEVELOPMENT.md instead of guessing.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const [name, ...rest] = process.argv.slice(2);

if (!name || name.startsWith('-')) {
  const available = readdirSync(join(ROOT, 'plugins')).filter((d) => !d.startsWith('_'));
  console.error('usage: node scripts/install-plugin.mjs <plugin-name> [--profile <name>] [args...]');
  console.error(`available plugins: ${available.join(', ') || '(none)'}`);
  process.exit(1);
}

const dir = join(ROOT, 'plugins', name);
if (!existsSync(join(dir, 'package.json'))) {
  console.error(`unknown plugin "${name}" — expected ${dir}/package.json`);
  process.exit(1);
}
const installer = join(dir, 'install.js');
if (!existsSync(installer)) {
  console.error(`plugin "${name}" ships no install.js.`);
  console.error('Manual install: see docs/DEVELOPMENT.md → "手动安装两步"');
  console.error(`  1. in the profile dir: pnpm add file:${dir}`);
  console.error('  2. add a row to the profile cordis.patch.yml (name + config)');
  process.exit(1);
}

const result = spawnSync(process.execPath, [installer, ...rest], { stdio: 'inherit', cwd: dir });
process.exit(result.status ?? 1);