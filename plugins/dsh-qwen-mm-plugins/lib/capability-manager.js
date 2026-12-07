// DSH-build modification: verify extras and rotate only credential-bearing servers.
// Capability orchestration: status detection, install into the shared venv,
// and mount/unmount of per-capability MCP servers.
import { CAPABILITIES, capOf } from './capabilities.js';
import { executable, hasExtras, isVenv, runProcess, venvTool, which } from './util.js';
import { mountMcpServer, disposeFiber, waitForActivation } from './mcp-server.js';

export class CapabilityManager {
  constructor(ctx, config, envOf, run = runProcess, startupTimeoutMs = 60_000) {
    this.ctx = ctx;
    this.config = config;
    this.envOf = envOf;
    this.run = run;
    this.startupTimeoutMs = startupTimeoutMs;
    this.serial = new Map();
    this.desired = new Set();
    this.closed = false;
    this.fibers = new Map(); // id -> fiber (non-api capability servers)
    this.installState = new Map(); // id -> 'installing' | { error: string }
    this.probeCache = new Map(); // id -> { ts, ok }
  }

  capBinary(id) {
    return venvTool(this.config.venvPath, `qwen-mm-plugins-${id}`);
  }

  // All console scripts ship together, even when their extras are absent.
  probeOk(cap) {
    if (!cap.probe || cap.probe.length === 0 || !this.config.venvPath) return true;
    const cached = this.probeCache.get(cap.id);
    if (cached && Date.now() - cached.ts < 5000) return cached.ok;
    const ok = hasExtras(this.config.venvPath, cap.probe);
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
    const binary = isVenv(this.config.venvPath) && executable(this.capBinary(id));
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

  // Put enable/disable/rotation for a given server on the same queue. A
  // pending credential lookup or slow disposal must never revive a disabled server.
  enqueue(id, operation) {
    const pending = (this.serial.get(id) || Promise.resolve()).then(operation);
    this.serial.set(id, pending.catch(() => {}));
    return pending;
  }

  async mount(id) {
    if (this.closed || !this.desired.has(id) || this.fibers.has(id)) return;
    const env = capOf(id).needsDashScope ? await this.envOf() : {};
    if (this.closed || !this.desired.has(id)) return;
    const fiber = mountMcpServer(this.ctx, {
      serverName: `qwen-mm-plugins-${id}`, transport: 'stdio', command: this.capBinary(id),
      args: [], env, cwd: process.cwd(), failOnStartupError: true,
    }, id);
    try {
      await waitForActivation(fiber, this.startupTimeoutMs);
    } catch (error) {
      // Request disposal immediately; a stuck startup must not block the
      // command forever waiting for Cordis to finish tearing it down.
      void disposeFiber(fiber);
      throw error;
    }
    if (this.closed || !this.desired.has(id)) {
      await disposeFiber(fiber);
      return;
    }
    this.fibers.set(id, fiber);
  }

  async stop(id) {
    const fiber = this.fibers.get(id);
    this.fibers.delete(id);
    await disposeFiber(fiber);
    return { ok: true, already: !fiber };
  }

  unmount(id) {
    this.desired.delete(id);
    return this.enqueue(id, () => this.stop(id));
  }

  rotateCredentials() {
    return Promise.all([...this.desired].filter((id) => capOf(id).needsDashScope).map((id) =>
      this.enqueue(id, async () => {
        if (!this.fibers.has(id)) return;
        await this.stop(id);
        await this.mount(id);
      }).catch((err) => this.recordFailure(id, err))));
  }

  recordFailure(id, cause) {
    const error = cause?.message || 'MCP startup or installation failed';
    this.installState.set(id, { error });
    this.ctx.logger.warn('[qwen-mm-plugins] capability %s failed: %s', id, error);
    return { error };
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
    if (cap.core) return { error: 'api is managed by the plugin' };
    const root = this.config.venvPath;
    if (!isVenv(root)) {
      return { error: 'configure an absolute venvPath with a ready Python virtual environment' };
    }
    this.desired.add(id);
    if (this.installState.get(id) === 'installing') return { started: true };
    this.probeCache.delete(id);
    if (executable(this.capBinary(id)) && this.probeOk(cap)) {
      try {
        await this.enqueue(id, () => this.mount(id));
        this.installState.delete(id);
        return { ok: true, already: true };
      } catch (error) {
        return this.recordFailure(id, error);
      }
    }
    this.installState.set(id, 'installing');
    void this.finishInstall(id).catch((error) => this.recordFailure(id, error));
    return { started: true };
  }

  async finishInstall(id) {
    const python = venvTool(this.config.venvPath, 'python');
    const r = await this.run('uv', ['pip', 'install', '--python', python, this.installSpec(id)]);
    if (r.code !== 0) throw new Error(r.error || `uv pip exit ${r.code}`);
    this.probeCache.delete(id);
    if (!executable(this.capBinary(id)) || !this.probeOk(capOf(id))) throw new Error('capability executable or dependencies still missing');
    await this.enqueue(id, () => this.mount(id));
    this.installState.delete(id);
  }

  async disposeAll() {
    this.closed = true;
    this.desired.clear();
    await Promise.all([...this.serial.keys()].map((id) => this.enqueue(id, () => this.stop(id))));
  }
}
