# Qwen multimodal tools for DSH

[中文](README.zh.md) · Modified by DSH-build from [ShuiHan268/dsh-qwen-mm-plugins at df6a993](https://github.com/ShuiHan268/dsh-qwen-mm-plugins/tree/df6a993). This fork updates the DSH integration, safety defaults, installation, and documentation. [Apache-2.0](LICENSE).

Use [Qwen-MM-Plugins](https://github.com/QwenLM/Qwen-MM-Plugins) for image understanding, OCR, transcription, and audiovisual analysis through 12 MCP tools and a bundled skill. **Local media may be sent to your gateway, DashScope, OSS, or an independently deployed segmentation server. Only submit media you are authorized to upload.**

## Install

Tested against DSH 0.3.0-rc.2 (declared `engines.dsh: ^0.3.0-rc.2`). Install `uv` (with `uvx`) first, plus `ffmpeg`/`ffprobe` for audio and video. Python dependencies may be downloaded at first activation. **If you previously installed a plain plugin row, migrate it first.**

- In **Plugins → Add plugin**, select the absolute `plugins/dsh-qwen-mm-plugins` directory in this checkout, not the upstream npm package. Check both bundle selection and entry activation. Follow the host's restart prompt after an upgrade.
- CLI alternative from this package: `node install.js --profile desktop --dry-run`, then omit `--dry-run` to install. The profile must exist. Set `DSH_CLI` to the official CLI executable if `dsh` is not on PATH. The wrapper delegates to `dsh plugin … add`; it does not edit your patch, bootstrap uv, or remove environments. `--offline` applies to the package operation only.
- Configure `venvPath`, `installSource`, `baseUrl`, and model settings in DSH. Choose an existing **dedicated, working** environment or a new absolute path. Existing incomplete directories are not cleared. An explicitly empty `venvPath` selects `uvx` mode without optional capability installation. The old installer flags `--install-source` and `--skip-venv` are no longer used.

## Migration

The legacy installer inserted a row directly in the profile's `cordis.patch.yml`; the bundle supplies that row now. Do not keep both. Stop the target profile, back up its configuration, and note the old row's full `config` and disabled state. Remove **only that row** from its `insert` list, preserving other plugins. Remove the former plain dependency with `dsh plugin --profile <name> remove dsh-qwen-mm-plugins`, then add the bundle. Before restarting, preserve non-default settings in a top-level override with `id: qwen-mm-plugins` and the complete `config`. Reconcile any existing override for that ID; review custom IDs/expressions manually. The CLI preflight recognizes the old installer's conventional row; GUI installation does not run the wrapper. Do not copy API keys or delete the venv.

To uninstall the new bundle use the Plugin Manager or `dsh plugin --profile <name> remove dsh-qwen-mm-plugins`. User overrides, Python environments and credentials are not erased.

## Use and verify

1. Open **Settings → Qwen 多模态**, save the API key, and run `/qwen-mm status`. `/qwen-mm verify` contacts the configured gateway. An existing key in the standalone Qwen config may be migrated to the DSH credential store automatically.
2. `/qwen-mm caps` lists capabilities; use `/qwen-mm install <cap>` or `/qwen-mm disable <cap>`. The `api` capability comes with the plugin; `edu-agent` is not bundled. Search providers, Blender, and FreeCAD need their own prerequisites.
3. Start a new session and attach authorized media, e.g. “Transcribe this audio with timestamps.” Select a model with `/qwen-mm model set <vl|omni> <id>`. SAM3 is a separate optional service: enabling the plugin does not start it. Protect remote access with an authenticated TLS proxy or a controlled tunnel.

![Qwen settings](docs/settings-page.png)

Developer checks: install package dependencies, then run `npm test` and `python3 -IB test/sam3_runtime_test.py`. On POSIX, `DSH_CLI=/path/to/dsh node scripts/native-smoke.mjs` installs twice in a scratch profile, exercises `/qwen-mm status` and an offline MCP handshake, removes the bundle, and checks the original composition. These tests do not check cloud availability or billing.
