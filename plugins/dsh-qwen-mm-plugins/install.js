#!/usr/bin/env node
// dsh-qwen-mm-plugins — one-command installer for a fresh DeepSeek Harness.
//
// Usage:
//   npx dsh-qwen-mm-plugins install [--install-source <path-or-url>] [--skip-venv]
//   node install.js --profile desktop [--install-source <path-or-url>]
//   DSH_HOME=/custom/path npx dsh-qwen-mm-plugins install
//
// What it does (idempotent — safe to re-run):
//   1. ensures the `web` profile exists under $DSH_HOME (or ~/.dsh)
//   2. ensures `uv` is available (auto-installs via the official script on
//      unix when missing)
//   3. builds the plugin venv with the `api` capability from the immutable
//      git tag (or a local checkout given via --install-source)
//   4. registers the plugin in the profile (package.json dependency +
//      cordis.patch.yml row; no duplicates on re-run)
//   5. runs the MCP server's own system check and prints next steps
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { selectPnpmRunner, upsertPluginPatch } from './lib/install-profile.js';

const TAG = 'qwen-mm-plugins-api-v1.0.3';
// qwen-mm-plugins requires Python >= 3.10; uv picks a satisfying interpreter
// (downloading a managed CPython when none is installed locally).
const PYTHON_SPEC = '>=3.10';
const PLUGIN_NAME = 'dsh-qwen-mm-plugins';
const PKG_ROOT = dirname(fileURLToPath(import.meta.url));
const PKG_VERSION = JSON.parse(readFileSync(join(PKG_ROOT, 'package.json'), 'utf8')).version;
const BIN_DIR = process.platform === 'win32' ? 'Scripts' : 'bin';

const log = (msg) => console.log(`[dsh-qwen-mm] ${msg}`);
const fail = (msg) => {
  console.error(`[dsh-qwen-mm] ERROR: ${msg}`);
  process.exit(1);
};

function sh(cmd, args, opts = {}) {
  return spawnSync(cmd, args, { stdio: 'inherit', ...opts });
}

function has(cmd) {
  const locator = process.platform === 'win32' ? 'where' : 'which';
  return spawnSync(locator, [cmd], { stdio: 'pipe' }).status === 0;
}

function parseArgs(argv) {
  const out = { installSource: '', skipVenv: false, profile: 'web' };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--install-source') out.installSource = argv[++i] ?? '';
    else if (argv[i] === '--skip-venv') out.skipVenv = true;
    else if (argv[i] === '--profile') out.profile = argv[++i] ?? 'web';
  }
  return out;
}

