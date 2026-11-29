/**
 * ai-souls: browser half.
 *
 * A compact chip in the composer dock opens the soul library. The library
 * itself is a full-width entry above the composer (`conversation.input.dock`),
 * so it opens upward without disturbing the composer's own dock row.
 */
window.__ModuleLoader__.load({
  id: '@f00y1n9/ai-souls',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useRef, useState } = React

    /**
     * Tiny shared state between the session-scoped chip and the frame-wide
     * dialog overlay. The overlay slot has no session id, so the chip hands
     * it over when it opens the dialog.
     */
    const soulUi = {
      open: false,
      sessionId: '',
      listeners: new Set(),
      set(next) {
        soulUi.open = next
        for (const listener of soulUi.listeners) listener()
      },
      subscribe(listener) {
        soulUi.listeners.add(listener)
        return () => soulUi.listeners.delete(listener)
      },
    }

    const NS = 'ai-souls'
    const API = '/ai-souls'
    const MAX_UPLOAD_BYTES = 12 * 1024 * 1024
    const DIALOG_ID = 'ai-souls-dialog'

    const EN = {
      dockEmpty: 'Give a soul',
      dockTitle: 'Open the soul library',
      dockActivePrefix: 'Soul · ',
      dockPresetPrefix: 'Preset · ',
      dockGlobalPrefix: 'Global · ',
      title: 'AI souls',
      subtitle: 'Give this session another persona',
      close: 'Close',
      tabInstalled: 'Installed',
      tabHub: 'AISoulHub',
      tabImport: 'Import ZIP',
      tabCreate: 'Create',
      current: 'Current session',
      presetActive: 'Session preset',
      presetActiveHint: 'This persona comes from the new-session preset. Applying another soul overrides it for this session.',
      globalActive: 'All sessions',
      globalHint: 'This soul is applied to every session, including new ones.',
      globalSoulLabel: 'Global soul',
      globalBadge: 'global',
      applyAllLabel: 'Apply to all sessions (including new ones)',
      applyAll: 'Apply to all',
      appliedAllStatus: 'Applied to all sessions and to new sessions.',
      clearedAllStatus: 'Cleared the soul from every session.',
      clearGlobal: 'Clear all',
      confirmGlobalTitle: 'Confirm global change',
      confirmGlobalApply: 'Apply “{name}” to every session (including new ones) and clear per-session choices?',
      confirmGlobalClear: 'Clear the soul from every session, including the global setting?',
      confirmGlobalApplyAction: 'Apply to all',
      confirmGlobalClearAction: 'Clear all',
      clear: 'Clear',
      clearBusy: 'Clearing…',
      apply: 'Apply',
      applied: 'Applied',
      applyBusy: 'Applying…',
      presetOn: 'Use as preset',
      presetOff: 'Unset preset',
      presetBusy: 'Saving…',
      presetBadge: 'preset',
      presetBrokenBadge: 'preset failed',
      presetNote: '“Use as preset” adds this soul to the new-session preset list.',
      remove: 'Remove',
      confirmRemove: 'Delete',
      cancel: 'Cancel',
      removeBusy: 'Removing…',
      emptyInstalled: 'No souls yet. Install one from AISoulHub, import a ZIP, or create one.',
      loadFailed: 'The soul library could not be loaded.',
      retry: 'Retry',
      loading: 'Loading…',
      searchPlaceholder: 'Search a name, tag, or author',
      search: 'Search',
      searching: 'Searching…',
      emptyHub: 'No matching soul.',
      hubEmptyQuery: 'Showing the latest published souls.',
      install: 'Install',
      installed: 'Installed',
      installBusy: 'Installing…',
      hubNote: 'Souls come from the public aisoulhub.io catalog. Installing downloads the package without applying it.',
      hubInstalledStatus: 'Installed. Apply it from the Installed tab when you are ready.',
      chooseFile: 'Choose a ZIP file',
      dropHint: 'or drop it here',
      importHint: 'Choose a .zip exported by AISoulHub or forge-ai-soul',
      import: 'Import & apply',
      importBusy: 'Importing…',
      importNote: 'You can also hand me the ZIP path and I will import it with the soul tool.',
      formName: 'Name',
      formNamePlaceholder: 'e.g. Qingyi',
      formDescription: 'One-line summary',
      formRelationship: 'Role / relationship',
      formPersonality: 'Personality',
      formTone: 'Voice',
      formBoundaries: 'Boundaries',
      formLanguage: 'Language',
      create: 'Create & apply',
      createBusy: 'Creating…',
      createHint: 'A name is required. Everything else is optional and can be edited later in the files.',
      footer: 'Souls live in',
      sessionRequired: 'Open a session first.',
      genericError: 'That did not work.',
      appliedStatus: 'This session now speaks as the soul.',
      clearedStatus: 'The session soul is cleared.',
      presetOnStatus: 'It now appears in the new-session preset list.',
      presetOffStatus: 'It no longer appears as a preset.',
      removedStatus: 'Removed.',
      importedStatus: 'Imported.',
      fileTooLarge: 'That ZIP is larger than 12 MB.',
      err_session_not_live: 'Open this session before giving it a soul.',
      err_unknown_soul: 'That soul is no longer installed.',
      err_preset_unavailable: 'Agent presets are not available in this profile.',
      err_preset_failed: 'The preset could not activate.',
      err_hub_unreachable: 'AISoulHub.io could not be reached. Check the network and try again.',
      err_hub_error: 'AISoulHub.io returned an error.',
      err_payload_too_large: 'That file is too large.',
      err_invalid_soul: 'That ZIP is not a usable soul package.',
      err_invalid_zip: 'That file is not a valid soul ZIP.',
      err_file_not_found: 'That file does not exist.',
      err_session_required: 'Open a session first.',
      err_invalid_input: 'Some required information is missing.',
      err_not_found: 'That item no longer exists.',
      err_invalid_json: 'The request was malformed.',
      err_internal_error: 'The plugin hit an internal error.',
      err_confirmation_required: 'This global change needs your confirmation.',
    }

    const ZH = {
      dockEmpty: '赋予灵魂',
      dockTitle: '打开灵魂库',
      dockActivePrefix: '灵魂 · ',
      dockPresetPrefix: '预设 · ',
      dockGlobalPrefix: '全局 · ',
      title: 'AI 灵魂',
      subtitle: '给当前会话换一种人格',
      close: '关闭',
      tabInstalled: '已安装',
      tabHub: 'AISoulHub',
      tabImport: '导入 ZIP',
      tabCreate: '本地创造',
      current: '当前会话',
      presetActive: '会话预设',
      presetActiveHint: '当前人格来自新建会话预设；赋予其他灵魂会覆盖它。',
      globalActive: '所有会话',
      globalHint: '这个灵魂已应用到所有会话，包括新建会话。',
      globalSoulLabel: '全局灵魂',
      globalBadge: '全局',
      applyAllLabel: '应用到所有会话（含新会话）',
      applyAll: '全部赋予',
      appliedAllStatus: '已应用到所有会话和新会话。',
      clearedAllStatus: '已取消所有会话的灵魂。',
      clearGlobal: '取消全局',
      confirmGlobalTitle: '确认全局切换',
      confirmGlobalApply: '将把「{name}」应用到所有会话（含新会话），并清除各会话的单独选择。',
      confirmGlobalClear: '将解除所有会话的灵魂，包括全局设置。',
      confirmGlobalApplyAction: '确认应用',
      confirmGlobalClearAction: '确认解除',
      clear: '解除',
      clearBusy: '解除中…',
      apply: '赋予',
      applied: '已赋予',
      applyBusy: '赋予中…',
      presetOn: '设为预设',
      presetOff: '取消预设',
      presetBusy: '保存中…',
      presetBadge: '预设',
      presetBrokenBadge: '预设未生效',
      presetNote: '「设为预设」会把灵魂放进新建会话的预设列表。',
      remove: '删除',
      confirmRemove: '确认删除',
      cancel: '取消',
      removeBusy: '删除中…',
      emptyInstalled: '还没有灵魂。可以从 AISoulHub 安装、导入 ZIP，或本地创造。',
      loadFailed: '灵魂库加载失败。',
      retry: '重试',
      loading: '加载中…',
      searchPlaceholder: '搜名字、标签或作者',
      search: '搜索',
      searching: '搜索中…',
      emptyHub: '没有匹配的灵魂。',
      hubEmptyQuery: '下面是最近发布的灵魂。',
      install: '安装',
      installed: '已安装',
      installBusy: '安装中…',
      hubNote: '灵魂来自 aisoulhub.io 的公开目录；安装只会下载，不会自动赋予。',
      hubInstalledStatus: '已安装。需要时在「已安装」里赋予当前会话。',
      chooseFile: '选择 ZIP 文件',
      dropHint: '或拖到这里',
      importHint: '选择一个由 AISoulHub 或 forge-ai-soul 导出的 .zip 灵魂包',
      import: '导入并赋予',
      importBusy: '导入中…',
      importNote: '也可以把 ZIP 路径直接告诉我，我用 soul 工具导入。',
      formName: '名字',
      formNamePlaceholder: '例如：清漪',
      formDescription: '一句话介绍',
      formRelationship: '角色 / 关系',
      formPersonality: '性格',
      formTone: '语气',
      formBoundaries: '边界',
      formLanguage: '语言',
      create: '创建并赋予',
      createBusy: '创建中…',
      createHint: '名字必填；其他字段可以留空，之后也能直接改文件。',
      footer: '灵魂保存在',
      sessionRequired: '请先打开一个会话。',
      genericError: '这次没有成功。',
      appliedStatus: '当前会话已切换为这个灵魂的人格。',
      clearedStatus: '已解除当前会话的灵魂。',
      presetOnStatus: '它已出现在新建会话的预设列表里。',
      presetOffStatus: '它不再作为预设出现。',
      removedStatus: '已删除。',
      importedStatus: '已导入。',
      fileTooLarge: '这个 ZIP 超过 12 MB。',
      err_session_not_live: '这个会话还没打开，先打开它再赋予灵魂。',
      err_unknown_soul: '这个灵魂已经不在库里了。',
      err_preset_unavailable: '当前配置不支持 Agent 预设。',
      err_preset_failed: '预设激活失败。',
      err_hub_unreachable: '连不上 AISoulHub.io，检查网络后再试。',
      err_hub_error: 'AISoulHub.io 返回了错误。',
      err_payload_too_large: '文件太大了。',
      err_invalid_soul: '这个 ZIP 不是可用的灵魂包。',
      err_invalid_zip: '这个文件不是有效的灵魂 ZIP。',
      err_file_not_found: '找不到这个文件。',
      err_session_required: '请先打开一个会话。',
      err_invalid_input: '缺少必要信息。',
      err_not_found: '这个内容已经不存在了。',
      err_invalid_json: '请求格式有误。',
      err_internal_error: '插件内部出错了。',
      err_confirmation_required: '全局切换需要你先确认。',
    }

    const CSS = `
      .ds-souls-row { display:flex; align-items:center; gap:6px; flex:none; }
      .ds-soul-chip { display:inline-flex; align-items:center; gap:6px; height:22px; padding:0 8px; border:1px solid transparent; border-radius:999px; background:transparent; color:var(--dsw-alias-label-secondary); font:inherit; font-size:12px; line-height:1; cursor:pointer; }
      .ds-soul-chip:hover { background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); }
      .ds-soul-chip:focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:1px; }
      .ds-soul-chip[data-active="true"] { color:var(--dsw-alias-label-primary); }
      .ds-soul-chip-name { max-width:170px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .ds-soul-chevron { width:11px; height:11px; opacity:.65; }

      .ds-souls-dock-panel { width:100%; display:flex; justify-content:center; padding:0 0 8px; }
      .ds-souls-panel { width:min(720px, 100%); max-height:52vh; display:flex; flex-direction:column; overflow:hidden; border:1px solid var(--dsw-alias-border-l2); border-radius:14px; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); outline:none; }
      .ds-souls-panel:focus-visible { border-color:var(--dsw-alias-brand-primary); }
      .ds-souls-head { display:flex; align-items:flex-start; gap:10px; padding:14px 16px 10px; border-bottom:1px solid var(--dsw-alias-border-l1); }
      .ds-souls-head-text { flex:1; min-width:0; }
      .ds-souls-title { margin:0; font-size:14px; font-weight:600; }
      .ds-souls-sub { margin-top:2px; font-size:12px; color:var(--dsw-alias-label-secondary); }
      .ds-souls-iconbtn { flex:none; width:24px; height:24px; border:0; border-radius:8px; background:transparent; color:var(--dsw-alias-label-secondary); font:inherit; font-size:16px; line-height:1; cursor:pointer; }
      .ds-souls-iconbtn:hover { background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); }
      .ds-souls-iconbtn:focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:1px; }
      .ds-souls-tabs { display:flex; gap:2px; padding:6px 12px 0; border-bottom:1px solid var(--dsw-alias-border-l1); }
      .ds-souls-tab { border:0; background:transparent; color:var(--dsw-alias-label-secondary); font:inherit; font-size:12px; padding:6px 10px 8px; border-bottom:2px solid transparent; cursor:pointer; }
      .ds-souls-tab:hover { color:var(--dsw-alias-label-primary); }
      .ds-souls-tab:focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:-2px; }
      .ds-souls-tab[data-active="true"] { color:var(--dsw-alias-label-primary); border-bottom-color:var(--dsw-alias-brand-primary); font-weight:500; }
      .ds-souls-body { flex:1; min-height:0; overflow:auto; padding:12px 16px 14px; display:flex; flex-direction:column; gap:8px; }
      .ds-souls-notice { border-radius:10px; padding:9px 10px; font-size:12px; line-height:1.5; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-secondary); }
      .ds-souls-error { margin:8px 16px 0; border-radius:10px; padding:8px 10px; font-size:12px; line-height:1.45; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-state-error-primary); border:1px solid var(--dsw-alias-state-error-primary); }
      .ds-souls-status { margin:8px 16px 0; font-size:12px; color:var(--dsw-alias-state-success-primary); }
      .ds-souls-activebar { display:flex; align-items:center; gap:8px; padding:9px 10px; border-radius:10px; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-2); font-size:12px; }
      .ds-souls-activebar-label { flex:none; font-size:11px; color:var(--dsw-alias-label-secondary); }
      .ds-souls-activebar-name { flex:1; min-width:0; font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .ds-souls-activebar-hint { flex:1; min-width:0; font-size:11px; line-height:1.4; color:var(--dsw-alias-label-secondary); }
      .ds-souls-list { display:flex; flex-direction:column; gap:4px; }
      .ds-souls-card { display:flex; align-items:flex-start; gap:12px; padding:9px 10px; border-radius:10px; border:1px solid transparent; }
      .ds-souls-card:hover { background:var(--dsw-alias-bg-layer-2); }
      .ds-souls-card-main { flex:1; min-width:0; }
      .ds-souls-card-title { display:flex; align-items:center; gap:6px; font-size:13px; font-weight:600; }
      .ds-souls-card-name { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .ds-souls-card-desc { margin-top:2px; font-size:12px; line-height:1.45; color:var(--dsw-alias-label-secondary); display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
      .ds-souls-badge { flex:none; font-size:11px; font-weight:400; line-height:1; padding:3px 6px; border-radius:5px; border:1px solid var(--dsw-alias-border-l1); color:var(--dsw-alias-label-secondary); }
      .ds-souls-badge[data-tone="warn"] { color:var(--dsw-alias-state-warn-primary); border-color:var(--dsw-alias-state-warn-primary); }
      .ds-souls-actions { display:flex; flex-wrap:wrap; gap:6px; justify-content:flex-end; flex:none; max-width:280px; }
      .ds-souls-btn { height:26px; padding:0 10px; border-radius:8px; border:1px solid var(--dsw-alias-border-l1); background:transparent; color:var(--dsw-alias-label-primary); font:inherit; font-size:12px; line-height:1; cursor:pointer; white-space:nowrap; }
      .ds-souls-btn:hover { background:var(--dsw-alias-bg-layer-2); }
      .ds-souls-btn:focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:1px; }
      .ds-souls-btn[disabled] { opacity:.55; cursor:default; }
      .ds-souls-btn-primary { border-color:var(--dsw-alias-brand-primary); background:var(--dsw-alias-brand-primary); color:#fff; }
      .ds-souls-btn-primary:hover { filter:brightness(1.06); background:var(--dsw-alias-brand-primary); }
      .ds-souls-btn-danger { color:var(--dsw-alias-state-error-primary); }
      .ds-souls-input, .ds-souls-select, .ds-souls-textarea { width:100%; border:1px solid var(--dsw-alias-border-l1); border-radius:8px; background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary); font:inherit; font-size:12px; padding:6px 8px; outline:none; }
      .ds-souls-input:focus-visible, .ds-souls-select:focus-visible, .ds-souls-textarea:focus-visible { border-color:var(--dsw-alias-brand-primary); outline:2px solid var(--dsw-alias-brand-primary); outline-offset:-1px; }
      .ds-souls-textarea { min-height:52px; resize:vertical; line-height:1.45; }
      .ds-souls-search { display:flex; gap:6px; }
      .ds-souls-search .ds-souls-input { flex:1; }
      .ds-souls-field { display:flex; flex-direction:column; gap:3px; }
      .ds-souls-label { font-size:11px; color:var(--dsw-alias-label-secondary); }
      .ds-souls-grid { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
      .ds-souls-drop { border:1px dashed var(--dsw-alias-border-l2); border-radius:10px; padding:16px; text-align:center; font-size:12px; line-height:1.5; color:var(--dsw-alias-label-secondary); cursor:pointer; }
      .ds-souls-drop[data-busy="true"] { opacity:.6; cursor:default; }
      .ds-souls-drop[data-over="true"] { border-color:var(--dsw-alias-brand-primary); background:var(--dsw-alias-bg-layer-2); }
      .ds-souls-drop strong { display:block; margin-bottom:2px; color:var(--dsw-alias-label-primary); font-weight:500; }
      .ds-souls-foot { padding:8px 16px 10px; border-top:1px solid var(--dsw-alias-border-l1); font-size:11px; color:var(--dsw-alias-label-secondary); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .ds-souls-foot code { font-family:inherit; background:var(--dsw-alias-bg-layer-2); padding:1px 4px; border-radius:4px; }
      .ds-souls-muted { font-size:11.5px; color:var(--dsw-alias-label-secondary); }
      .ds-souls-check { display:flex; align-items:center; gap:6px; font-size:12px; color:var(--dsw-alias-label-secondary); cursor:pointer; }
      .ds-souls-check input { accent-color:var(--dsw-alias-brand-primary); margin:0; }
      .ds-souls-confirm { display:flex; flex-direction:column; gap:8px; padding:10px 12px; border-radius:10px; border:1px solid var(--dsw-alias-state-warn-primary); background:var(--dsw-alias-bg-layer-2); }
      .ds-souls-confirm-title { font-size:12px; font-weight:600; color:var(--dsw-alias-label-primary); }
      .ds-souls-confirm-text { font-size:12px; line-height:1.5; color:var(--dsw-alias-label-secondary); }
      .ds-souls-confirm-actions { display:flex; gap:6px; justify-content:flex-end; }
    `

    async function request(path, init = {}) {
      const response = await fetch(API + path, {
        method: init.method ?? 'GET',
        headers: init.body === undefined ? { accept: 'application/json' } : { accept: 'application/json', 'content-type': 'application/json' },
        body: init.body,
      })
      const text = await response.text().catch(() => '')
      let payload
      try {
        payload = text ? JSON.parse(text) : {}
      } catch {
        const failure = new Error(`HTTP ${String(response.status)}${text ? `: ${text.slice(0, 160)}` : ''}`)
        failure.code = `http_${String(response.status)}`
        throw failure
      }
      if (!response.ok || payload?.ok === false) {
        const failure = new Error(payload?.error?.message ?? `HTTP ${String(response.status)}`)
        failure.code = payload?.error?.code ?? `http_${String(response.status)}`
        throw failure
      }
      return payload
    }

    function errorText(cause, t) {
      const key = cause?.code ? `err_${String(cause.code)}` : ''
      if (key) {
        const localized = t(key)
        if (localized && localized !== key) return localized
      }
      return cause?.message || t('genericError')
    }

    function readFileBase64(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => {
          const text = String(reader.result ?? '')
          const comma = text.indexOf(',')
          resolve(comma >= 0 ? text.slice(comma + 1) : '')
        }
        reader.onerror = () => reject(new Error('The file could not be read.'))
        reader.readAsDataURL(file)
      })
    }

    function Glyph({ active }) {
      return h(
        'svg',
        { width: 12, height: 12, viewBox: '0 0 16 16', 'aria-hidden': true },
        h('path', {
          d: 'M8 1.6c.9 2.2.2 3.4-.4 4.3-.8 1.3-1.9 2.3-1.9 3.9 0 1.8 1.4 3.1 3.2 3.1 1.6 0 2.8-1.1 2.8-2.7 0-1.1-.5-1.9-1-2.5-.2.7-.5 1.1-1 1.4.5-1.9-.1-3.4-1.7-7.5z',
          fill: active ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-state-idle-primary)',
        }),
      )
    }

    function Badge({ children, tone, title }) {
      return h('span', { className: 'ds-souls-badge', 'data-tone': tone, title }, children)
    }

    function SoulPanel({ sessionId, t, onApplied, onClose }) {
      const [tab, setTab] = useState('installed')
      const [souls, setSouls] = useState([])
      const [active, setActive] = useState(null)
      const [presetSoul, setPresetSoul] = useState(null)
      const [globalSoul, setGlobalSoul] = useState(null)
      const [applyAll, setApplyAll] = useState(false)
      const [pendingGlobal, setPendingGlobal] = useState(null)
      const [presetSupported, setPresetSupported] = useState(true)
      const [dataDir, setDataDir] = useState('')
      const [hubOrigin, setHubOrigin] = useState('https://aisoulhub.io')
      const [loading, setLoading] = useState(true)
      const [loadError, setLoadError] = useState('')
      const [error, setError] = useState('')
      const [statusKey, setStatusKey] = useState('')
      const [busy, setBusy] = useState('')
      const [confirmSlug, setConfirmSlug] = useState('')
      const [hubQuery, setHubQuery] = useState('')
      const [hubItems, setHubItems] = useState(null)
      const [hubBusy, setHubBusy] = useState(false)
      const [importFile, setImportFile] = useState(null)
      const [dragging, setDragging] = useState(false)
      const fileInputRef = useRef(null)
      const panelRef = useRef(null)
      const hubTried = useRef(false)
      const aliveRef = useRef(true)
      const [form, setForm] = useState({
        name: '',
        description: '',
        relationship: '',
        personality: '',
        tone: '',
        boundaries: '',
        language: 'zh-CN',
      })

      const load = useCallback(async () => {
        try {
          const payload = await request(`/library?sessionId=${encodeURIComponent(sessionId ?? '')}`)
          if (!aliveRef.current) return
          setSouls(payload.souls ?? [])
          setActive(payload.active ?? null)
          setPresetSoul(payload.presetSoul ?? null)
          setGlobalSoul(payload.global ?? null)
          setPresetSupported(payload.presetSupported !== false)
          setDataDir(payload.dataDir ?? '')
          setHubOrigin(payload.hubOrigin ?? 'https://aisoulhub.io')
          setLoadError('')
        } catch (cause) {
          if (!aliveRef.current) return
          setLoadError(errorText(cause, t))
        } finally {
          if (aliveRef.current) setLoading(false)
        }
      }, [sessionId, t])

      useEffect(() => {
        aliveRef.current = true
        return () => {
          aliveRef.current = false
        }
      }, [])

      useEffect(() => {
        void load()
      }, [load])

      useEffect(() => {
        const onFocus = () => void load()
        window.addEventListener('focus', onFocus)
        return () => window.removeEventListener('focus', onFocus)
      }, [load])

      useEffect(() => {
        panelRef.current?.focus()
      }, [])

      useEffect(() => {
        const onKey = (event) => {
          if (event.key === 'Escape') onClose()
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [onClose])

      function fail(cause) {
        setError(errorText(cause, t))
        setStatusKey('')
      }

      async function run(key, operation) {
        setBusy(key)
        setError('')
        setStatusKey('')
        try {
          await operation()
        } catch (cause) {
          fail(cause)
        } finally {
          if (aliveRef.current) setBusy('')
        }
      }

      function requireSession() {
        if (sessionId) return true
        setError(t('sessionRequired'))
        return false
      }

      async function performApply(slug, all) {
        if (!all && !requireSession()) return
        await run(`apply:${slug}`, async () => {
          await request('/apply', {
            method: 'POST',
            body: JSON.stringify({ sessionId, slug, all, confirm: all }),
          })
          await load()
          if (aliveRef.current) setStatusKey(all ? 'appliedAllStatus' : 'appliedStatus')
          onApplied?.()
        })
      }

      function requestApply(soul) {
        if (applyAll) {
          setPendingGlobal({ kind: 'apply', slug: soul.slug, name: soul.name })
          return
        }
        void performApply(soul.slug, false)
      }

      async function performClear(all) {
        if (!all && !requireSession()) return
        await run(all ? 'clear-global' : 'clear', async () => {
          await request('/clear', {
            method: 'POST',
            body: JSON.stringify(all ? { all: true, confirm: true } : { sessionId }),
          })
          await load()
          if (aliveRef.current) setStatusKey(all ? 'clearedAllStatus' : 'clearedStatus')
          onApplied?.()
        })
      }

      function requestClear() {
        if (active?.scope === 'global') {
          setPendingGlobal({ kind: 'clear' })
          return
        }
        void performClear(false)
      }

      function requestClearGlobal() {
        setPendingGlobal({ kind: 'clear' })
      }

      async function confirmGlobalChange() {
        const action = pendingGlobal
        setPendingGlobal(null)
        if (!action) return
        if (action.kind === 'apply') await performApply(action.slug, true)
        else await performClear(true)
      }

      async function togglePreset(soul) {
        await run(`preset:${soul.slug}`, async () => {
          await request('/preset', { method: 'POST', body: JSON.stringify({ slug: soul.slug, enabled: !soul.preset }) })
          await load()
          if (aliveRef.current) setStatusKey(soul.preset ? 'presetOffStatus' : 'presetOnStatus')
        })
      }

      async function removeSoul(soul) {
        setConfirmSlug('')
        await run(`remove:${soul.slug}`, async () => {
          await request('/remove', { method: 'POST', body: JSON.stringify({ slug: soul.slug }) })
          await load()
          if (aliveRef.current) setStatusKey('removedStatus')
          onApplied?.()
        })
      }

      async function searchHub(event) {
        event?.preventDefault?.()
        setHubBusy(true)
        setError('')
        try {
          const payload = await request(`/hub?q=${encodeURIComponent(hubQuery)}`)
          if (aliveRef.current) setHubItems(payload.items ?? [])
        } catch (cause) {
          if (aliveRef.current) fail(cause)
        } finally {
          if (aliveRef.current) setHubBusy(false)
        }
      }

      useEffect(() => {
        if (tab !== 'hub' || hubTried.current) return
        hubTried.current = true
        void searchHub()
      }, [tab])

      async function installHub(item) {
        await run(`install:${item.slug}`, async () => {
          await request('/install', { method: 'POST', body: JSON.stringify({ slug: item.slug }) })
          await load()
          if (aliveRef.current) setStatusKey('hubInstalledStatus')
          onApplied?.()
        })
      }

      async function importZip() {
        if (!importFile) return
        await run('import', async () => {
          const base64 = await readFileBase64(importFile)
          if (!base64) throw new Error(t('genericError'))
          const payload = await request('/import', {
            method: 'POST',
            body: JSON.stringify({ filename: importFile.name, base64 }),
          })
          const imported = payload.soul?.slug
          if (aliveRef.current) setImportFile(null)
          await load()
          if (sessionId && imported) {
            await request('/apply', { method: 'POST', body: JSON.stringify({ sessionId, slug: imported }) })
            await load()
            if (aliveRef.current) setStatusKey('appliedStatus')
          } else if (aliveRef.current) {
            setStatusKey('importedStatus')
          }
          if (aliveRef.current) setTab('installed')
          onApplied?.()
        })
      }

      async function createSoul() {
        if (!requireSession()) return
        await run('create', async () => {
          const payload = await request('/create', { method: 'POST', body: JSON.stringify(form) })
          await load()
          if (payload.soul?.slug) {
            await request('/apply', { method: 'POST', body: JSON.stringify({ sessionId, slug: payload.soul.slug }) })
            await load()
          }
          if (aliveRef.current) {
            setStatusKey('appliedStatus')
            setForm({ name: '', description: '', relationship: '', personality: '', tone: '', boundaries: '', language: form.language })
            setTab('installed')
          }
          onApplied?.()
        })
      }

      function pickImportFile(file) {
        if (!file) return
        if (!/\.zip$/i.test(file.name)) {
          setError(t('err_invalid_zip'))
          return
        }
        if (file.size > MAX_UPLOAD_BYTES) {
          setError(t('fileTooLarge'))
          return
        }
        setImportFile(file)
        setError('')
      }

      function setField(key) {
        return (event) => setForm((current) => ({ ...current, [key]: event.target.value }))
      }

      const tabs = [
        ['installed', t('tabInstalled')],
        ['hub', t('tabHub')],
        ['import', t('tabImport')],
        ['create', t('tabCreate')],
      ]
      const activeTabId = `ai-souls-tab-${tab}`
      const installedHubRefs = new Set(
        souls.filter((soul) => soul.source?.kind === 'hub' && soul.source?.ref).map((soul) => soul.source.ref),
      )
      const hubInstalled = (item) =>
        installedHubRefs.has(item.url) || installedHubRefs.has(`${hubOrigin}/souls/${encodeURIComponent(item.slug)}`)
      const busyText = (key, text) => (busy === key ? text : undefined)

      return h(
        'div',
        { className: 'ds-souls-dock-panel' },
        h('style', { dangerouslySetInnerHTML: { __html: CSS } }),
        h(
          'section',
          {
            id: DIALOG_ID,
            ref: panelRef,
            className: 'ds-souls-panel',
            role: 'region',
            'aria-labelledby': 'ai-souls-title',
            tabIndex: -1,
          },
          h(
            'header',
            { className: 'ds-souls-head' },
            h(Glyph, { active: true }),
            h(
              'div',
              { className: 'ds-souls-head-text' },
              h('h3', { id: 'ai-souls-title', className: 'ds-souls-title' }, t('title')),
              h('div', { className: 'ds-souls-sub' }, t('subtitle')),
            ),
            h('button', { type: 'button', className: 'ds-souls-iconbtn', onClick: onClose, 'aria-label': t('close'), title: t('close') }, '×'),
          ),
          h(
            'nav',
            {
              className: 'ds-souls-tabs',
              role: 'tablist',
              onKeyDown: (event) => {
                if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
                event.preventDefault()
                const index = tabs.findIndex(([id]) => id === tab)
                const next = tabs[(index + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length][0]
                setTab(next)
                requestAnimationFrame(() => document.getElementById(`ai-souls-tab-${next}`)?.focus())
              },
            },
            tabs.map(([id, label]) =>
              h(
                'button',
                {
                  key: id,
                  id: `ai-souls-tab-${id}`,
                  type: 'button',
                  role: 'tab',
                  'aria-selected': tab === id,
                  'aria-controls': 'ai-souls-tabpanel',
                  tabIndex: tab === id ? 0 : -1,
                  'data-active': String(tab === id),
                  className: 'ds-souls-tab',
                  onClick: () => setTab(id),
                },
                label,
              ),
            ),
          ),
          error ? h('div', { className: 'ds-souls-error', role: 'alert', 'aria-live': 'assertive' }, error) : null,
          statusKey ? h('div', { className: 'ds-souls-status', role: 'status', 'aria-live': 'polite' }, t(statusKey)) : null,
          h(
            'div',
            { className: 'ds-souls-body', role: 'tabpanel', id: 'ai-souls-tabpanel', 'aria-labelledby': activeTabId },
            loadError ? h('div', { className: 'ds-souls-error', role: 'alert' }, loadError) : null,
            loadError
              ? h('button', { type: 'button', className: 'ds-souls-btn', onClick: () => void load() }, t('retry'))
              : null,
            !loadError && loading ? h('div', { className: 'ds-souls-muted' }, t('loading')) : null,
            !loadError && !loading && tab === 'installed'
              ? h(
                  React.Fragment,
                  null,
                  active
                    ? h(
                        'div',
                        { className: 'ds-souls-activebar' },
                        h(
                          'span',
                          { className: 'ds-souls-activebar-label' },
                          active.scope === 'global' ? t('globalActive') : t('current'),
                        ),
                        h('span', { className: 'ds-souls-activebar-name', title: active.name }, active.name),
                        active.scope === 'global' ? h(Badge, null, t('globalSoulLabel')) : null,
                        h(
                          'button',
                          { type: 'button', className: 'ds-souls-btn', disabled: busy !== '', onClick: requestClear },
                          busy === 'clear' || busy === 'clear-global'
                            ? t('clearBusy')
                            : t(active.scope === 'global' ? 'clearGlobal' : 'clear'),
                        ),
                      )
                    : presetSoul
                      ? h(
                          'div',
                          { className: 'ds-souls-activebar' },
                          h('span', { className: 'ds-souls-activebar-label' }, t('presetActive')),
                          h('span', { className: 'ds-souls-activebar-name', title: presetSoul.name }, presetSoul.name),
                          h('span', { className: 'ds-souls-activebar-hint' }, t('presetActiveHint')),
                        )
                      : null,
                  globalSoul && active?.scope !== 'global'
                    ? h(
                        'div',
                        { className: 'ds-souls-activebar' },
                        h('span', { className: 'ds-souls-activebar-label' }, t('globalSoulLabel')),
                        h('span', { className: 'ds-souls-activebar-name', title: globalSoul.name }, globalSoul.name),
                        h(
                          'button',
                          {
                            type: 'button',
                            className: 'ds-souls-btn',
                            disabled: busy !== '',
                            onClick: requestClearGlobal,
                          },
                          busy === 'clear-global' ? t('clearBusy') : t('clearGlobal'),
                        ),
                      )
                    : null,
                  pendingGlobal
                    ? h(
                        'div',
                        {
                          className: 'ds-souls-confirm',
                          role: 'alertdialog',
                          'aria-label': t('confirmGlobalTitle'),
                        },
                        h('div', { className: 'ds-souls-confirm-title' }, t('confirmGlobalTitle')),
                        h(
                          'div',
                          { className: 'ds-souls-confirm-text' },
                          pendingGlobal.kind === 'apply'
                            ? t('confirmGlobalApply', { name: pendingGlobal.name })
                            : t('confirmGlobalClear'),
                        ),
                        h(
                          'div',
                          { className: 'ds-souls-confirm-actions' },
                          h(
                            'button',
                            {
                              type: 'button',
                              className: 'ds-souls-btn ds-souls-btn-primary',
                              disabled: busy !== '',
                              onClick: () => void confirmGlobalChange(),
                            },
                            pendingGlobal.kind === 'apply'
                              ? t('confirmGlobalApplyAction')
                              : t('confirmGlobalClearAction'),
                          ),
                          h(
                            'button',
                            {
                              type: 'button',
                              className: 'ds-souls-btn',
                              onClick: () => setPendingGlobal(null),
                            },
                            t('cancel'),
                          ),
                        ),
                      )
                    : null,
                  h(
                    'label',
                    { className: 'ds-souls-check' },
                    h('input', {
                      type: 'checkbox',
                      checked: applyAll,
                      onChange: (event) => setApplyAll(event.target.checked),
                    }),
                    h('span', null, t('applyAllLabel')),
                  ),
                  globalSoul && active?.scope === 'global'
                    ? h('div', { className: 'ds-souls-muted' }, t('globalHint'))
                    : null,
                  presetSupported ? h('div', { className: 'ds-souls-muted' }, t('presetNote')) : null,
                  souls.length === 0
                    ? h('div', { className: 'ds-souls-notice' }, t('emptyInstalled'))
                    : h(
                        'div',
                        { className: 'ds-souls-list' },
                        souls.map((soul) =>
                          h(
                            'div',
                            { key: soul.slug, className: 'ds-souls-card' },
                            h(
                              'div',
                              { className: 'ds-souls-card-main' },
                              h(
                                'div',
                                { className: 'ds-souls-card-title' },
                                h('span', { className: 'ds-souls-card-name', title: `${soul.name} (${soul.slug})` }, soul.name),
                                soul.presetBroken
                                  ? h(Badge, { tone: 'warn', title: soul.presetReason }, t('presetBrokenBadge'))
                                  : soul.presetActive
                                    ? h(Badge, null, t('presetBadge'))
                                    : null,
                                h(Badge, null, soul.language === 'en' ? 'EN' : '中文'),
                              ),
                              soul.description ? h('div', { className: 'ds-souls-card-desc' }, soul.description) : null,
                            ),
                            h(
                              'div',
                              { className: 'ds-souls-actions' },
                              active?.slug === soul.slug && active.scope === 'global'
                                ? h(Badge, null, t('globalBadge'))
                                : active?.slug === soul.slug && !applyAll
                                  ? h(Badge, null, t('applied'))
                                  : h(
                                      'button',
                                      {
                                        type: 'button',
                                        className: 'ds-souls-btn ds-souls-btn-primary',
                                        disabled: busy !== '',
                                        onClick: () => requestApply(soul),
                                      },
                                      busy === `apply:${soul.slug}`
                                        ? t('applyBusy')
                                        : applyAll
                                          ? t('applyAll')
                                          : t('apply'),
                                    ),
                              presetSupported
                                ? h(
                                    'button',
                                    {
                                      type: 'button',
                                      className: 'ds-souls-btn',
                                      disabled: busy !== '',
                                      onClick: () => void togglePreset(soul),
                                    },
                                    busy === `preset:${soul.slug}` ? t('presetBusy') : soul.preset ? t('presetOff') : t('presetOn'),
                                  )
                                : null,
                              confirmSlug === soul.slug
                                ? h(
                                    React.Fragment,
                                    null,
                                    h(
                                      'button',
                                      { type: 'button', className: 'ds-souls-btn ds-souls-btn-danger', disabled: busy !== '', onClick: () => void removeSoul(soul) },
                                      busy === `remove:${soul.slug}` ? t('removeBusy') : t('confirmRemove'),
                                    ),
                                    h('button', { type: 'button', className: 'ds-souls-btn', onClick: () => setConfirmSlug('') }, t('cancel')),
                                  )
                                : h(
                                    'button',
                                    {
                                      type: 'button',
                                      className: 'ds-souls-btn ds-souls-btn-danger',
                                      disabled: busy !== '',
                                      onClick: () => setConfirmSlug(soul.slug),
                                    },
                                    t('remove'),
                                  ),
                            ),
                          ),
                        ),
                      ),
                )
              : null,
            !loadError && !loading && tab === 'hub'
              ? h(
                  React.Fragment,
                  null,
                  h(
                    'form',
                    { className: 'ds-souls-search', onSubmit: searchHub },
                    h('input', {
                      className: 'ds-souls-input',
                      value: hubQuery,
                      placeholder: t('searchPlaceholder'),
                      onChange: (event) => setHubQuery(event.target.value),
                      'aria-label': t('search'),
                    }),
                    h('button', { type: 'submit', className: 'ds-souls-btn', disabled: hubBusy }, hubBusy ? t('searching') : t('search')),
                  ),
                  h('div', { className: 'ds-souls-muted' }, t('hubNote')),
                  hubItems === null
                    ? h('div', { className: 'ds-souls-muted' }, hubBusy ? t('searching') : t('hubEmptyQuery'))
                    : hubItems.length === 0
                      ? h('div', { className: 'ds-souls-notice' }, t('emptyHub'))
                      : h(
                          'div',
                          { className: 'ds-souls-list' },
                          hubItems.map((item) =>
                            h(
                              'div',
                              { key: item.slug, className: 'ds-souls-card' },
                              h(
                                'div',
                                { className: 'ds-souls-card-main' },
                                h(
                                  'div',
                                  { className: 'ds-souls-card-title' },
                                  h('span', { className: 'ds-souls-card-name', title: item.name }, item.name),
                                  item.author ? h(Badge, null, item.author) : null,
                                  item.tags?.[0] ? h(Badge, null, item.tags[0]) : null,
                                ),
                                item.summary ? h('div', { className: 'ds-souls-card-desc' }, item.summary) : null,
                              ),
                              h(
                                'div',
                                { className: 'ds-souls-actions' },
                                h(
                                  'a',
                                  {
                                    className: 'ds-souls-btn',
                                    href: item.url,
                                    target: '_blank',
                                    rel: 'noreferrer',
                                    style: { lineHeight: '26px', textDecoration: 'none', display: 'inline-block' },
                                  },
                                  'AISoulHub',
                                ),
                                h(
                                  'button',
                                  {
                                    type: 'button',
                                    className: 'ds-souls-btn ds-souls-btn-primary',
                                    disabled: busy !== '' || hubInstalled(item),
                                    onClick: () => void installHub(item),
                                  },
                                  hubInstalled(item)
                                    ? t('installed')
                                    : busy === `install:${item.slug}`
                                      ? t('installBusy')
                                      : t('install'),
                                ),
                              ),
                            ),
                          ),
                        ),
                )
              : null,
            !loadError && !loading && tab === 'import'
              ? h(
                  React.Fragment,
                  null,
                  h(
                    'div',
                    {
                      className: 'ds-souls-drop',
                      'data-busy': String(busy === 'import'),
                      'data-over': String(dragging),
                      role: 'button',
                      tabIndex: 0,
                      onClick: () => {
                        if (busy !== 'import') fileInputRef.current?.click()
                      },
                      onKeyDown: (event) => {
                        if (event.key === 'Enter' || event.key === ' ') fileInputRef.current?.click()
                      },
                      onDragOver: (event) => {
                        event.preventDefault()
                        setDragging(true)
                      },
                      onDragLeave: () => setDragging(false),
                      onDrop: (event) => {
                        event.preventDefault()
                        setDragging(false)
                        if (busy === 'import') return
                        pickImportFile(event.dataTransfer?.files?.[0])
                      },
                    },
                    h('strong', null, importFile ? importFile.name : t('chooseFile')),
                    importFile ? `${String(Math.max(1, Math.round(importFile.size / 1024)))} KB` : `${t('dropHint')} · ${t('importHint')}`,
                  ),
                  h('input', {
                    ref: fileInputRef,
                    type: 'file',
                    accept: '.zip,application/zip,application/x-zip-compressed',
                    style: { display: 'none' },
                    onChange: (event) => {
                      const file = event.target.files?.[0]
                      event.target.value = ''
                      pickImportFile(file)
                    },
                  }),
                  h('div', { className: 'ds-souls-muted' }, t('importNote')),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'ds-souls-btn ds-souls-btn-primary',
                      disabled: !importFile || busy !== '',
                      onClick: () => void importZip(),
                    },
                    busyText('import', t('importBusy')) ?? t('import'),
                  ),
                )
              : null,
            !loadError && !loading && tab === 'create'
              ? h(
                  React.Fragment,
                  null,
                  h('div', { className: 'ds-souls-muted' }, t('createHint')),
                  h(
                    'div',
                    { className: 'ds-souls-grid' },
                    h(
                      'label',
                      { className: 'ds-souls-field' },
                      h('span', { className: 'ds-souls-label' }, t('formName')),
                      h('input', {
                        className: 'ds-souls-input',
                        value: form.name,
                        placeholder: t('formNamePlaceholder'),
                        onChange: setField('name'),
                      }),
                    ),
                    h(
                      'label',
                      { className: 'ds-souls-field' },
                      h('span', { className: 'ds-souls-label' }, t('formLanguage')),
                      h(
                        'select',
                        { className: 'ds-souls-select', value: form.language, onChange: setField('language') },
                        h('option', { value: 'zh-CN' }, '中文'),
                        h('option', { value: 'en' }, 'English'),
                      ),
                    ),
                  ),
                  h(
                    'label',
                    { className: 'ds-souls-field' },
                    h('span', { className: 'ds-souls-label' }, t('formDescription')),
                    h('input', { className: 'ds-souls-input', value: form.description, onChange: setField('description') }),
                  ),
                  h(
                    'label',
                    { className: 'ds-souls-field' },
                    h('span', { className: 'ds-souls-label' }, t('formRelationship')),
                    h('input', { className: 'ds-souls-input', value: form.relationship, onChange: setField('relationship') }),
                  ),
                  h(
                    'label',
                    { className: 'ds-souls-field' },
                    h('span', { className: 'ds-souls-label' }, t('formPersonality')),
                    h('textarea', { className: 'ds-souls-textarea', value: form.personality, onChange: setField('personality') }),
                  ),
                  h(
                    'label',
                    { className: 'ds-souls-field' },
                    h('span', { className: 'ds-souls-label' }, t('formTone')),
                    h('input', { className: 'ds-souls-input', value: form.tone, onChange: setField('tone') }),
                  ),
                  h(
                    'label',
                    { className: 'ds-souls-field' },
                    h('span', { className: 'ds-souls-label' }, t('formBoundaries')),
                    h('textarea', { className: 'ds-souls-textarea', value: form.boundaries, onChange: setField('boundaries') }),
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'ds-souls-btn ds-souls-btn-primary',
                      disabled: busy !== '' || form.name.trim().length < 2,
                      onClick: () => void createSoul(),
                    },
                    busyText('create', t('createBusy')) ?? t('create'),
                  ),
                )
              : null,
          ),
          dataDir
            ? h(
                'footer',
                { className: 'ds-souls-foot', title: dataDir },
                `${t('footer')} `,
                h('code', null, dataDir),
              )
            : null,
        ),
      )
    }

    function SoulDock(props) {
      const { sessionId, t } = props
      const [open, setOpen] = useState(soulUi.open)
      const [summary, setSummary] = useState({ active: null, presetSoul: null })
      const chipRef = useRef(null)
      const wasOpen = useRef(soulUi.open)

      const refresh = useCallback(async () => {
        try {
          const payload = await request(`/library?sessionId=${encodeURIComponent(sessionId ?? '')}`)
          setSummary({ active: payload.active ?? null, presetSoul: payload.presetSoul ?? null })
        } catch {
          // Keep the last known state; the dialog reports load failures.
        }
      }, [sessionId])

      useEffect(() => {
        void refresh()
      }, [refresh])

      useEffect(() => {
        const onFocus = () => void refresh()
        const timer = window.setInterval(onFocus, 15000)
        window.addEventListener('focus', onFocus)
        return () => {
          window.clearInterval(timer)
          window.removeEventListener('focus', onFocus)
        }
      }, [refresh])

      useEffect(() => {
        const unsubscribe = soulUi.subscribe(() => {
          setOpen(soulUi.open)
          if (wasOpen.current && !soulUi.open) {
            void refresh()
            requestAnimationFrame(() => chipRef.current?.focus())
          }
          wasOpen.current = soulUi.open
        })
        return unsubscribe
      }, [refresh])

      // A session switch unmounts this chip; close the dialog it opened.
      useEffect(
        () => () => {
          if (soulUi.open && soulUi.sessionId === sessionId) soulUi.set(false)
        },
        [sessionId],
      )

      const toggle = () => {
        if (soulUi.open) {
          soulUi.set(false)
          return
        }
        soulUi.sessionId = sessionId ?? ''
        soulUi.set(true)
      }

      const label = summary.active
        ? `${t(summary.active.scope === 'global' ? 'dockGlobalPrefix' : 'dockActivePrefix')}${summary.active.name}`
        : summary.presetSoul
          ? `${t('dockPresetPrefix')}${summary.presetSoul.name}`
          : t('dockEmpty')

      return h(
        'div',
        { className: 'ds-souls-row' },
        h('style', { dangerouslySetInnerHTML: { __html: CSS } }),
        h(
          'button',
          {
            ref: chipRef,
            type: 'button',
            className: 'ds-soul-chip',
            'data-active': String(Boolean(summary.active || summary.presetSoul)),
            'aria-expanded': open,
            'aria-controls': DIALOG_ID,
            'aria-label': t('dockTitle'),
            title: t('dockTitle'),
            onClick: toggle,
          },
          h(Glyph, { active: Boolean(summary.active || summary.presetSoul) }),
          h('span', { className: 'ds-soul-chip-name', title: label }, label),
          h(
            'svg',
            { className: 'ds-soul-chevron', viewBox: '0 0 12 12', 'aria-hidden': true },
            h('path', {
              d: open ? 'M2.5 7.5 6 4l3.5 3.5' : 'M2.5 4.5 6 8l3.5-3.5',
              fill: 'none',
              stroke: 'currentColor',
              strokeWidth: '1.4',
              strokeLinecap: 'round',
              strokeLinejoin: 'round',
            }),
          ),
        ),
      )
    }

    /**
     * The library panel itself, hosted as a full-width entry above the
     * composer (`conversation.input.dock`). It opens upward and keeps the
     * composer's own dock row untouched.
     */
    function SoulDialog({ sessionId, t }) {
      const [open, setOpen] = useState(soulUi.open)

      useEffect(() => soulUi.subscribe(() => setOpen(soulUi.open)), [])

      // Switching to another session (or to the new-session hero, which has no
      // session id) must close the panel opened for the previous session.
      useEffect(() => {
        if (soulUi.open && soulUi.sessionId !== (sessionId ?? '')) soulUi.set(false)
      }, [sessionId])

      if (!open || !sessionId || soulUi.sessionId !== sessionId) return null
      return h(SoulPanel, {
        sessionId,
        t,
        onApplied: () => {},
        onClose: () => soulUi.set(false),
      })
    }

    function apply(ctx) {
      ctx.effect(() => {
        try {
          return ctx.locale.register(NS, { zh: ZH, en: EN })
        } catch (error) {
          // A reloaded module can find its namespace already registered; that
          // must not deactivate the whole plugin (the bind below still works).
          console.warn('[ai-souls] locale registration skipped:', error?.message ?? error)
          return undefined
        }
      }, 'ai-souls: dictionaries')
      const t = ctx.locale.bind(NS)
      ctx.slots.inject('conversation.composer.dock', () =>
        ctx.slots.register(
          { name: 'conversation.composer.dock', id: 'ai-souls', order: 2 },
          (props) => h(SoulDock, { ...props, t }),
        ),
      )
      ctx.slots.inject('conversation.input.dock', () =>
        ctx.slots.register(
          { name: 'conversation.input.dock', id: 'ai-souls-panel', order: 30 },
          (props) => h(SoulDialog, { ...props, t }),
        ),
      )
    }

    return { inject: ['slots', 'locale'], apply, name: 'ai-souls' }
  },
})
