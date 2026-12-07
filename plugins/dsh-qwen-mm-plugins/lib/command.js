// DSH-build modification: project-maintained command and model controls.
// The /qwen-mm command: status, verify, caps, install, disable, model.
import { CAPABILITIES, capOf } from './capabilities.js';

const USAGE = 'usage: /qwen-mm [status | verify | caps | install <cap> | disable <cap> | model [set <vl|omni> <id>]]';
const INSTALL_USAGE = 'usage: /qwen-mm install <core|search|video-memory|video-edit|blender|freecad>';
const DISABLE_USAGE = 'usage: /qwen-mm disable <core|search|video-memory|video-edit|blender|freecad>';
const MODEL_USAGE = 'usage: /qwen-mm model [set <vl|omni> <model-id> | refresh]';

const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

const ok = (text) => ({ kind: 'success', text });
const err = (text) => ({ kind: 'error', text });

export function registerCommand(ctx, config, { caps, child, credentials, ref }) {
  const status = async () => {
    const info = await credentials.describe(ref);
    const models = child.loadModels();
    return ok(
      `qwen-mm-plugins: apiKey=${info.configured ? 'configured' : 'NOT configured'}; baseUrl=${config.baseUrl || '(default)'}; vlModel=${models.vl}; omniModel=${models.omni}`,
    );
  };

  const verify = async () => {
    const resolved = await credentials.resolve(ref);
    if (!resolved?.value) return err('no API key configured — paste it on the Qwen 多模态 settings page.');
    try {
      const base = config.baseUrl || 'https://dashscope.aliyuncs.com/compatible-mode/v1';
      const res = await fetch(`${base.replace(/\/$/, '')}/models`, {
        headers: { Authorization: `Bearer ${resolved.value}` },
        signal: AbortSignal.timeout(15000),
      });
      return res.ok ? ok(`key valid (HTTP ${res.status})`) : err(`key rejected (HTTP ${res.status})`);
    } catch (error) {
      return err(`verify failed: ${error?.message ?? error}`);
    }
  };

  const listCaps = () => {
    const lines = CAPABILITIES.map((c) => {
      const s = caps.statusOf(c.id);
      const badge = s.skillOnly
        ? 'not-bundled'
        : s.installing
          ? 'installing'
          : s.core ? 'selected; connection unverified'
          : s.mounted
            ? 'enabled'
            : s.installed
              ? 'installed'
              : 'not-installed';
      const depHint = s.missing?.length ? ` (missing: ${s.missing.join(', ')})` : '';
      return `- ${s.id} [${badge}]${depHint}: ${s.desc}`;
    });
    return ok(`capabilities:\n${lines.join('\n')}\nmanage on the 设置 → Qwen 多模态 page.`);
  };

  const install = async (id) => {
    if (!id) return err(INSTALL_USAGE);
    const r = await caps.install(id);
    if (r.error) return err(`install ${id} failed: ${r.error}`);
    if (r.already) return ok(`${id} is already installed; enabling its MCP server.`);
    return ok(`${id} install started in the background — the page refreshes automatically.`);
  };

  const disable = async (id) => {
    if (!id) return err(DISABLE_USAGE);
    const cap = capOf(id);
    if (!cap) return err(`unknown capability "${id}"`);
    if (cap.core) return err(`${id} is the plugin core and cannot be disabled`);
    const r = await caps.unmount(id);
    if (r.already) {
      return ok(`${id} is not enabled — nothing to disable (its tools are already removed). Use /qwen-mm install ${id} to enable it.`);
    }
    return ok(`${id} MCP server stopped and its tools removed. Re-enable with /qwen-mm install ${id}.`);
  };

  const model = async (rest) => {
    const subParts = (rest ?? '').trim().split(/\s+/);
    const sub = subParts[0] ?? '';
    const tail = subParts.slice(1).join(' ');
    const models = child.loadModels();
    if (sub === '' || sub === undefined) {
      return ok(`models: vl=${models.vl}; omni=${models.omni}; catalog=${models.options.length} models (change with /qwen-mm model set <vl|omni> <id>, reload list with /qwen-mm model refresh)`);
    }
    if (sub === 'refresh') {
      const r = await child.refreshModelOptions();
      return r.ok ? ok(`model catalog refreshed: ${r.count} models from the gateway.`) : err(`model catalog refresh failed: ${r.error}`);
    }
    if (sub !== 'set') return err(MODEL_USAGE);
    const kind = tail.split(/\s+/, 1)[0] ?? '';
    const id = tail.slice(kind.length).trim();
    if (kind !== 'vl' && kind !== 'omni') return err(MODEL_USAGE);
    if (!id || !MODEL_ID.test(id)) return err(`invalid model id "${id}"`);
    const r = child.setModel(kind, id);
    if (r.error) return err(`model set failed: ${r.error}`);
    child.scheduleRemount();
    return ok(`model ${kind} set to ${id} — the MCP child restarts automatically.`);
  };

  ctx.commands.register({
    name: 'qwen-mm',
    description:
      'Show or verify the Qwen-MM-Plugins integration; manage capabilities and models (caps / install / disable / model).',
    // Without an input descriptor the composer only intercepts the bare
    // `/qwen-mm` form; any argument would fall through to the model as text.
    input: { hint: USAGE.replace(/^usage: \/qwen-mm /, '') },
    handler: async ({ rawInput }) => {
      const parts = rawInput.trim().split(/\s+/);
      const arg = parts[0] ?? '';
      const rest = parts.slice(1).join(' ');
      switch (arg) {
        case '':
        case 'status':
          return status();
        case 'verify':
          return verify();
        case 'caps':
          return listCaps();
        case 'install':
          return install(rest);
        case 'disable':
          return disable(rest);
        case 'model':
          return model(rest);
        default:
          return err(USAGE);
      }
    },
  });
}
