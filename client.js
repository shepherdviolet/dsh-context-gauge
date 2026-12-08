// dsh-context-gauge — client module.
//
// A slim, session-scoped context warning above the DSH composer. It reads the
// public `contextPressure` projection and appears only at the configured
// thresholds. The compact button calls the public `/compact` command through
// the session command face; it does not simulate typing or touch the composer.
//
// It also raises one quiet notice when an older session is opened with a high
// context reading. There is no public toast service in the current DSH client,
// so the notice is a small portal-owned card rendered by this plugin.
//
// No runtime imports beyond React and React DOM from the browser module table.
// Everything optional is feature-detected so an older or newer DSH degrades to
// a passive bar instead of failing to load.

window.__ModuleLoader__.load({
  id: 'dsh-context-gauge',
  factory(require) {
    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement
    const { Fragment, useEffect, useRef, useState, useSyncExternalStore } = React
    const createPortal = ReactDOM?.createPortal

    const NS = 'dshContextGauge'
    const SETTINGS_KEY = 'dsh-context-gauge.settings.v1'
    const NOTICE_KEY_PREFIX = 'dsh-context-gauge.notice.v1:'
    const DEFAULT_SETTINGS = Object.freeze({ warnPercent: 30, dangerPercent: 50, noticeEnabled: true })
    const ROW_KEY = 'dsh-context-gauge#dsh-context-gauge'
    const SLOT_ID = 'dsh-context-gauge-warning'
    const PAGE_OPENED_AT = Date.now()
    const NOTICE_WINDOW_MS = 60_000

    const messages = {
      en: {
        contextLabel: 'Context',
        contextUsage: 'Context usage',
        compact: 'Compact',
        compactTitle: 'Compact context now',
        compactBusy: 'Compacting',
        compactWait: 'This turn is still running. Compact after it finishes.',
        compactMissing: 'The /compact command is not available.',
        compactError: 'Compaction is unavailable right now.',
        noticeTitle: 'This session has a lot of context',
        noticeBody: 'At {percent}%, compact before continuing.',
        noticeClose: 'Dismiss context reminder',
        noticeSettingLabel: 'Reopen reminder',
        noticeSettingHint: 'Show a centered reminder once when an older session with high context is opened.',
        noticeOn: 'On',
        noticeOff: 'Off',
        noticeSummary: 'Reopen reminder {state}',
        settingsTitle: 'Context reminder',
        settingsIntro: 'The bar stays hidden below the warning threshold. Red adds a breathing outline.',
        warnLabel: 'Warning threshold',
        dangerLabel: 'Danger threshold',
        percentSuffix: '%',
        save: 'Save',
        reset: 'Reset',
        saved: 'Saved',
        invalid: 'Warning must be lower than danger.',
        localOnly: 'Stored in this browser profile.',
        settingsSummary: 'Warn {warn}% · danger {danger}%',
      },
      zh: {
        contextLabel: '上下文',
        contextUsage: '上下文使用率',
        compact: '压缩',
        compactTitle: '立即压缩上下文',
        compactBusy: '压缩中',
        compactWait: '本轮还在执行，结束后再压缩。',
        compactMissing: '未找到 /compact 命令。',
        compactError: '当前无法压缩。',
        noticeTitle: '本会话上下文占比较高',
        noticeBody: '当前 {percent}%，建议压缩后再继续。',
        noticeClose: '关闭上下文提醒',
        noticeSettingLabel: '重新打开旧会话时提醒',
        noticeSettingHint: '旧会话打开且上下文较高时，在窗口中央弹一次提醒。',
        noticeOn: '开',
        noticeOff: '关',
        noticeSummary: '重开提醒 {state}',
        settingsTitle: '上下文提醒',
        settingsIntro: '低于黄色阈值时保持隐藏。红色状态带呼吸描边。',
        warnLabel: '黄色阈值',
        dangerLabel: '红色阈值',
        percentSuffix: '%',
        save: '保存',
        reset: '恢复默认',
        saved: '已保存',
        invalid: '黄色阈值必须小于红色阈值。',
        localOnly: '仅保存在当前浏览器。',
        settingsSummary: '黄 {warn}% · 红 {danger}%',
      },
    }

    // ---------------------------------------------------------------------
    // Settings: a tiny observable backed by localStorage. Shared by the bar
    // and the plugin-page form, so a save takes effect without a reload.

    function clampInteger(value, min, max, fallback) {
      const number = Number(value)
      if (!Number.isFinite(number)) return fallback
      return Math.min(max, Math.max(min, Math.round(number)))
    }

    function normalizeSettings(raw) {
      const warnPercent = clampInteger(raw?.warnPercent, 1, 98, DEFAULT_SETTINGS.warnPercent)
      const dangerPercent = clampInteger(
        raw?.dangerPercent,
        warnPercent + 1,
        100,
        Math.max(DEFAULT_SETTINGS.dangerPercent, warnPercent + 1),
      )
      const noticeEnabled = raw?.noticeEnabled !== false
      return { warnPercent, dangerPercent, noticeEnabled }
    }

    function readSettings() {
      try {
        const raw = globalThis.localStorage?.getItem(SETTINGS_KEY)
        return normalizeSettings(raw === null || raw === undefined ? undefined : JSON.parse(raw))
      } catch {
        return { ...DEFAULT_SETTINGS }
      }
    }

    let settings = readSettings()
    const settingsListeners = new Set()

    function getSettingsSnapshot() {
      return settings
    }

    function subscribeSettings(listener) {
      settingsListeners.add(listener)
      return () => { settingsListeners.delete(listener) }
    }

    function emitSettings() {
      for (const listener of [...settingsListeners]) listener()
    }

    function publishSettings(next) {
      const normalized = normalizeSettings(next)
      const changed = normalized.warnPercent !== settings.warnPercent
        || normalized.dangerPercent !== settings.dangerPercent
        || normalized.noticeEnabled !== settings.noticeEnabled
      settings = normalized
      try {
        globalThis.localStorage?.setItem(SETTINGS_KEY, JSON.stringify(settings))
      } catch {
        // Storage can be unavailable in private or restricted contexts.
      }
      if (changed) emitSettings()
      return settings
    }

    function reloadSettings() {
      const next = readSettings()
      if (next.warnPercent === settings.warnPercent
        && next.dangerPercent === settings.dangerPercent
        && next.noticeEnabled === settings.noticeEnabled) return
      settings = next
      emitSettings()
    }

    // ---------------------------------------------------------------------
    // Context occupancy. The projection is the same one the built-in context
    // ring reads, so both readings agree.

    function contextPercent(pressure) {
      const used = pressure?.projectedTokens ?? pressure?.pressureTokens
      const window = pressure?.contextWindow
      if (!Number.isFinite(used) || !Number.isFinite(window) || window <= 0) return null
      return Math.min(100, Math.round((used / window) * 100))
    }

    // ---------------------------------------------------------------------
    // Reopen notice. It is intentionally one-shot for a session in this browser
    // session: a page refresh must not repeat it, while a fresh DSH window may
    // raise it again. Only a session with activity before this page opened is
    // eligible, so a newly created session never triggers it.

    function noticeWasShown(sessionId) {
      try {
        return globalThis.sessionStorage?.getItem(NOTICE_KEY_PREFIX + sessionId) === '1'
      } catch {
        return false
      }
    }

    function markNoticeShown(sessionId) {
      try {
        globalThis.sessionStorage?.setItem(NOTICE_KEY_PREFIX + sessionId, '1')
      } catch {
        // A blocked session store only costs the de-duplication, not the notice.
      }
    }

    function noticeEligible(noticeEnabled, sessionId, percent, warnPercent, running, updatedAt, openedAt) {
      if (noticeEnabled === false) return false
      if (typeof sessionId !== 'string' || percent === null) return false
      if (running !== false) return false
      if (!Number.isFinite(updatedAt) || updatedAt <= 0 || updatedAt >= PAGE_OPENED_AT) return false
      if (percent < warnPercent) return false
      if (Date.now() - openedAt > NOTICE_WINDOW_MS) return false
      if (noticeWasShown(sessionId)) return false
      return true
    }

    // ---------------------------------------------------------------------
    // Styles. Rendered as component-local <style> elements so unmounting the
    // bar or the settings page removes them; no global stylesheet is left.

    const BAR_CSS = `
.cg-frame {
  box-sizing: border-box;
  width: 100%;
  padding-inline: var(--dsh-composer-side-clearance, 16px);
}
.cg-bar {
  --cg-state: var(--dsw-alias-state-warn-primary, #b7791f);
  box-sizing: border-box;
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  max-width: var(--dsh-composer-card-max-width, 920px);
  min-height: calc(38px + var(--dsh-content-font-delta-secondary, 0px));
  margin-inline: auto;
  padding: 6px 10px 8px 14px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, .12));
  border: 1px solid color-mix(in srgb, var(--cg-state) 30%, transparent);
  border-radius: 13px;
  background: var(--dsw-alias-bg-base, #fff);
  background: color-mix(in srgb, var(--cg-state) 7%, var(--dsw-alias-bg-base, #fff));
  color: var(--dsw-alias-label-primary, #1f2430);
  font-size: calc(12px + var(--dsh-content-font-delta-secondary, 0px));
  line-height: 18px;
  animation: cg-in 160ms ease-out;
}
.cg-danger {
  --cg-state: var(--dsw-alias-state-error-primary, #d92d20);
  animation: cg-in 160ms ease-out, cg-breathe 2.8s ease-in-out 180ms infinite;
}
.cg-main {
  flex: 1 1 auto;
  min-width: 0;
  display: grid;
  gap: 5px;
}
.cg-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.cg-dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--cg-state);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--cg-state) 14%, transparent);
}
.cg-label {
  color: var(--dsw-alias-label-secondary, #6b7280);
  font-weight: 500;
  white-space: nowrap;
}
.cg-percent {
  color: var(--cg-state);
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.cg-spacer {
  flex: 1 1 auto;
  min-width: 8px;
}
.cg-error {
  flex: 0 1 auto;
  max-width: 190px;
  overflow: hidden;
  color: var(--dsw-alias-state-error-primary, #d92d20);
  font-size: calc(11px + var(--dsh-content-font-delta-secondary, 0px));
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cg-compact {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 26px;
  padding: 0 10px;
  border: 1px solid color-mix(in srgb, var(--cg-state) 34%, transparent);
  border-radius: 8px;
  background: transparent;
  color: var(--cg-state);
  font: inherit;
  font-size: calc(11px + var(--dsh-content-font-delta-secondary, 0px));
  font-weight: 550;
  line-height: 1;
  cursor: pointer;
}
.cg-compact:hover {
  background: color-mix(in srgb, var(--cg-state) 10%, transparent);
}
.cg-compact:focus-visible {
  outline: 2px solid var(--cg-state);
  outline-offset: 2px;
}
.cg-compact:disabled {
  cursor: default;
  opacity: .55;
}
.cg-compact[data-waiting] {
  cursor: not-allowed;
  opacity: .55;
}
.cg-progress {
  height: 2px;
  overflow: hidden;
  border-radius: 999px;
  background: color-mix(in srgb, var(--cg-state) 16%, transparent);
}
.cg-progress-fill {
  height: 100%;
  border-radius: inherit;
  background: var(--cg-state);
  transition: width 240ms ease;
}
.cg-notice {
  --cg-state: var(--dsw-alias-state-warn-primary, #b7791f);
  position: fixed;
  top: 50%;
  left: 50%;
  z-index: 80;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 10px;
  width: min(440px, calc(100vw - 32px));
  max-height: calc(100vh - 32px);
  overflow: auto;
  padding: 10px 10px 10px 14px;
  transform: translate(-50%, -50%);
  border: 1px solid color-mix(in srgb, var(--cg-state) 34%, transparent);
  border-radius: 14px;
  background: color-mix(in srgb, var(--cg-state) 7%, var(--dsw-alias-bg-base, #fff));
  box-shadow: 0 18px 48px color-mix(in srgb, var(--cg-state) 18%, transparent);
  color: var(--dsw-alias-label-primary, #1f2430);
  font-size: calc(12px + var(--dsh-content-font-delta-secondary, 0px));
  line-height: 1.45;
  animation: cg-notice-in 180ms ease-out;
}
.cg-notice-danger {
  --cg-state: var(--dsw-alias-state-error-primary, #d92d20);
}
.cg-notice-dot {
  flex: none;
  width: 6px;
  height: 6px;
  margin-top: 6px;
  border-radius: 50%;
  background: var(--cg-state);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--cg-state) 14%, transparent);
}
.cg-notice-main {
  flex: 1 1 auto;
  min-width: 0;
  display: grid;
  gap: 2px;
}
.cg-notice-title {
  font-weight: 600;
}
.cg-notice-body {
  color: var(--dsw-alias-label-secondary, #6b7280);
  font-size: calc(11px + var(--dsh-content-font-delta-secondary, 0px));
}
.cg-notice-error {
  color: var(--dsw-alias-state-error-primary, #d92d20);
  font-size: calc(11px + var(--dsh-content-font-delta-secondary, 0px));
}
.cg-notice-compact {
  flex: none;
  height: 26px;
  padding: 0 10px;
  border: 1px solid color-mix(in srgb, var(--cg-state) 34%, transparent);
  border-radius: 8px;
  background: transparent;
  color: var(--cg-state);
  font: inherit;
  font-size: calc(11px + var(--dsh-content-font-delta-secondary, 0px));
  font-weight: 550;
  cursor: pointer;
}
.cg-notice-compact:hover {
  background: color-mix(in srgb, var(--cg-state) 10%, transparent);
}
.cg-notice-compact:focus-visible {
  outline: 2px solid var(--cg-state);
  outline-offset: 2px;
}
.cg-notice-compact:disabled {
  cursor: default;
  opacity: .55;
}
.cg-notice-compact[data-waiting] {
  cursor: not-allowed;
  opacity: .55;
}
.cg-notice-close {
  flex: none;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #6b7280);
  font: inherit;
  font-size: 17px;
  line-height: 1;
  cursor: pointer;
}
.cg-notice-close:hover {
  background: color-mix(in srgb, var(--cg-state) 10%, transparent);
  color: var(--cg-state);
}
.cg-notice-close:focus-visible {
  outline: 2px solid var(--cg-state);
  outline-offset: 1px;
}
@keyframes cg-in {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: none; }
}
@keyframes cg-breathe {
  0%, 100% {
    border-color: color-mix(in srgb, var(--cg-state) 35%, transparent);
    box-shadow: 0 0 0 0 transparent;
  }
  50% {
    border-color: color-mix(in srgb, var(--cg-state) 82%, transparent);
    box-shadow:
      0 0 0 2px color-mix(in srgb, var(--cg-state) 20%, transparent),
      0 0 14px 1px color-mix(in srgb, var(--cg-state) 14%, transparent);
  }
}
@keyframes cg-notice-in {
  from { opacity: 0; transform: translate(-50%, calc(-50% + 8px)) scale(.985); }
  to { opacity: 1; transform: translate(-50%, -50%) scale(1); }
}
@media (max-width: 560px) {
  .cg-frame { padding-inline: 10px; }
  .cg-bar { gap: 8px; padding-inline: 10px 8px 8px 10px; }
}
@media (max-width: 440px) {
  .cg-compact { padding-inline: 8px; }
  .cg-notice { align-items: flex-start; }
  .cg-notice-title { font-size: calc(12px + var(--dsh-content-font-delta-secondary, 0px)); }
}
@media (prefers-reduced-motion: reduce) {
  .cg-bar, .cg-danger, .cg-notice { animation: none; }
  .cg-progress-fill { transition: none; }
  .cg-danger {
    border-color: color-mix(in srgb, var(--cg-state) 55%, transparent);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--cg-state) 18%, transparent);
  }
}
`

    const FORM_CSS = `
.cg-form {
  display: grid;
  gap: 14px;
  max-width: 560px;
  color: var(--dsw-alias-label-primary, #1f2430);
  font-size: 13px;
  line-height: 1.55;
}
.cg-form-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}
.cg-form-intro,
.cg-form-note {
  margin: 0;
  color: var(--dsw-alias-label-secondary, #6b7280);
  font-size: 12px;
}
.cg-form-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
.cg-form-row label {
  flex: 1;
}
.cg-form-input {
  box-sizing: border-box;
  width: 72px;
  height: 30px;
  padding: 0 8px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, .12));
  border-radius: 7px;
  background: var(--dsw-alias-bg-base, #fff);
  color: inherit;
  font: inherit;
  font-variant-numeric: tabular-nums;
}
.cg-form-input:focus-visible {
  outline: 2px solid var(--dsw-alias-state-warn-primary, #b7791f);
  outline-offset: 1px;
}
.cg-form-suffix {
  color: var(--dsw-alias-label-secondary, #6b7280);
}
.cg-form-toggle {
  position: relative;
  display: flex;
  align-items: center;
  gap: 14px;
  cursor: pointer;
}
.cg-form-toggle-copy {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: 2px;
}
.cg-form-toggle-title {
  font-weight: 500;
}
.cg-form-toggle-hint {
  color: var(--dsw-alias-label-secondary, #6b7280);
  font-size: 11px;
  line-height: 1.4;
}
.cg-form-toggle-input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
}
.cg-form-toggle-track {
  flex: none;
  position: relative;
  width: 34px;
  height: 20px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-label-secondary, #6b7280) 26%, transparent);
  transition: background 160ms ease;
}
.cg-form-toggle-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--dsw-alias-bg-base, #fff);
  box-shadow: 0 1px 3px color-mix(in srgb, var(--dsw-alias-label-primary, #1f2430) 18%, transparent);
  transition: transform 160ms ease;
}
.cg-form-toggle-input:checked + .cg-form-toggle-track {
  background: var(--dsw-alias-state-warn-primary, #b7791f);
}
.cg-form-toggle-input:checked + .cg-form-toggle-track .cg-form-toggle-thumb {
  transform: translateX(14px);
}
.cg-form-toggle-input:focus-visible + .cg-form-toggle-track {
  outline: 2px solid var(--dsw-alias-state-warn-primary, #b7791f);
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .cg-form-toggle-track,
  .cg-form-toggle-thumb {
    transition: none;
  }
}
.cg-form-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.cg-form-button {
  height: 28px;
  padding: 0 11px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, .12));
  border-radius: 7px;
  background: transparent;
  color: var(--dsw-alias-label-primary, #1f2430);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.cg-form-button:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, .05));
}
.cg-form-button:focus-visible {
  outline: 2px solid var(--dsw-alias-state-warn-primary, #b7791f);
  outline-offset: 2px;
}
.cg-form-button:disabled {
  cursor: default;
  opacity: .5;
}
.cg-form-button-primary {
  border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #b7791f) 36%, transparent);
  color: var(--dsw-alias-state-warn-primary, #b7791f);
}
.cg-form-button-primary:hover {
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #b7791f) 10%, transparent);
}
.cg-form-status {
  color: var(--dsw-alias-state-success-primary, #15803d);
  font-size: 12px;
}
.cg-form-invalid {
  color: var(--dsw-alias-state-error-primary, #d92d20);
  font-size: 12px;
}
`

    // ---------------------------------------------------------------------
    // Warning bar and reopen notice.

    function WarningNotice({ t, percent, level, busy, error, running, onCompact, onDismiss }) {
      const card = h('div', {
        className: `cg-notice cg-notice-${level}`,
        role: 'status',
        'aria-live': 'polite',
        'data-context-gauge-notice': level,
      },
      h('span', { className: 'cg-notice-dot', 'aria-hidden': true }),
      h('div', { className: 'cg-notice-main' },
        h('span', { className: 'cg-notice-title' }, t('noticeTitle')),
        h('span', { className: 'cg-notice-body' }, t('noticeBody', { percent })),
        error === null ? null : h('span', { className: 'cg-notice-error', role: 'alert' }, error)),
      h('button', {
        type: 'button',
        className: 'cg-notice-compact',
        onClick: onCompact,
        disabled: busy,
        'data-waiting': running === true ? '' : undefined,
        'aria-busy': busy ? 'true' : undefined,
        title: busy ? t('compactBusy') : running === true ? t('compactWait') : t('compactTitle'),
        'aria-label': busy ? t('compactBusy') : running === true ? t('compactWait') : t('compactTitle'),
      }, t('compact')),
      h('button', {
        type: 'button',
        className: 'cg-notice-close',
        onClick: onDismiss,
        title: t('noticeClose'),
        'aria-label': t('noticeClose'),
      }, '×'))

      if (typeof createPortal === 'function' && typeof document !== 'undefined' && document.body) {
        return createPortal(card, document.body)
      }
      return card
    }

    function WarningBar({
      t,
      useProjection,
      useSession,
      sessionId,
      compact,
      sessionUpdatedAt,
      subscribeSessionList,
    }) {
      const current = useSyncExternalStore(subscribeSettings, getSettingsSnapshot, getSettingsSnapshot)
      const pressure = useProjection('contextPressure')
      const percent = contextPercent(pressure)
      const running = typeof useSession === 'function' ? useSession(s => s.running) : undefined
      const updatedAt = useSyncExternalStore(
        typeof subscribeSessionList === 'function' ? subscribeSessionList : () => () => {},
        typeof sessionUpdatedAt === 'function' ? sessionUpdatedAt : () => 0,
        () => 0,
      )
      const openedAt = useRef(Date.now())
      const previousSession = useRef(sessionId)
      const [busy, setBusy] = useState(false)
      const [barError, setBarError] = useState(null)
      const [noticeError, setNoticeError] = useState(null)
      const [noticeOpen, setNoticeOpen] = useState(() => noticeEligible(
        current.noticeEnabled,
        sessionId,
        percent,
        current.warnPercent,
        running,
        updatedAt,
        openedAt.current,
      ))
      const [noticeDismissed, setNoticeDismissed] = useState(false)

      useEffect(() => {
        if (previousSession.current === sessionId) return
        previousSession.current = sessionId
        openedAt.current = Date.now()
        setNoticeOpen(false)
        setNoticeDismissed(false)
        setNoticeError(null)
        setBarError(null)
      }, [sessionId])

      useEffect(() => {
        if (noticeOpen || noticeDismissed) return
        if (!noticeEligible(
          current.noticeEnabled,
          sessionId,
          percent,
          current.warnPercent,
          running,
          updatedAt,
          openedAt.current,
        )) return
        setNoticeOpen(true)
      }, [noticeOpen, noticeDismissed, sessionId, percent, current.warnPercent, current.noticeEnabled, running, updatedAt])

      useEffect(() => {
        if (noticeOpen && typeof sessionId === 'string') markNoticeShown(sessionId)
      }, [noticeOpen, sessionId])

      useEffect(() => {
        if (!noticeOpen) return
        if (percent !== null && percent < current.warnPercent) setNoticeOpen(false)
      }, [noticeOpen, percent, current.warnPercent])

      useEffect(() => {
        if (current.noticeEnabled) return
        setNoticeOpen(false)
      }, [current.noticeEnabled])

      const level = percent === null
        ? null
        : percent >= current.dangerPercent ? 'danger' : percent >= current.warnPercent ? 'warn' : null
      const noticeLevel = percent !== null && percent >= current.dangerPercent ? 'danger' : 'warn'
      const noticeVisible = current.noticeEnabled && noticeOpen && percent !== null && level !== null

      const runCompact = async (report) => {
        if (busy) return
        if (running === true) {
          setBarError(null)
          setNoticeError(null)
          report(t('compactWait'))
          return
        }
        if (typeof compact !== 'function' || sessionId === undefined) {
          setBarError(null)
          setNoticeError(null)
          report(t('compactMissing'))
          return
        }
        setBusy(true)
        setBarError(null)
        setNoticeError(null)
        try {
          const outcome = await compact(sessionId)
          if (outcome === 'missing') report(t('compactMissing'))
          else if (outcome === 'error') report(t('compactError'))
          else {
            setNoticeDismissed(true)
            setNoticeOpen(false)
          }
        } catch {
          report(t('compactError'))
        } finally {
          setBusy(false)
        }
      }

      const noticeNode = noticeVisible
        ? h(WarningNotice, {
          t,
          percent,
          level: noticeLevel,
          busy,
          error: noticeError,
          running,
          onCompact: () => { void runCompact(setNoticeError) },
          onDismiss: () => {
            setNoticeDismissed(true)
            setNoticeOpen(false)
          },
        })
        : null

      if (level === null) {
        return noticeNode === null
          ? null
          : h(Fragment, null, h('style', { key: 'bar-style' }, BAR_CSS), noticeNode)
      }

      const barErrorNode = barError === null
        ? null
        : h('span', { className: 'cg-error', role: 'alert' }, barError)

      const frame = h('div', {
        key: 'bar',
        className: 'cg-frame',
        'data-context-gauge-frame': '',
      },
      h('div', {
        className: `cg-bar cg-${level}`,
        'data-context-gauge': level,
        role: 'group',
        'aria-label': `${t('contextLabel')} ${percent}%`,
      },
      h('div', { className: 'cg-main' },
        h('div', { className: 'cg-row' },
          h('span', { className: 'cg-dot', 'aria-hidden': true }),
          h('span', { className: 'cg-label' }, t('contextLabel')),
          h('span', { className: 'cg-percent' }, `${percent}%`),
          h('span', { className: 'cg-spacer' })),
        h('div', {
          className: 'cg-progress',
          role: 'progressbar',
          'aria-label': t('contextUsage'),
          'aria-valuemin': 0,
          'aria-valuemax': 100,
          'aria-valuenow': percent,
          'aria-valuetext': `${percent}%`,
        },
        h('div', {
          className: 'cg-progress-fill',
          style: { width: `${percent}%` },
        }))),
      barErrorNode,
      h('button', {
        type: 'button',
        className: 'cg-compact',
        onClick: () => { void runCompact(setBarError) },
        disabled: busy,
        'data-waiting': running === true ? '' : undefined,
        'aria-busy': busy ? 'true' : undefined,
        title: busy ? t('compactBusy') : running === true ? t('compactWait') : t('compactTitle'),
        'aria-label': busy ? t('compactBusy') : running === true ? t('compactWait') : t('compactTitle'),
      }, t('compact'))))

      return h(Fragment, null,
        h('style', { key: 'bar-style' }, BAR_CSS),
        frame,
        noticeNode)
    }

    // ---------------------------------------------------------------------
    // Plugin-page settings.

    function SettingsSummary({ t }) {
      const current = useSyncExternalStore(subscribeSettings, getSettingsSnapshot, getSettingsSnapshot)
      const thresholds = t('settingsSummary', {
        warn: current.warnPercent,
        danger: current.dangerPercent,
      })
      const notice = t('noticeSummary', {
        state: current.noticeEnabled ? t('noticeOn') : t('noticeOff'),
      })
      return `${thresholds} · ${notice}`
    }

    function SettingsForm({ t }) {
      const current = useSyncExternalStore(subscribeSettings, getSettingsSnapshot, getSettingsSnapshot)
      const [warn, setWarn] = useState(String(current.warnPercent))
      const [danger, setDanger] = useState(String(current.dangerPercent))
      const [noticeEnabled, setNoticeEnabled] = useState(current.noticeEnabled)
      const [saved, setSaved] = useState(false)

      useEffect(() => {
        setWarn(String(current.warnPercent))
        setDanger(String(current.dangerPercent))
        setNoticeEnabled(current.noticeEnabled)
      }, [current.warnPercent, current.dangerPercent, current.noticeEnabled])

      useEffect(() => {
        if (!saved) return
        const timer = setTimeout(() => { setSaved(false) }, 1800)
        return () => { clearTimeout(timer) }
      }, [saved])

      const warnNumber = Number(warn)
      const dangerNumber = Number(danger)
      const valid = Number.isInteger(warnNumber) && Number.isInteger(dangerNumber)
        && warnNumber >= 1 && warnNumber <= 98
        && dangerNumber >= 2 && dangerNumber <= 100
        && warnNumber < dangerNumber

      const save = () => {
        if (!valid) return
        publishSettings({ warnPercent: warnNumber, dangerPercent: dangerNumber, noticeEnabled })
        setSaved(true)
      }

      const reset = () => {
        setWarn(String(DEFAULT_SETTINGS.warnPercent))
        setDanger(String(DEFAULT_SETTINGS.dangerPercent))
        setNoticeEnabled(DEFAULT_SETTINGS.noticeEnabled)
        publishSettings(DEFAULT_SETTINGS)
        setSaved(true)
      }

      const warningRow = h('div', { className: 'cg-form-row' },
        h('label', { htmlFor: 'cg-warn' }, t('warnLabel')),
        h('input', {
          id: 'cg-warn',
          className: 'cg-form-input',
          type: 'number',
          inputMode: 'numeric',
          min: 1,
          max: 98,
          step: 1,
          value: warn,
          onChange: event => { setWarn(event.target.value); setSaved(false) },
          'aria-invalid': valid ? undefined : 'true',
        }),
        h('span', { className: 'cg-form-suffix' }, t('percentSuffix')))

      const dangerRow = h('div', { className: 'cg-form-row' },
        h('label', { htmlFor: 'cg-danger' }, t('dangerLabel')),
        h('input', {
          id: 'cg-danger',
          className: 'cg-form-input',
          type: 'number',
          inputMode: 'numeric',
          min: 2,
          max: 100,
          step: 1,
          value: danger,
          onChange: event => { setDanger(event.target.value); setSaved(false) },
          'aria-invalid': valid ? undefined : 'true',
        }),
        h('span', { className: 'cg-form-suffix' }, t('percentSuffix')))

      const noticeRow = h('label', { className: 'cg-form-toggle' },
        h('span', { className: 'cg-form-toggle-copy' },
          h('span', { className: 'cg-form-toggle-title' }, t('noticeSettingLabel')),
          h('span', { className: 'cg-form-toggle-hint' }, t('noticeSettingHint'))),
        h('input', {
          className: 'cg-form-toggle-input',
          type: 'checkbox',
          checked: noticeEnabled,
          onChange: event => { setNoticeEnabled(event.target.checked); setSaved(false) },
        }),
        h('span', { className: 'cg-form-toggle-track', 'aria-hidden': true },
          h('span', { className: 'cg-form-toggle-thumb' })))

      const actions = h('div', { className: 'cg-form-actions' },
        h('button', {
          type: 'button',
          className: 'cg-form-button cg-form-button-primary',
          onClick: save,
          disabled: !valid,
        }, t('save')),
        h('button', {
          type: 'button',
          className: 'cg-form-button',
          onClick: reset,
        }, t('reset')),
        saved ? h('span', { className: 'cg-form-status', role: 'status' }, t('saved')) : null,
        valid ? null : h('span', { className: 'cg-form-invalid', role: 'alert' }, t('invalid')))

      const form = h('div', { key: 'form', className: 'cg-form' },
        h('h3', { className: 'cg-form-title' }, t('settingsTitle')),
        h('p', { className: 'cg-form-intro' }, t('settingsIntro')),
        warningRow,
        dangerRow,
        noticeRow,
        h('p', { className: 'cg-form-note' }, t('localOnly')),
        actions)

      return h(Fragment, null,
        h('style', { key: 'form-style' }, FORM_CSS),
        form)
    }

    function SettingsEntry(props) {
      return props.view === 'summary' ? h(SettingsSummary, props) : h(SettingsForm, props)
    }

    // ---------------------------------------------------------------------
    // Client plugin.

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(
          () => ctx.locale.register(NS, messages),
          'dsh-context-gauge: locale dictionaries',
        )

        const sessionsOf = () => (typeof ctx.get === 'function' ? ctx.get('sessions') : ctx.sessions)

        const compact = async (sessionId) => {
          if (sessionId === undefined) return 'missing'
          try {
            const sessions = sessionsOf()
            const binding = sessions?.binding?.(sessionId)
            if (typeof binding?.session?.command !== 'function') return 'missing'
            const result = await binding.session.command('/compact')
            if (!result?.ok) return 'error'
            return result.value?.matched ? 'ok' : 'missing'
          } catch {
            return 'error'
          }
        }

        const sessionUpdatedAt = (sessionId) => {
          try {
            const sessions = sessionsOf()
            const row = sessions?.list?.getSnapshot?.().byId?.[sessionId]
            return Number.isFinite(row?.updatedAt) ? row.updatedAt : 0
          } catch {
            return 0
          }
        }

        const subscribeSessionList = (listener) => {
          try {
            const sessions = sessionsOf()
            const list = sessions?.list
            if (typeof list?.subscribe !== 'function') return () => {}
            return list.subscribe(listener)
          } catch {
            return () => {}
          }
        }

        ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
          name: 'conversation.input.dock',
          id: SLOT_ID,
          order: 30,
          locale: NS,
          inject: sessionId => ({
            sessionId,
            compact,
            sessionUpdatedAt: () => sessionUpdatedAt(sessionId),
            subscribeSessionList,
          }),
        }, WarningBar))

        ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
          name: 'plugins.row.config',
          key: ROW_KEY,
          locale: NS,
        }, SettingsEntry))

        ctx.effect(() => {
          const onStorage = event => {
            if (event.key === SETTINGS_KEY) reloadSettings()
          }
          globalThis.addEventListener?.('storage', onStorage)
          return () => { globalThis.removeEventListener?.('storage', onStorage) }
        }, 'dsh-context-gauge: settings cross-tab sync')
      },
    }
  },
})