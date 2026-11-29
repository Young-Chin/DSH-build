// The `api` MCP child: env construction from the credentials seam, mount/
// remount lifecycle, legacy key migration, model configuration, and
// background self-provisioning of the venv.
import { existsSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { runProcess } from './util.js';
import { mountMcpServer, disposeFiber } from './mcp-server.js';

export class McpChildManager {
  constructor(ctx, config, credentials, ref) {
    this.ctx = ctx;
    this.config = config;
    this.credentials = credentials;
    this.ref = ref;
    this.fiber = null;
    this.timer = null;
    this.provisioning = false;
    // Gateway model catalog for the settings dropdowns; rev bumps on every
    // successful refresh so the models projection republishes once it lands.
    this.modelOptions = { rev: 0, ids: [] };
  }

  get venvBinary() {
    return join(this.config.venvPath, 'bin', 'qwen-mm-plugins-api');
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

  spawnSpec() {
    return this.config.venvPath && existsSync(this.venvBinary)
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
    this.fiber = mountMcpServer(
      this.ctx,
      {
        serverName: this.config.serverName,
        transport: 'stdio',
        command,
        args,
        env: await this.env(),
        cwd: process.cwd(),
        failOnStartupError: false,
      },
      'api',
    );
    // Populate the settings dropdowns in the background; the models
    // projection republishes when the catalog lands (rev change).
    void this.refreshModelOptions();
    return this.fiber;
  }

  async remount() {
    const old = this.fiber;
    this.fiber = null;
    await disposeFiber(old);
    try {
      await this.mount();
    } catch (error) {
      this.ctx.logger.warn('[qwen-mm-plugins] MCP mount failed: %s', error?.message ?? String(error));
    }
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
        if (key) {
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
  ensureVenv() {
    if (!this.config.venvPath || existsSync(this.venvBinary) || this.provisioning) return;
    this.provisioning = true;
    void (async () => {
      const fail = (stage, detail) => {
        this.ctx.logger.warn('[qwen-mm-plugins] provisioning failed (%s): %s', stage, detail);
        this.provisioning = false;
      };
      this.ctx.logger.info('[qwen-mm-plugins] provisioning venv at %s …', this.config.venvPath);
      // qwen-mm-plugins needs Python >= 3.10 — pin the interpreter (uv picks a
      // satisfying one or downloads a managed CPython) and drop a half-built
      // venv from an earlier run (`uv venv` refuses to reuse it).
      if (existsSync(this.config.venvPath)) {
        rmSync(this.config.venvPath, { recursive: true, force: true });
      }
      const e1 = await runProcess('uv', ['venv', '--python', '>=3.10', this.config.venvPath]);
      if (e1.code !== 0) return fail('uv venv', e1.error);
      const python = join(this.config.venvPath, 'bin', 'python');
      const e2 = await runProcess('uv', [
        'pip',
        'install',
        '--python',
        python,
        `qwen-mm-plugins[api] @ git+https://github.com/QwenLM/Qwen-MM-Plugins.git@${this.config.gitTag}`,
      ]);
      if (e2.code !== 0) return fail('uv pip install', e2.error);
      this.provisioning = false;
      this.ctx.logger.info('[qwen-mm-plugins] venv ready — switching the MCP child to it');
      try {
        await this.remount();
      } catch (error) {
        this.ctx.logger.warn('[qwen-mm-plugins] remount after provisioning failed: %s', error?.message ?? String(error));
      }
    })();
  }

  dispose() {
    clearTimeout(this.timer);
    void this.fiber?.dispose?.();
  }
}
