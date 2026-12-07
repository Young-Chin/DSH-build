#!/usr/bin/env node
// Modified by DSH-build: delegate installation to the DSH profile manager.
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { preflight } from './lib/install-profile.js';

const usage = 'node install.js [--profile <existing-name>] [--dry-run] [--offline]';
async function main(args) {
  let profile = 'web', preview = false, offline = false;
  if (args[0] === 'install') args = args.slice(1);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--profile') profile = args[++i];
    else if (args[i] === '--dry-run') preview = true;
    else if (args[i] === '--offline') offline = true;
    else throw Error(`Unsupported option. ${usage}. Configure installSource / venvPath in DSH, not via the installer.`);
  }
  if (!profile || !/^[a-zA-Z0-9_-]+$/.test(profile)) throw Error(usage);
  const source = dirname(fileURLToPath(import.meta.url));
  const dir = join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'profiles', profile);
  await preflight(dir, source);
  if (preview) { console.log(`Would install ${source} into ${profile} using dsh plugin.`); return; }
  const result = spawnSync(process.env.DSH_CLI || 'dsh', ['plugin', '--profile', profile, 'add', ...(offline ? ['--offline'] : []), `file:${source}`], { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(`DSH installation failed (${result.status ?? result.signal}).`);
  console.log('DSH package operation completed. Check Plugins for selection and activation status.');
}
main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
