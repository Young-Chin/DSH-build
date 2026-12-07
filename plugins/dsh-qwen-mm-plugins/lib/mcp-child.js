// DSH-build modification: never replace an existing venv; serialize child generations.
// The `api` MCP child: env construction from the credentials seam, mount/
// remount lifecycle, legacy key migration, model configuration, and
// background self-provisioning of the venv.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { dirname, isAbsolute } from 'node:path';
import { capOf } from './capabilities.js';
import { executable, hasExtras, isVenv, runProcess, venvTool, which } from './util.js';
import { mountMcpServer, disposeFiber } from './mcp-server.js';

export class McpChildManager {
  constructor(ctx, config, credentials, ref, run = runProcess, locate = which) {
    this.ctx = ctx;
    this.config = config;
    this.credentials = credentials;
    this.ref = ref;
    this.run = run;
    this.locate = locate;
    this.closed = false;
    this.serial = Promise.resolve();
    this.fiber = null;
    this.timer = null;
    this.provisioning = false;
    // Gateway model catalog for the settings dropdowns; rev bumps on every
    // successful refresh so the models projection republishes once it lands.
    this.modelOptions = { rev: 0, ids: [] };
  }

  get venvBinary() {
    return venvTool(this.config.venvPath, 'qwen-mm-plugins-api');
  }

  // ── model configuration (JSON file, sync reads for the projection) ────────
  loadModels() {
    let vl = this.config.vlModel;
    let omni = this.config.omniModel;
    try {
      const parsed = JSON.parse(readFileSync(this.config.modelsFilePath, 'utf8'));
      if (typeof parsed.vl === 'string' && parsed.vl) vl = parsed.vl;
      if (typeof parsed.omni === 'string' && parsed.omni) omni = parsed.omni;
    } catch {
      // no override file yet — config defaults apply
    }
    return { vl, omni, options: this.modelOptions.ids, rev: this.modelOptions.rev };
  }

