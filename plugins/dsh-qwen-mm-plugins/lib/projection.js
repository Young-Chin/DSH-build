// DSH-build modification: publish capability and model state using the DSH wire contract.
// Session projection publishing capability status to the Web page. Folds on
// the built-in command lifecycle events (command/run + command/done), so the
// page sees post-effect state without any custom durable event types.
import { z } from 'zod';

const capsProjectionSchema = z.object({
  caps: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      desc: z.string(),
      installed: z.boolean(),
      mounted: z.boolean(),
      missing: z.array(z.string()),
      installing: z.boolean(),
      installError: z.string().optional(),
      skillOnly: z.boolean(),
      core: z.boolean(),
    }),
  ),
});

export function registerProjection(ctx, statusOfAll) {
  ctx.sessionProjections.register({
    key: 'qwen-mm-caps',
    stateSchema: capsProjectionSchema,
    init: () => statusOfAll(),
    apply: (state, event) =>
      (event?.type === 'command/run' && event?.data?.name === 'qwen-mm') || event?.type === 'command/done'
        ? statusOfAll()
        : state,
    // DSH 0.2.2: client-visible publishing requires `wire`; the old top-level
    // `view`/`schema` fields are silently ignored and nothing reaches the page.
    wire: {
      viewSchema: capsProjectionSchema,
      view: (state) => state,
    },
    stateVersion: 2,
  });
}

// ── model configuration projection ──────────────────────────────────────────
const modelsProjectionSchema = z.object({
  vl: z.string(),
  omni: z.string(),
  // Gateway catalog for the settings dropdowns; rev bumps when a background
  // refresh lands so already-connected pages receive the list once.
  options: z.array(z.string()),
  rev: z.number(),
});

export function registerModelsProjection(ctx, loadModels) {
  ctx.sessionProjections.register({
    key: 'qwen-mm-models',
    stateSchema: modelsProjectionSchema,
    init: () => loadModels(),
    apply: (state, event) => {
      const fresh = loadModels();
      const commandEvent =
        (event?.type === 'command/run' && event?.data?.name === 'qwen-mm') || event?.type === 'command/done';
      return commandEvent || fresh.rev !== state.rev ? fresh : state;
    },
    wire: {
      viewSchema: modelsProjectionSchema,
      view: (state) => state,
    },
    stateVersion: 2,
  });
}
