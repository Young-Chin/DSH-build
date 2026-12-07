// DSH-build modification: require bounded, confirmed activation for optional servers.
// Mount one MCP server through dsh-mcp-client, with the shared activation
// failure logging used by both the api child and the extra capabilities.
import { Config as mcpConfig, apply as mcpApply, inject as mcpInject, name as mcpName } from '@deepseek-ai/dsh-mcp-client';

export function mountMcpServer(ctx, config, label) {
  const fiber = ctx.plugin(
    { apply: mcpApply, inject: mcpInject, name: mcpName },
    mcpConfig(config), // Dynamic mounts need the installed bridge's timeout and transport defaults.
  );
  // ctx.plugin returns a Fiber & PromiseLike<Fiber>: assimilate before
  // attaching handlers so activation rejections are observed, not thrown.
  Promise.resolve(fiber).then(undefined, (error) => {
    ctx.logger.warn(
      `[qwen-mm-plugins] ${label} MCP activation failed: %s`,
      error?.message ?? String(error),
    );
  });
  return fiber;
}

// Cordis 4 FiberState.ACTIVE is a TypeScript const enum, not a JS export.
// Awaiting a Fiber can also resolve in PENDING (e.g. unsatisfied inject).
const ACTIVE = 2;
export async function waitForActivation(fiber, timeoutMs) {
  let timer;
  try {
    const active = await Promise.race([fiber, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('MCP startup timed out')), timeoutMs);
    })]);
    if (active?.state !== ACTIVE) throw new Error('MCP startup did not activate the plugin');
  } finally {
    clearTimeout(timer);
  }
}

export async function disposeFiber(fiber) {
  try {
    await fiber?.dispose?.();
  } catch {
    // the previous generation may have never activated
  }
}
