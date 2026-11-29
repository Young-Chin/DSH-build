// Browser half: this file IS the bundle (no build step). The factory id must
// equal the package name. React comes from the browser module table.
// Register into a slot that already allocates space; inherit theme tokens.
window.__ModuleLoader__.load({
  id: '@local/dsh-plugin-template',
  factory: (require) => {
    const module = { exports: {} };
    const react = require('react');
    const { createElement: h } = react;

    function apply(ctx) {
      // Example: a settings page.
      // const api = ctx.get('remote');
      // ctx.slots.inject('settings.section', () =>
      //   ctx.slots.register(
      //     { name: 'settings.section', id: 'my-plugin', order: 60,
      //       label: () => 'My Plugin', inject: () => ({ api }) },
      //     ({ api }) => h('div', null, 'hello')));
    }

    module.exports.apply = apply;
    module.exports.inject = ['slots'];
    return module.exports;
  },
});