// A checkout stays linked for development. In a monorepo the package itself
// has no .git — walk up to the repository root instead.
function inCheckout(root) {
  let dir = root;
  for (let i = 0; i < 8; i++) {
    if (existsSync(join(dir, '.git'))) return true;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return false;
}

// ── 1. profile bootstrap ────────────────────────────────────────────────────
function ensureProfile(profileDir) {
  mkdirSync(profileDir, { recursive: true });
  const manifestPath = join(profileDir, 'package.json');
  if (!existsSync(manifestPath)) {
    writeFileSync(
      manifestPath,
      JSON.stringify(
        {
          name: 'dsh-profile-web',
          private: true,
          dependencies: {},
          dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app'] } },
        },
        null,
        2,
      ) + '\n',
    );
    log('created web profile at ' + profileDir);
  }
  const workspacePath = join(profileDir, 'pnpm-workspace.yaml');
  if (!existsSync(workspacePath)) {
    writeFileSync(
      workspacePath,
      'packages:\n  - .\n\nnodeLinker: hoisted\nautoInstallPeers: false\n',
    );
  }
  const rootPath = join(profileDir, 'cordis.yml');
  if (!existsSync(rootPath)) {
    writeFileSync(rootPath, '# dsh profile root — edit cordis.patch.yml, not this file.\n[]\n');
  }
}

// ── 2. uv bootstrap ─────────────────────────────────────────────────────────
function ensureUv() {
  if (has('uv')) return;
  log('uv not found — installing via the official script …');
  if (process.platform !== 'win32') {
    const r = sh('sh', ['-c', 'curl -LsSf https://astral.sh/uv/install.sh | sh']);
    if (r.status === 0) return;
  }
  fail('please install uv first: https://docs.astral.sh/uv/#installation');
}

// ── 3. venv bootstrap ───────────────────────────────────────────────────────
function apiSpec(installSource) {
  return installSource
    ? `${installSource}[api]`
    : `qwen-mm-plugins[api] @ git+https://github.com/QwenLM/Qwen-MM-Plugins.git@${TAG}`;
}

function ensureVenv(venvPath, installSource, skipVenv) {
  const binary = join(venvPath, BIN_DIR, 'qwen-mm-plugins-api');
  if (existsSync(binary)) {
    log('venv already present: ' + venvPath);
    return;
  }
  if (skipVenv) {
    log('--skip-venv: leaving venv provisioning to the plugin (uvx/auto-provision).');
    return;
  }
  // Drop a half-built venv from an earlier run (e.g. one created with the
  // wrong Python) — `uv venv` refuses to reuse an existing directory.
  if (existsSync(venvPath)) {
    log('removing incomplete venv at ' + venvPath + ' …');
    rmSync(venvPath, { recursive: true, force: true });
  }
  log('building venv at ' + venvPath + ' …');
  if (sh('uv', ['venv', '--python', PYTHON_SPEC, venvPath]).status !== 0) fail('uv venv failed');
  const python = join(venvPath, BIN_DIR, 'python');
  if (sh('uv', ['pip', 'install', '--python', python, apiSpec(installSource)]).status !== 0) {
    fail('uv pip install failed');
  }
}

// ── 4. plugin registration ──────────────────────────────────────────────────
function registerPlugin(profileDir, venvPath, installSource) {
  // DSH profiles are pnpm-managed. Always reconcile instead of trusting a
  // leftover node_modules link from an interrupted or older npm-based run.
  const runner = selectPnpmRunner(has);
  if (!runner) {
    fail('pnpm is required to manage DSH profile plugins (install pnpm or enable Corepack)');
  }
  // A checkout should stay linked for development. An npx/global invocation
  // must use an exact registry version instead of persisting a link into an
  // ephemeral package-manager cache.
  const packageSpec = inCheckout(PKG_ROOT)
    ? `file:${PKG_ROOT}`
    : `${PLUGIN_NAME}@${PKG_VERSION}`;
  if (sh(runner.command, [...runner.prefixArgs, 'add', packageSpec], { cwd: profileDir }).status !== 0) {
    fail('pnpm add failed');
  }
  rmSync(join(profileDir, 'package-lock.json'), { force: true });
  log('registered plugin dependency in the profile with pnpm');

  // patch row (idempotent)
  const patchFile = join(profileDir, 'cordis.patch.yml');
  const existing = existsSync(patchFile) ? readFileSync(patchFile, 'utf8') : '';
  const updated = upsertPluginPatch(existing, {
    pluginName: PLUGIN_NAME,
    entryId: 'qwen-mm-plugins',
    venvPath,
    installSource,
  });
  if (updated === existing) {
    log('cordis.patch.yml already registers the plugin');
  } else {
    writeFileSync(patchFile, updated);
    log(existing.includes(PLUGIN_NAME) ? 'repaired cordis.patch.yml' : 'added the plugin row to cordis.patch.yml');
  }
}

// ── 5. self-check ───────────────────────────────────────────────────────────
function selfCheck(venvPath) {
  const binary = join(venvPath, BIN_DIR, 'qwen-mm-plugins-api');
  if (!existsSync(binary)) {
    log('venv binary not present yet — the plugin will auto-provision on first boot.');
    return;
  }
  const r = sh(binary, ['--check-system']);
  if (r.status !== 0) log('--check-system reported issues (see above)');
  if (!has('ffmpeg')) {
    console.warn(
      '[dsh-qwen-mm] WARNING: ffmpeg/ffprobe not found — audio/video tools need it (macOS: brew install ffmpeg; Debian/Ubuntu: apt install ffmpeg).',
    );
  }
}

// ── main ────────────────────────────────────────────────────────────────────
function main() {
  const { installSource, skipVenv, profile } = parseArgs(process.argv.slice(2));
  const dshHome = process.env.DSH_HOME || join(homedir(), '.dsh');
  const profileDir = join(dshHome, 'profiles', profile);
  const venvPath = join(dshHome, 'mcp-envs', 'qwen-mm-plugins');

  ensureProfile(profileDir);
  ensureUv();
  ensureVenv(venvPath, installSource, skipVenv);
  registerPlugin(profileDir, venvPath, installSource);
  selfCheck(venvPath);

  console.log('\n[%s] done. Next steps:', PLUGIN_NAME);
  console.log('  1. restart DSH:      npx @deepseek-ai/dsh web   (stop the running instance first)');
  console.log('  2. open 设置 → Qwen 多模态, paste your Qwen API Key, 保存');
  console.log('  3. verify in a session: /qwen-mm verify');
}

main();
