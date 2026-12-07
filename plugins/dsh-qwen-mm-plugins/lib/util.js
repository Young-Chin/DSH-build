// DSH-build modification: platform-aware venv tools and restricted child environments.
import { spawn, spawnSync } from 'node:child_process';
import { accessSync, constants, statSync } from 'node:fs';
import { delimiter, isAbsolute, join, posix, win32 } from 'node:path';

export function venvTool(root, name, platform = process.platform) {
  return platform === 'win32' ? win32.join(root, 'Scripts', `${name}.exe`) : posix.join(root, 'bin', name);
}

export function executable(file) {
  try {
    accessSync(file, constants.X_OK);
    return statSync(file).isFile();
  } catch { return false; }
}

export function isVenv(root) {
  if (!root || !isAbsolute(root)) return false;
  try {
    return statSync(join(root, 'pyvenv.cfg')).isFile() && executable(venvTool(root, 'python'));
  } catch { return false; }
}

// uv and local Python probes don't need model or host credentials. Do not
// pass ambient UV_* / PIP_* flags either (in particular destructive overrides).
export function setupEnv() {
  const keep = /^(path|home|userprofile|systemroot|comspec|localappdata|appdata|temp|tmp|tmpdir|lang|lc_\w+|pathext|programfiles(?:\(x86\))?|https?_proxy|no_proxy|ssl_cert_file|ssl_cert_dir)$/i;
  return Object.fromEntries(Object.entries(process.env).filter(([key]) => keep.test(key)));
}

// Probe distribution metadata, not imports: graphics libraries may require a
// display or GPU even for an import. Use the configured interpreter in isolation.
export function hasExtras(root, names) {
  if (!names?.length) return true;
  const check = 'import sys; from importlib.metadata import version; [version(d) for d in sys.argv[1:]]';
  return spawnSync(venvTool(root, 'python'), ['-I', '-c', check, ...names], {
    stdio: 'ignore', env: setupEnv(), timeout: 2000,
  }).status === 0;
}

export function runProcess(cmd, args) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { env: setupEnv(), stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err = (err + d.toString()).slice(-600); });
    p.on('error', (e) => resolve({ code: -1, error: e.message }));
    p.on('close', (code) => resolve(code === 0 ? { code: 0 } : { code, error: err || `exit ${code}` }));
  });
}

export function which(cmd) {
  const suffixes = process.platform === 'win32' ? (process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';') : [''];
  for (const dir of (process.env.PATH || '').split(delimiter).filter(Boolean)) {
    for (const ext of suffixes) {
      const file = join(dir.replace(/^"|"$/g, ''), cmd + ext);
      if (executable(file)) return file;
    }
  }
  return null;
}