  // Fetch the gateway's /models catalog (OpenAI-compatible) for the dropdowns.
  // Fail-soft: on any error the previous catalog is kept and the page falls
  // back to free-text entry when the list is empty.
  async refreshModelOptions() {
    try {
      const resolved = await this.credentials.resolve(this.ref);
      const apiKey = resolved?.value ?? '';
      if (!apiKey) return { ok: false, error: 'no API key configured' };
      const base = this.config.baseUrl || 'https://dashscope.aliyuncs.com/compatible-mode/v1';
      const response = await fetch(`${base.replace(/\/$/, '')}/models`, {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) return { ok: false, error: `HTTP ${response.status}` };
      const body = await response.json();
      const ids = Array.isArray(body?.data)
        ? body.data.map((m) => m?.id).filter((id) => typeof id === 'string' && id).sort()
        : [];
      this.modelOptions = { rev: this.modelOptions.rev + 1, ids };
      return { ok: true, count: ids.length };
    } catch (error) {
      this.ctx.logger.warn('[qwen-mm-plugins] model catalog refresh failed: %s', error?.message ?? String(error));
      return { ok: false, error: error?.message ?? String(error) };
    }
  }

  setModel(kind, id) {
    const models = this.loadModels();
    models[kind] = id;
    try {
      mkdirSync(dirname(this.config.modelsFilePath), { recursive: true });
      // Persist only the two selections — options/rev are runtime state.
      writeFileSync(this.config.modelsFilePath, JSON.stringify({ vl: models.vl, omni: models.omni }, null, 2) + '\n');
      return { ok: true };
    } catch (error) {
      return { error: error?.message ?? String(error) };
    }
  }

  uvxSpec() {
    return {
      command: 'uvx',
      args: [
        '--from',
        `qwen-mm-plugins[api] @ git+https://github.com/QwenLM/Qwen-MM-Plugins.git@${this.config.gitTag}`,
        'qwen-mm-plugins-api',
      ],
    };
  }

  apiReady() {
    const root = this.config.venvPath;
    return isVenv(root) && executable(this.venvBinary) && hasExtras(root, capOf('api').probe);
  }

  spawnSpec() {
    return !this.provisioning && this.apiReady()
      ? { command: this.venvBinary, args: [] }
      : this.uvxSpec();
  }

  async env() {
    const resolved = await this.credentials.resolve(this.ref);
    const apiKey = resolved?.value ?? '';
    const models = this.loadModels();
    const env = {};
    if (apiKey) env.DASHSCOPE_API_KEY = apiKey;
    if (this.config.baseUrl) env.DASHSCOPE_BASE_URL = this.config.baseUrl;
    if (models.vl) env.QWEN_MM_API_VL_MODEL = models.vl;
    if (models.omni) env.QWEN_MM_API_OMNI_MODEL = models.omni;
    return env;
  }

  async mount() {
    const { command, args } = this.spawnSpec();
    const env = await this.env();
    if (this.closed) return;
    this.fiber = mountMcpServer(
      this.ctx,
      {
        serverName: this.config.serverName,
        transport: 'stdio',
        command,
        args,
        env,
        cwd: process.cwd(),
        failOnStartupError: false,
      },
      'api',
    );
    // Populate the settings dropdowns in the background; the models
    // projection republishes when the catalog lands (rev change).
    void this.refreshModelOptions();
  }

  remount() {
    this.serial = this.serial.then(async () => {
      await disposeFiber(this.fiber);
      this.fiber = null;
      if (!this.closed) await this.mount();
    }).catch((error) => {
      this.ctx.logger.warn('[qwen-mm-plugins] MCP mount failed: %s', error?.message ?? String(error));
    });
    return this.serial;
  }

  // Debounced remount for the credentials/updated event (live key switch).
  scheduleRemount() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.remount(), 200);
  }

  // Adopt a key from the legacy standalone install (~/.qwen-mm-plugins/config)
  // when no credential is stored yet.
  migrateLegacyKey() {
    void (async () => {
      try {
        const info = await this.credentials.describe(this.ref);
        if (info.configured) return;
        const text = await readFile(this.config.configFilePath, 'utf8');
        const line = text.split('\n').find((l) => l.trim().startsWith('DASHSCOPE_API_KEY='));
        const key = line?.split('=', 2)[1]?.trim().replace(/^['"]|['"]$/g, '');
        if (key && !this.closed && !(await this.credentials.describe(this.ref)).configured) {
          await this.credentials.set(this.ref, key);
          this.ctx.logger.info('[qwen-mm-plugins] migrated DASHSCOPE_API_KEY into the credential store');
        }
      } catch (error) {
        // ENOENT = no legacy install, the normal case for new users.
        if (error?.code !== 'ENOENT') {
          this.ctx.logger.info('[qwen-mm-plugins] legacy key migration skipped: %s', error?.message ?? String(error));
        }
      }
    })();
  }

  // Build the venv in the background when configured but missing, then switch
  // the child over to it.
  async ensureVenv() {
    const root = this.config.venvPath;
    if (!root || this.closed || this.provisioning) return;
    if (!isAbsolute(root)) {
      this.ctx.logger.warn('[qwen-mm-plugins] venvPath must be absolute; using uvx');
      return;
    }
    if (this.apiReady()) return;
    const uv = this.locate('uv');
    if (!uv) {
      this.ctx.logger.warn('[qwen-mm-plugins] uv not found; install uv and reload the plugin to provision the venv');
      return;
    }
    this.provisioning = true;
    try {
      await mkdir(dirname(root), { recursive: true, mode: 0o700 });
      // Claim only a NEW directory. EEXIST includes empty directories,
      // regular files and dangling symlinks. Never delete or repair any of them.
      try {
        await mkdir(root, { mode: 0o700 });
      } catch (err) {
        if (err.code !== 'EEXIST') throw err;
        this.ctx.logger.warn('[qwen-mm-plugins] existing venvPath left untouched: %s; repair it manually or configure a new path', root);
        return;
      }
      if (this.closed) return;
      const created = await this.run(uv, ['venv', '--allow-existing', '--python', '>=3.10', root]);
      if (created.code !== 0) throw new Error(created.error);
      if (this.closed) return;
      const spec = this.config.installSource ? `${this.config.installSource}[api]`
        : `qwen-mm-plugins[api] @ git+https://github.com/QwenLM/Qwen-MM-Plugins.git@${this.config.gitTag}`;
      const installed = await this.run(uv, ['pip', 'install', '--python', venvTool(root, 'python'), spec]);
      if (installed.code !== 0 || !this.apiReady()) throw new Error(installed.error || 'missing API executable or extras');
    } catch (error) {
      this.ctx.logger.warn('[qwen-mm-plugins] provisioning failed: %s; no files removed', error.message);
      return;
    } finally {
      this.provisioning = false;
    }
    if (!this.closed) await this.remount();
  }

  dispose() {
    this.closed = true;
    clearTimeout(this.timer);
    return this.remount();
  }
}
