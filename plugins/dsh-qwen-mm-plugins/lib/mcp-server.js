// Mount one MCP server through dsh-mcp-client, with the shared activation
// failure logging used by both the api child and the extra capabilities.
import { apply as mcpApply, inject as mcpInject, name as mcpName } from '@deepseek-ai/dsh-mcp-client';

export function mountMcpServer(ctx, config, label) {
  const fiber = ctx.plugin(
    { apply: mcpApply, inject: mcpInject, name: mcpName },
    config,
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

export async function disposeFiber(fiber) {
  try {
    await fiber?.dispose?.();
  } catch {
    // the previous generation may have never activated
  }
}
