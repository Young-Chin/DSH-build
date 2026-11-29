// dsh-qwen-mm-plugins — browser half (prebuilt client bundle).
//
// Registers a `settings.section` page ("Qwen 多模态"):
//   - API key management through the DSH credentials seam (the baked
//     `api.credentials.describe` / `api.credentials.set` remote)
//   - a capability list with live status from the host `qwen-mm-caps`
//     session projection and install/enable/disable buttons that submit
//     `/qwen-mm install|disable <cap>` commands.
// The key never touches the session log or settings.yaml; it lives in the
// host's credential store ($DSH_HOME/.credentials.yaml, 0600).
// No build step: this file IS the bundle the client module loader serves
// (one file — the boot graph registers a single bundle per package).
window.__ModuleLoader__.load({
  id: 'dsh-qwen-mm-plugins',
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    var react = require('react');
    const { createElement: h, useState, useEffect, useCallback } = react;

    const REF = 'QMP_DASHSCOPE_API_KEY';
    const GET_KEY_URL = 'https://bailian.console.aliyun.com/#/api-key';
    // Generic mask shown when the key is configured but its value is not
    // available on this page load (the credentials remote never discloses
    // it). Focusing the field clears the mask for entering a new key.
    const KEY_MASK = '••••••••••••••••';
    // The credentials remote never returns the value, so remember the last
    // saved key here (module scope = survives tab switches and section
    // remounts; cleared on a fresh page load, which is unavoidable without
    // the host disclosing the secret).
    let savedKeyCache = '';

    // ── styles ───────────────────────────────────────────────────────────────
    const css =
      '.qmp_wrap{display:flex;flex-direction:column;gap:16px;max-width:720px;font-size:13px;line-height:1.55;color:var(--dsw-alias-label-primary);flex:none}' +
      '.qmp_card{border:1px solid var(--dsw-alias-border-l2);border-radius:12px;padding:16px 18px;display:flex;flex-direction:column;gap:12px;background:var(--dsw-alias-bg-module-platform,transparent);flex:none}' +
      '.qmp_pageTitle{font-size:16px;font-weight:500;line-height:24px}' +
      '.qmp_cardHead{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}' +
      '.qmp_cardTitle{font-size:14px;font-weight:500;line-height:22px}' +
      '.qmp_cardDesc{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary);margin-top:2px}' +
      '.qmp_hint{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}' +
      '.qmp_err{font-size:12px;line-height:18px;color:var(--dsw-alias-state-error-primary)}' +
      '.qmp_link{color:var(--dsw-alias-brand-primary);text-decoration:none}' +
      '.qmp_link:hover{text-decoration:underline}' +
      '.qmp_keyRow{display:flex;gap:10px;align-items:center}' +
      '.qmp_input{box-sizing:border-box;flex:1;min-width:0;height:34px;padding:0 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-1,transparent);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px}' +
      '.qmp_input:focus{border-color:var(--dsw-alias-brand-primary);outline:none}' +
      '.qmp_input::placeholder{color:var(--dsw-alias-label-dimmed)}' +
      '.qmp_btn{box-sizing:border-box;height:34px;padding:0 18px;border:none;border-radius:8px;background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground);font:inherit;font-weight:500;cursor:pointer;flex:none}' +
      '.qmp_btn:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}' +
      '.qmp_btn:disabled{opacity:.4;cursor:default}' +
      '.qmp_statusDot{width:8px;height:8px;border-radius:50%;display:inline-block;flex:none}' +
      '.qmp_statusDotOn{background:var(--dsw-alias-state-success-primary)}' +
      '.qmp_statusDotOff{background:var(--dsw-alias-state-error-primary)}' +
      '.qmp_keyStatus{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:500;color:var(--dsw-alias-label-secondary);flex:none;padding-top:2px}' +
      '.qmp_saved{font-size:12px;color:var(--dsw-alias-state-success-primary);font-weight:500}' +
      '.qmp_caps{display:flex;flex-direction:column}' +
      '.qmp_cap{padding:12px 2px;display:flex;gap:12px;align-items:flex-start}' +
      '.qmp_cap + .qmp_cap{border-top:1px solid var(--dsw-alias-border-l2)}' +
      '.qmp_capMain{flex:1;min-width:0}' +
      '.qmp_capName{display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-weight:600;font-size:13px}' +
      '.qmp_capDesc{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px;margin-top:3px}' +
      '.qmp_capSide{flex:none;display:flex;justify-content:flex-end;min-width:64px}' +
      '.qmp_badge{font-size:11px;font-weight:600;line-height:16px;padding:1px 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l3);flex:none}' +
      '.qmp_badgeOn{color:var(--dsw-alias-state-success-primary);border-color:currentColor}' +
      '.qmp_badgeWarn{color:var(--dsw-alias-state-warn-label);border-color:currentColor}' +
      '.qmp_badgeOff{color:var(--dsw-alias-label-tertiary)}' +
      '.qmp_miniBtn{box-sizing:border-box;height:28px;padding:0 12px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;font-weight:500;cursor:pointer;white-space:nowrap}' +
      '.qmp_miniBtn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}' +
      '.qmp_miniBtn:disabled{opacity:.5;cursor:default}' +
      '.qmp_miniBtnPrimary{color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}' +
      '.qmp_miniBtnPrimary:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}' +
      '.qmp_miniBtnDanger{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary)}' +
      '.qmp_miniBtnDanger:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover-danger)}' +
      '.qmp_note{font-size:12px;line-height:18px;color:var(--dsw-alias-state-warn-label);font-weight:500}' +
      '.qmp_modelRow{display:flex;gap:12px;flex:none}' +
      '.qmp_modelField{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}' +
      '.qmp_modelLabel{font-size:12px;font-weight:500;color:var(--dsw-alias-label-secondary)}' +
      '.qmp_modelField .qmp_input{flex:none;min-height:34px}' +
      '.qmp_select{cursor:pointer}' +
      '.qmp_modelSave{align-self:flex-end}';
    if (typeof document !== 'undefined') {
      const tagId = 'dsh-qwen-mm-plugins/section.css';
      if (document.querySelector('style[data-plugin-css="' + tagId + '"]') === null) {
        const tag = document.createElement('style');
        tag.dataset.plugin = 'dsh-qwen-mm-plugins';
        tag.dataset.pluginCss = tagId;
        tag.textContent = css;
        document.head.appendChild(tag);
      }
    }

    // ── key controller hook ──────────────────────────────────────────────────
    function useKeyController(api) {
      const [state, setState] = useState({ status: 'loading', error: null });
      const [draft, setDraft] = useState('');
      const [focused, setFocused] = useState(false);

      const load = useCallback(async () => {
        setState((s) => ({ ...s, status: 'loading', error: null }));
        try {
          // DSH 0.2.2：客户端远程调用改为 ctx.remote.<ns>.<method>(...)，返回 { ok, value }
          const response = await api.credentials.describe([REF]);
          if (!response || response.ok !== true) throw new Error((response && response.error && response.error.message) || 'describe failed');
          const entry = (response.value || {})[REF];
          if (entry === undefined) throw new Error('credential entry missing');
          setFocused(false);
          if (entry.configured === true) {
            setDraft(savedKeyCache !== '' ? savedKeyCache : KEY_MASK);
          } else {
            savedKeyCache = '';
            setDraft('');
          }
          setState({
            status: 'ready',
            error: null,
            configured: entry.configured === true,
            writable: entry.writable !== false,
          });
        } catch (error) {
          setState({ status: 'error', error: error?.message ?? String(error) });
        }
      }, [api]);

      useEffect(() => {
        void load();
      }, [load]);

      const save = async () => {
        if (draft === '' || draft === KEY_MASK) return;
        setState((s) => ({ ...s, status: 'saving', error: null }));
        const savedValue = draft;
        try {
          const response = await api.credentials.set(REF, savedValue);
          if (!response || response.ok !== true) throw new Error((response && response.error && response.error.message) || 'save failed');
          await load();
          savedKeyCache = savedValue;
          setDraft(savedValue);
          setState((s) => ({ ...s, status: 'ready', error: null, saved: true }));
          setTimeout(() => setState((s) => ({ ...s, saved: false })), 2500);
        } catch (error) {
          setState((s) => ({ ...s, status: 'error', error: error?.message ?? String(error) }));
        }
      };

      const onFocus = () => {
        if (draft === KEY_MASK) setDraft('');
        setFocused(true);
      };
      const onBlur = () => {
        setFocused(false);
        if (draft === '' && state.configured) setDraft(KEY_MASK);
      };

      return { state, draft, focused, setDraft, load, save, onFocus, onBlur };
    }

    // ── caps + models controller hook ────────────────────────────────────────
    function useCapsController(sessions) {
      const [caps, setCaps] = useState([]);
      const [models, setModels] = useState(null);
      const [capsNote, setCapsNote] = useState(null);
      const [actionNote, setActionNote] = useState(null);
      const [busyCap, setBusyCap] = useState(false);

      const currentSession = useCallback(() => {
        try {
          // DSH 0.2.2：快照形状是 { byId: { [id]: summary } }，没有 `current`。
          // 当前会话 = 被主视图保留（retainedBy.mainView > 0）的那一个。
          const snapshot = sessions.list.getSnapshot();
          const rows = Object.values((snapshot && snapshot.byId) || {});
          const main = rows.find((row) => ((row && row.retainedBy && row.retainedBy.mainView) || 0) > 0);
          const picked = main !== undefined ? main : rows[0];
          if (picked === undefined || picked.id === undefined) return undefined;
          const binding = sessions.binding(picked.id);
          return binding && binding.session ? binding.session : undefined;
        } catch {
          return undefined;
        }
      }, [sessions]);

      const loadCaps = useCallback(() => {
        const session = currentSession();
        if (!session) {
          setCapsNote('打开一个会话后即可查看与管理能力（状态来自会话投影）。');
          return;
        }
        try {
          const face = session.projections.faceOf('qwen-mm-caps');
          const value = face.getSnapshot();
          setCaps(Array.isArray(value && value.caps) ? value.caps : []);
          setCapsNote(null);
        } catch {
          setCapsNote('无法读取能力状态（qwen-mm-caps 投影不可用）。');
        }
        try {
          const modelsFace = session.projections.faceOf('qwen-mm-models');
          const modelsValue = modelsFace.getSnapshot();
          if (modelsValue && typeof modelsValue.vl === 'string') {
            const options = Array.isArray(modelsValue.options) ? modelsValue.options : [];
            // Keep the previous object when nothing changed: the 2.5s poll
            // must not reset drafts the user is still editing.
            setModels((prev) =>
              prev && prev.vl === modelsValue.vl && prev.omni === modelsValue.omni && prev.options === options
                ? prev
                : { vl: modelsValue.vl, omni: modelsValue.omni, options });
          }
        } catch {
          // models projection unavailable — the card shows a hint instead
        }
      }, [currentSession]);

      useEffect(() => {
        loadCaps();
        const graceUntil = { t: 0 };
        const ping = () => {
          const session = currentSession();
          if (session) void session.command('/qwen-mm caps').catch(() => {});
        };
        const t = setInterval(() => {
          loadCaps();
          // The host has no session event when the background install
          // finishes, so ping a no-op command to force a fresh fold — both
          // while installing and for a short grace period after it ends, so
          // the final mounted + probed state always lands in a frame.
          const now = Date.now();
          if (caps.some((c) => c.installing)) {
            graceUntil.t = now + 10000;
            ping();
          } else if (now < graceUntil.t) {
            ping();
          }
        }, 2500);
        return () => clearInterval(t);
      }, [loadCaps, caps, currentSession]);

      const runCapAction = async (action, id) => {
        const session = currentSession();
        if (!session) {
          setCapsNote('请先打开一个会话再执行安装/停用。');
          return;
        }
        setBusyCap(true);
        setActionNote(`已提交 /qwen-mm ${action} ${id}，状态刷新中…`);
        try {
          const result = await session.command(`/qwen-mm ${action} ${id}`);
          if (!result.ok) setActionNote('命令提交失败');
          loadCaps();
        } catch (error) {
          setActionNote('命令提交失败：' + (error?.message ?? String(error)));
        } finally {
          setBusyCap(false);
          setTimeout(() => setActionNote(null), 4000);
        }
      };

      const saveModels = async (kind, id) => {
        const session = currentSession();
        if (!session) {
          setCapsNote('请先打开一个会话再修改模型。');
          return;
        }
        setBusyCap(true);
        setActionNote(`已提交 /qwen-mm model set ${kind} ${id}，刷新中…`);
        try {
          const result = await session.command(`/qwen-mm model set ${kind} ${id}`);
          if (!result.ok) setActionNote('命令提交失败');
          loadCaps();
        } catch (error) {
          setActionNote('命令提交失败：' + (error?.message ?? String(error)));
        } finally {
          setBusyCap(false);
          setTimeout(() => setActionNote(null), 4000);
        }
      };

      return { caps, models, capsNote, actionNote, busyCap, runCapAction, saveModels };
    }

    // ── capability row ───────────────────────────────────────────────────────
    function CapRow({ cap, busy, onAction }) {
      const badge = cap.skillOnly
        ? h('span', { className: 'qmp_badge qmp_badgeOff' }, '未随插件分发')
        : cap.core
          ? h('span', { className: 'qmp_badge qmp_badgeOn' }, '核心 · 已启用')
          : cap.installing
            ? h('span', { className: 'qmp_badge qmp_badgeWarn' }, '安装中…')
            : cap.mounted
              ? h('span', { className: 'qmp_badge qmp_badgeOn' }, '已启用')
              : cap.installed
                ? h('span', { className: 'qmp_badge qmp_badgeWarn' }, '未启用')
                : h('span', { className: 'qmp_badge qmp_badgeOff' }, '未安装');

      const depHint = !cap.skillOnly && cap.missing && cap.missing.length > 0
        ? h('span', { className: 'qmp_hint' }, '缺系统依赖：' + cap.missing.join('、'))
        : null;

      let button = null;
      if (!cap.skillOnly && !cap.core) {
        if (cap.installing) {
          button = h('button', { className: 'qmp_miniBtn', disabled: true }, '安装中…');
        } else if (cap.mounted) {
          // Mounted wins over the (possibly stale) installed flag, mirroring
          // the badge order above, so badge and button never disagree.
          button = h('button', { className: 'qmp_miniBtn', disabled: busy, onClick: () => onAction('disable', cap.id) }, '停用');
        } else if (!cap.installed) {
          button = h('button', { className: 'qmp_miniBtn qmp_miniBtnPrimary', disabled: busy, onClick: () => onAction('install', cap.id) }, '安装');
        } else {
          button = h('button', { className: 'qmp_miniBtn qmp_miniBtnPrimary', disabled: busy, onClick: () => onAction('install', cap.id) }, '启用');
        }
      }

      return h('div', { className: 'qmp_cap' },
        h('div', { className: 'qmp_capMain' },
          h('div', { className: 'qmp_capName' },
            cap.id,
            badge,
            depHint),
          h('div', { className: 'qmp_capDesc' }, cap.desc),
          cap.installError ? h('div', { className: 'qmp_err', style: { marginTop: 4 } }, '安装失败：' + cap.installError) : null),
        h('div', { className: 'qmp_capSide' }, button));
    }

    // ── key card ─────────────────────────────────────────────────────────────
    function KeyCard({ k }) {
      const { state, draft, focused, save, load, onFocus, onBlur, setDraft } = k;
      const busy = state.status === 'saving';
      return h('div', { className: 'qmp_card' },
        h('div', { className: 'qmp_cardHead' },
          h('div', null,
            h('div', { className: 'qmp_cardTitle' }, 'Qwen API Key'),
            h('div', { className: 'qmp_cardDesc' },
              '用于 Qwen VL/Omni 云端调用。还没有 key？前往 ',
              h('a', { className: 'qmp_link', href: GET_KEY_URL, target: '_blank', rel: 'noreferrer' }, '阿里云百炼密钥管理'),
              ' 创建（免费额度每模型 100 万 token / 90 天；ASR 类模型需在业务空间开通）。')),
          state.configured
            ? h('span', { className: 'qmp_keyStatus' }, h('span', { className: 'qmp_statusDot qmp_statusDotOn' }), '已配置')
            : h('span', { className: 'qmp_keyStatus' }, h('span', { className: 'qmp_statusDot qmp_statusDotOff' }), '未配置')),
        h('div', { className: 'qmp_keyRow' },
          h('input', {
            className: 'qmp_input', type: focused ? 'text' : 'password', value: draft,
            placeholder: state.configured ? '输入新 key 以更换' : '粘贴 sk- 开头的 key',
            onFocus,
            onBlur,
            onChange: (e) => setDraft(e.target.value),
          }),
          h('button', { className: 'qmp_btn', disabled: busy || state.writable === false, onClick: () => void save() }, busy ? '保存中…' : '保存')),
        state.error ? h('div', { className: 'qmp_err' }, '保存失败：' + state.error) : null,
        h('div', null,
          state.saved ? h('span', { className: 'qmp_saved' }, '✓ 已保存，立即生效 · ') : null,
          h('span', { className: 'qmp_hint' }, '无需重启 DSH：MCP 子进程自动重启加载新 key（可用 /qwen-mm verify 校验）。')));
    }

    // ── caps card ────────────────────────────────────────────────────────────
    function CapsCard({ c }) {
      const { caps, capsNote, actionNote, busyCap, runCapAction } = c;
      return h('div', { className: 'qmp_card' },
        h('div', { className: 'qmp_cardHead' },
          h('div', null,
            h('div', { className: 'qmp_cardTitle' }, '能力'),
            h('div', { className: 'qmp_cardDesc' }, '各能力独立安装：安装向共享 venv 补充依赖并挂载 MCP 工具；停用移除工具（依赖保留，可随时重新启用）。能力级依赖卸载不被上游支持（单一发行包、依赖共享），故不提供卸载。'))),
        actionNote ? h('div', { className: 'qmp_note' }, actionNote) : null,
        capsNote ? h('div', { className: 'qmp_hint' }, capsNote) : null,
        h('div', { className: 'qmp_caps' },
          caps.map((cap) => h(CapRow, { key: cap.id, cap, busy: busyCap, onAction: runCapAction }))));
    }

    // ── models card ──────────────────────────────────────────────────────────
    const CUSTOM_OPTION = '__custom__';
    // One model selector: a dropdown of the gateway catalog, with a
    // "自定义…" entry that switches to free text for IDs the catalog lacks.
    // When the catalog is empty (fetch failed / no key) it degrades to the
    // original text input.
    function ModelField({ label, draft, setDraft, options, busy }) {
      const [custom, setCustom] = useState(false);
      const listMode = !custom && options.length > 0;
      const opts = options.includes(draft) || draft === '' ? options : [draft, ...options];
      return h('div', { className: 'qmp_modelField' },
        h('label', { className: 'qmp_modelLabel' }, label),
        listMode
          ? h('select', {
              className: 'qmp_input qmp_select',
              value: draft,
              disabled: busy,
              onChange: (e) => {
                if (e.target.value === CUSTOM_OPTION) setCustom(true);
                else setDraft(e.target.value);
              },
            },
              opts.map((id) => h('option', { key: id, value: id }, id)),
              h('option', { key: CUSTOM_OPTION, value: CUSTOM_OPTION }, '自定义…'))
          : h('div', { className: 'qmp_keyRow' },
              h('input', {
                className: 'qmp_input',
                value: draft,
                disabled: busy,
                placeholder: '输入模型 ID',
                onChange: (e) => setDraft(e.target.value),
              }),
              options.length > 0
                ? h('button', { className: 'qmp_miniBtn', disabled: busy, onClick: () => setCustom(false) }, '列表')
                : null));
    }

    function ModelsCard({ c }) {
      const { models, busyCap, saveModels } = c;
      const [draftVl, setDraftVl] = useState('');
      const [draftOmni, setDraftOmni] = useState('');

      useEffect(() => {
        if (models) {
          setDraftVl(models.vl);
          setDraftOmni(models.omni);
        }
      }, [models]);

      const save = () => {
        if (draftVl.trim() !== '') void saveModels('vl', draftVl.trim());
        if (draftOmni.trim() !== '') void saveModels('omni', draftOmni.trim());
      };

      const options = models && Array.isArray(models.options) ? models.options : [];

      return h('div', { className: 'qmp_card' },
        h('div', { className: 'qmp_cardHead' },
          h('div', null,
            h('div', { className: 'qmp_cardTitle' }, '模型'),
            h('div', { className: 'qmp_cardDesc' }, '下拉列表来自当前网关的模型目录（/models）；选「自定义…」可填写目录之外的模型 ID。保存后立即生效，无需重启 DSH。'))),
        models === null
          ? h('div', { className: 'qmp_hint' }, '打开一个会话后即可查看与修改模型。')
          : h('div', { className: 'qmp_modelRow' },
              h(ModelField, { label: 'VL 模型（图像）', draft: draftVl, setDraft: setDraftVl, options, busy: busyCap }),
              h(ModelField, { label: 'Omni 模型（音视频）', draft: draftOmni, setDraft: setDraftOmni, options, busy: busyCap }),
              h('button', { className: 'qmp_btn qmp_modelSave', disabled: busyCap, onClick: save }, '保存')));
    }

    // ── section ──────────────────────────────────────────────────────────────
    function Section({ api, sessions }) {
      const k = useKeyController(api);
      const c = useCapsController(sessions);

      if (k.state.status === 'loading') return h('div', { className: 'qmp_wrap' }, h('div', null, '加载中…'));
      if (k.state.status === 'error')
        return h('div', { className: 'qmp_wrap' },
          h('div', { className: 'qmp_err' }, '读取失败：' + (k.state.error ?? '')),
          h('button', { className: 'qmp_btn', onClick: () => void k.load() }, '重试'));

      return h('div', { className: 'qmp_wrap' },
        h('div', { className: 'qmp_card' },
          h('div', { className: 'qmp_pageTitle' }, 'Qwen 多模态插件'),
          h('div', { className: 'qmp_hint' },
            '为 DeepSeek Harness 接入 Qwen-MM-Plugins 多模态能力（图像理解、OCR、grounding、ASR、音视频理解）。密钥仅存本机凭据库，只注入 MCP 子进程，不进会话日志。')),
        h(KeyCard, { k }),
        h(ModelsCard, { c }),
        h(CapsCard, { c }));
    }

    function apply(ctx) {
      // DSH 0.2.2 的 connection 服务只暴露 { rpc, state, generation, ... }，没有 .api；
      // 浏览器侧的远程调用入口是 `remote` 服务（ctx.remote.credentials.*）。
      const api = ctx.get('remote');
      const sessions = ctx.get('sessions');
      ctx.slots.inject('settings.section', () =>
        ctx.slots.register(
          {
            name: 'settings.section',
            id: 'qwen-mm-plugins',
            order: 50,
            label: () => 'Qwen 多模态',
            inject: () => ({ api, sessions }),
          },
          Section,
        ),
      );
    }

    exports.apply = apply;
    exports.inject = ['slots', 'sessions', 'remote', 'remote.credentials'];
    return module.exports;
  },
});
