# _template

新插件骨架。复制整个目录到 `plugins/<你的包名>/`，然后：

1. 改 `package.json` 的 `name`（建议 `@local/…` 或自己的 scope）与 `exports`；
2. 改 `lib/client.js` 里 `__ModuleLoader__.load` 的 `id` 为新包名；
3. 在 `lib/index.js` 的 `apply(ctx)` 里实现 Host 逻辑；
4. 需要安装器时参考 `../dsh-qwen-mm-plugins/install.js`（幂等 profile 接线）；
   否则按 `../../docs/DEVELOPMENT.md` 的「手动安装两步」接线；
5. 根 README 的插件清单加一行。

约定与坑位见仓库 [docs/DEVELOPMENT.md](../../docs/DEVELOPMENT.md)。