// Host half of a DSH plugin. Mounted as a loader row in a profile patch:
//   - insert:
//       - id: my-plugin
//         name: '@local/dsh-plugin-template'
//         config: {}
// See docs/DEVELOPMENT.md for the install recipe and DSH 0.2.2 API gotchas.
export const name = '@local/dsh-plugin-template';

// Services this plugin needs before apply() runs (cordis inject).
export const inject = [];

export function apply(ctx) {
  // Register services / commands / projections / skills here, e.g.:
  //   ctx.commands.register({ name: 'my-plugin', description: '…',
  //     input: { hint: '<args>' }, handler: async ({ rawInput }) => … });
  // Resources must be owned by ctx.effect / ctx.on so disposal is automatic.
}