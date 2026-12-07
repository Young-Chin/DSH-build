// DSH-build modification: default managed environment and scoped credential rotation.
// @dsh-qwen-mm-plugins — host half.
//
// One row in cordis.patch.yml gives a DSH deployment the whole Qwen-MM-Plugins
// integration:
//   - the `api` MCP child whose env carries the Qwen API key resolved from the
//     DSH credentials seam, re-spawned on credential changes (live key switch)
//   - per-capability install/enable/disable orchestration over the shared venv
//   - a session projection (`qwen-mm-caps`) publishing capability status
//   - a packaged skill provider serving the bundled skill directories
//   - a `/qwen-mm` command for status / verify / caps / install / disable
//
// The Web settings page (browser half) writes the key through the baked
// `api.credentials.set` remote — the same seam the Models page uses for API
// keys. The settings-namespace boundary in dsh-host-apiproxy is an explicit
// allowlist, so credentials + session projections are the sanctioned
// third-party channels in rc.6.
import schema from '@deepseek-ai/schemastery';
import { credentialRef } from '@deepseek-ai/dsh-credentials';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { CAPABILITIES } from './capabilities.js';
import { CapabilityManager } from './capability-manager.js';
import { McpChildManager } from './mcp-child.js';
import { registerProjection, registerModelsProjection } from './projection.js';
import { registerCommand } from './command.js';
import { PackagedSkillProvider, parseFrontmatter } from './skill-provider.js';

export { CAPABILITIES, PackagedSkillProvider, parseFrontmatter };

export const name = 'dsh-qwen-mm-plugins';

// Credential ref used for the Qwen API key (POSIX shell identifier).
export const CREDENTIAL_REF = 'QMP_DASHSCOPE_API_KEY';
const REF = credentialRef(CREDENTIAL_REF);

const DEFAULT_VL_MODEL = 'qwen3.7-plus';
const DEFAULT_OMNI_MODEL = 'qwen3.5-omni-plus';

export const Config = schema.object({
  // Use an existing venv or provision the missing directory exclusively.
  // An explicit empty string keeps the API-only uvx mode.
  venvPath: schema.string().default(join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'mcp-envs', 'qwen-mm-plugins')),
  serverName: schema.string().default('qwen-mm-plugins-api'),
  gitTag: schema.string().default('qwen-mm-plugins-api-v1.0.3'),
  baseUrl: schema.string().default(''),
  vlModel: schema.string().default(DEFAULT_VL_MODEL),
  omniModel: schema.string().default(DEFAULT_OMNI_MODEL),
  // Legacy Qwen config file scanned for a key when no credential is stored.
  configFilePath: schema.string().default(join(homedir(), '.qwen-mm-plugins', 'config')),
  // Source used by `uv pip install` for additional capabilities: a local
  // checkout path ("/path/to/Qwen-MM-Plugins") or empty for the git tag.
  installSource: schema.string().default(''),
  // Runtime-editable model configuration (the settings page writes it).
  modelsFilePath: schema
    .string()
    .default(join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'storages', 'qwen-mm-models.json')),
});

export const inject = ['credentials', 'skills', 'commands', 'sessionProjections'];

export async function apply(ctx, config) {
  const child = new McpChildManager(ctx, config, ctx.credentials, REF);
  const caps = new CapabilityManager(ctx, config, () => child.env());

  ctx.on('credentials/updated', (ref) => {
    if (ref !== REF) return;
    child.scheduleRemount();
    void caps.rotateCredentials();
  });

  await child.remount();

  child.migrateLegacyKey();
  child.ensureVenv();

  ctx.effect(() => () => {
    return Promise.all([child.dispose(), caps.disposeAll()]);
  });

  const skillsRoot = fileURLToPath(new URL('../skills/', import.meta.url));
  ctx.skills.registerProvider(() => new PackagedSkillProvider(skillsRoot));

  registerProjection(ctx, () => caps.statusOfAll());
  registerModelsProjection(ctx, () => child.loadModels());
  registerCommand(ctx, config, { caps, child, credentials: ctx.credentials, ref: REF });
}
