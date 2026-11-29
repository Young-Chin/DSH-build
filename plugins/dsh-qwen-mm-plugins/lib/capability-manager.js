// Capability orchestration: status detection, install into the shared venv,
// and mount/unmount of per-capability MCP servers.
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { CAPABILITIES, capOf } from './capabilities.js';
import { runProcess, which } from './util.js';
import { mountMcpServer, disposeFiber } from './mcp-server.js';

export class CapabilityManager {
  constructor(ctx, config, envOf) {
    this.ctx = ctx;
    this.config = config;
    this.envOf = envOf;
    this.fibers = new Map(); // id -> fiber (non-api capability servers)
    this.installState = new Map(); // id -> 'installing' | { error: string }
    this.probeCache = new Map(); // id -> { ts, ok }
  }

  capBinary(id) {
    return join(this.config.venvPath, 'bin', `qwen-mm-plugins-${id}`);
  }

  // A capability with `probe` modules counts as installed only when those
  // modules import cleanly: all servers ship in one distribution, so the
  // console script existing says nothing about its extras being present.
  probeOk(cap) {
    if (!cap.probe || cap.probe.length === 0 || !this.config.venvPath) return true;
    const cached = this.probeCache.get(cap.id);
    if (cached && Date.now() - cached.ts < 5000) return cached.ok;
    const python = join(this.config.venvPath, 'bin', 'python');
    const r = spawnSync(python, ['-c', `import ${cap.probe.join(', ')}`], {
      stdio: 'pipe',
      timeout: 10000,
    });
    const ok = r.status === 0;
    this.probeCache.set(cap.id, { ts: Date.now(), ok });
    return ok;
  }

  statusOf(id) {
    const cap = capOf(id);
    if (!cap) return undefined;
    if (cap.skillOnly) {
      return {
        id,
        name: cap.name,
        desc: cap.desc,
        installed: false,
        mounted: false,
        missing: [],
        installing: false,
        skillOnly: true,
        core: false,
      };
    }
    const binary = this.config.venvPath ? existsSync(this.capBinary(id)) : false;
    const installingState = this.installState.get(id);
    return {
      id,
      name: cap.name,
      desc: cap.desc,
      installed: binary && this.probeOk(cap),
      mounted: cap.core ? true : this.fibers.has(id),
      missing: cap.deps.filter((d) => which(d) === null),
      installing: installingState === 'installing',
      ...(typeof installingState === 'object' ? { installError: installingState.error } : {}),
      skillOnly: false,
      core: cap.core === true,
    };
  }

  statusOfAll() {
    return { caps: CAPABILITIES.map((c) => this.statusOf(c.id)) };
  }

  async mount(id) {
    const serverName = `qwen-mm-plugins-${id}`;
    if (this.fibers.has(id)) return { ok: true, already: true };
    const env = await this.envOf();
    this.fibers.set(
      id,
      mountMcpServer(
        this.ctx,
        {
          serverName,
          transport: 'stdio',
          command: this.capBinary(id),
          args: [],
          env,
          cwd: process.cwd(),
          failOnStartupError: false,
        },
        id,
      ),
    );
    return { ok: true };
  }

  async unmount(id) {
    const fiber = this.fibers.get(id);
    if (!fiber) return { ok: true, already: true };
    this.fibers.delete(id);
    await disposeFiber(fiber);
    return { ok: true };
  }

  installSpec(id) {
    return this.config.installSource
      ? `${this.config.installSource}[${id}]`
      : `qwen-mm-plugins[${id}] @ git+https://github.com/QwenLM/Qwen-MM-Plugins.git@${this.config.gitTag}`;
  }

  async install(id) {
    const cap = capOf(id);
    if (!cap) return { error: `unknown capability "${id}"` };
    if (cap.skillOnly) return { error: `${id} is a skill-only capability and is not bundled with this plugin` };
    if (!this.config.venvPath) return { error: 'venvPath is not configured — cannot install capabilities' };
    if (existsSync(this.capBinary(id))) {
      await this.mount(id);
      return { ok: true, already: true };
    }
    // The probe may have cached "deps missing" from the pre-install fold;
    // drop it so the post-install fold re-probes the freshly installed extras.
    this.probeCache.delete(id);
    this.installState.set(id, 'installing');
    this.ctx.logger.info('[qwen-mm-plugins] installing capability %s …', id);
    void this.finishInstall(id, this.installSpec(id));
    return { started: true };
  }

  async finishInstall(id, spec) {
    const python = join(this.config.venvPath, 'bin', 'python');
    const r = await runProcess('uv', ['pip', 'install', '--python', python, spec]);
    this.probeCache.delete(id);
    if (r.code === 0 && existsSync(this.capBinary(id))) {
      this.installState.delete(id);
      await this.mount(id);
      this.ctx.logger.info('[qwen-mm-plugins] capability %s installed and mounted', id);
    } else {
      this.installState.set(id, { error: r.error ?? `uv pip exit ${r.code}` });
      this.ctx.logger.warn('[qwen-mm-plugins] capability %s install failed: %s', id, r.error ?? r.code);
    }
  }

  async disposeAll() {
    for (const fiber of this.fibers.values()) await disposeFiber(fiber);
    this.fibers.clear();
  }
}
