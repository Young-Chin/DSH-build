// Small process helpers shared by provisioning and capability installs.
import { spawn, spawnSync } from 'node:child_process';

/** Run a command, resolving to `{ code: 0 }` on success or `{ code, error }`. */
export function runProcess(cmd, args) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => {
      err = (err + d.toString()).slice(-600);
    });
    p.on('error', (e) => resolve({ code: -1, error: e.message }));
    p.on('close', (code) => resolve(code === 0 ? { code: 0 } : { code, error: err || `exit ${code}` }));
  });
}

/** Locate an executable on PATH, or null. */
export function which(cmd) {
  try {
    const r = spawnSync('which', [cmd], { stdio: 'pipe', encoding: 'utf8' });
    return r.status === 0 && r.stdout.trim() ? r.stdout.trim() : null;
  } catch {
    return null;
  }
}
