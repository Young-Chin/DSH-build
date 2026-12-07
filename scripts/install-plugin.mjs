#!/usr/bin/env node
// DSH-build unified plugin installer.
//
//   node scripts/install-plugin.mjs <plugin-name> [--profile <name>] [installer args...]
//
// Delegate to the package wrapper. Never edit user profile files here.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const [name, ...rest] = process.argv.slice(2);

if (!name || !/^[a-z0-9][a-z0-9-]*$/.test(name)) {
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
  console.error(`For a standard bundle, select this directory in Plugins → Add plugin: ${dir}`);
  process.exit(1);
}

const result = spawnSync(process.execPath, [installer, ...rest], { stdio: 'inherit', cwd: dir });
process.exit(result.status ?? 1);