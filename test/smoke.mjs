// A dependency-free smoke test for the browser module.
//
// It loads client.js under a fake module loader and fake React, then checks the
// public registrations, the three bar states, the running guard, the compact
// outcomes, the reopen notice, and the settings page. It does not need a browser
// or a running DSH. Run with: node test/smoke.mjs

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const registrations = []
const locales = []
const storage = new Map()
const sessionStore = new Map()
const stateCells = []
const eventListeners = new Map()
let captured = null

globalThis.localStorage = {
  getItem: key => storage.has(key) ? storage.get(key) : null,
  setItem: (key, value) => { storage.set(key, String(value)) },
  removeItem: key => { storage.delete(key) },
}
globalThis.sessionStorage = {
  getItem: key => sessionStore.has(key) ? sessionStore.get(key) : null,
  setItem: (key, value) => { sessionStore.set(key, String(value)) },
  removeItem: key => { sessionStore.delete(key) },
}
globalThis.addEventListener = (type, listener) => { eventListeners.set(type, listener) }
globalThis.removeEventListener = type => { eventListeners.delete(type) }
globalThis.document = { body: {} }
globalThis.window = {
  __ModuleLoader__: {
    load(definition) { captured = definition },
  },
}

const React = {
  Fragment: Symbol('Fragment'),
  createElement(type, props, ...children) {
    return { type, props: props || {}, children: children.flat(Infinity) }
  },
  useState(initial) {
    const cell = { value: typeof initial === 'function' ? initial() : initial }
    stateCells.push(cell)
    return [cell.value, next => {
      cell.value = typeof next === 'function' ? next(cell.value) : next
    }]
  },
  useEffect() {},
  useRef(initial) {
    return { current: initial }
  },
  useSyncExternalStore(_subscribe, getSnapshot) {
    return getSnapshot()
  },
}

const ReactDOM = {
  createPortal(children, container) {
    return { type: 'portal', props: { container }, children: [children] }
  },
}

const sessions = {
  updatedAt: 0,
  commandCalls: 0,
  commandResult: { ok: true, value: { matched: true } },
  list: {
    getSnapshot() {
      return { byId: { 'session-1': { updatedAt: sessions.updatedAt } } }
    },
    subscribe() { return () => {} },
  },
  binding(id) {
    return {
      sessionId: id,
      session: {
        async command(line) {
          sessions.commandCalls += 1
          assert.equal(line, '/compact')
          return sessions.commandResult
        },
      },
    }
  },
}

const ctx = {
  effect(fn) { fn() },
  locale: {
    register(namespace, messages) {
      locales.push({ namespace, messages })
      return () => {}
    },
  },
  slots: {
    inject(_name, callback) { callback() },
    register(options, component) {
      registrations.push({ options, component })
      return () => {}
    },
  },
  get(name) { return name === 'sessions' ? sessions : undefined },
}

function t(key, vars) {
  return vars && Object.keys(vars).length ? `${key}${JSON.stringify(vars)}` : key
}

function materialize(node) {
  if (Array.isArray(node)) return node.map(materialize)
  if (!node || typeof node !== 'object') return node
  if (typeof node.type === 'function') return materialize(node.type(node.props))
  return { ...node, children: (node.children || []).map(materialize) }
}

function findTree(node, predicate) {
  if (!node || typeof node !== 'object') return null
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = findTree(child, predicate)
      if (hit) return hit
    }
    return null
  }
  if (predicate(node)) return node
  for (const child of node.children || []) {
    const hit = findTree(child, predicate)
    if (hit) return hit
  }
  return null
}

await import('../client.js')

assert.ok(captured, 'client.js must call the module loader')
assert.equal(captured.id, 'dsh-context-gauge')

const plugin = captured.factory(name => {
  if (name === 'react') return React
  if (name === 'react-dom') return ReactDOM
  throw new Error(`unexpected browser module: ${name}`)
})
assert.deepEqual(plugin.inject, ['slots', 'locale'])
plugin.apply(ctx)

assert.equal(locales.length, 1)
assert.equal(locales[0].namespace, 'dshContextGauge')
assert.equal(locales[0].messages.zh.compact, '压缩')
assert.equal(locales[0].messages.zh.settingsTitle, '上下文提醒')
assert.equal(registrations.length, 2)

const bar = registrations.find(entry => entry.options.name === 'conversation.input.dock')
const config = registrations.find(entry => entry.options.name === 'plugins.row.config')
assert.ok(bar, 'the warning bar must register')
assert.ok(config, 'the settings page must register')
assert.equal(bar.options.id, 'dsh-context-gauge-warning')
assert.equal(bar.options.order, 30)
assert.equal(config.options.key, 'dsh-context-gauge#dsh-context-gauge')

const injected = bar.options.inject('session-1')
assert.equal(injected.sessionId, 'session-1')
assert.equal(typeof injected.compact, 'function')
assert.equal(typeof injected.sessionUpdatedAt, 'function')
assert.equal(typeof injected.subscribeSessionList, 'function')

function render(pressure, options = {}) {
  stateCells.length = 0
  sessions.updatedAt = options.updatedAt ?? 0
  const tree = bar.component({
    ...injected,
    t,
    useProjection: () => pressure,
    useSession: selector => selector({ running: options.running ?? false }),
  })
  return materialize(tree)
}

function compactButton(tree) {
  const button = findTree(tree, node => node.props?.className === 'cg-compact')
  assert.ok(button, 'the compact button must render')
  return button
}

async function clickAndSettle(button) {
  button.props.onClick()
  await new Promise(resolve => setTimeout(resolve, 0))
}

assert.equal(render({ projectedTokens: 100, contextWindow: 1000 }), null)

const warn = render({ projectedTokens: 320, contextWindow: 1000 })
const warnBar = findTree(warn, node => String(node.props?.className || '').includes('cg-bar'))
assert.ok(warnBar)
assert.match(warnBar.props.className, /cg-warn/)
assert.ok(findTree(warnBar, node => (node.children || []).includes('32%')))
const progress = findTree(warnBar, node => node.props?.role === 'progressbar')
assert.equal(progress.props['aria-valuenow'], 32)

const main = findTree(warnBar, node => node.props?.className === 'cg-main')
assert.ok(main, 'label and progress share the area before the button')
assert.ok(findTree(main, node => node.props?.role === 'progressbar'))
assert.equal(findTree(main, node => node.props?.className === 'cg-compact'), null)
const warnButton = compactButton(warn)
assert.deepEqual(warnButton.children, ['compact'])
assert.equal(findTree(warnButton, node => node.type === 'svg'), null)
const barStyle = findTree(warn, node => node.type === 'style')
assert.ok(barStyle)
assert.match(barStyle.children[0], /border-radius: 13px/)
assert.match(barStyle.children[0], /\.cg-notice[\s\S]*top: 50%/)
assert.match(barStyle.children[0], /translate\(-50%, -50%\)/)

const danger = render({ projectedTokens: 520, contextWindow: 1000 })
const dangerBar = findTree(danger, node => String(node.props?.className || '').includes('cg-bar'))
assert.ok(dangerBar)
assert.match(dangerBar.props.className, /cg-danger/)
assert.ok(findTree(dangerBar, node => (node.children || []).includes('52%')))
const dangerStyle = findTree(danger, node => node.type === 'style')
assert.ok(dangerStyle)
assert.match(dangerStyle.children[0], /cg-breathe/)

// A click during a running turn must not reach /compact.
sessions.commandCalls = 0
const running = render({ projectedTokens: 520, contextWindow: 1000 }, { running: true })
const runningButton = compactButton(running)
assert.ok(runningButton.props['data-waiting'] !== undefined)
await clickAndSettle(runningButton)
assert.equal(sessions.commandCalls, 0)
assert.ok(stateCells.some(cell => cell.value === 'compactWait'))

// A click while idle reaches the command exactly once.
sessions.commandCalls = 0
sessions.commandResult = { ok: true, value: { matched: true } }
const idle = render({ projectedTokens: 320, contextWindow: 1000 })
await clickAndSettle(compactButton(idle))
assert.equal(sessions.commandCalls, 1)

// A missing command is reported rather than sent as chat text.
sessions.commandCalls = 0
sessions.commandResult = { ok: true, value: { matched: false } }
const missing = render({ projectedTokens: 320, contextWindow: 1000 })
await clickAndSettle(compactButton(missing))
assert.equal(sessions.commandCalls, 1)
assert.ok(stateCells.some(cell => cell.value === 'compactMissing'))

assert.equal(await injected.compact('session-1'), 'missing')
sessions.commandResult = { ok: true, value: { matched: true } }
assert.equal(await injected.compact('session-1'), 'ok')

// Reopening a session whose activity predates this page raises one notice.
sessionStore.clear()
const reopened = render(
  { projectedTokens: 520, contextWindow: 1000 },
  { running: false, updatedAt: Date.now() - 86_400_000 },
)
const notice = findTree(reopened, node => String(node.props?.className || '').includes('cg-notice'))
assert.ok(notice, 'an older high-context session must raise the notice')
assert.ok(findTree(reopened, node => node.type === 'portal'), 'the notice must use the body portal')
assert.ok(findTree(notice, node => (node.children || []).includes('noticeTitle')))
assert.ok(findTree(notice, node => (node.children || []).includes('noticeBody{"percent":52}')))
assert.ok(findTree(notice, node => node.props?.className === 'cg-notice-compact'))

// Once shown for this browser session, the same session must not repeat it.
sessionStore.set('dsh-context-gauge.notice.v1:session-1', '1')
const repeated = render(
  { projectedTokens: 520, contextWindow: 1000 },
  { running: false, updatedAt: Date.now() - 86_400_000 },
)
assert.equal(findTree(repeated, node => String(node.props?.className || '').includes('cg-notice')), null)

// A running session must not raise the notice.
sessionStore.clear()
const runningOld = render(
  { projectedTokens: 520, contextWindow: 1000 },
  { running: true, updatedAt: Date.now() - 86_400_000 },
)
assert.equal(findTree(runningOld, node => String(node.props?.className || '').includes('cg-notice')), null)

// A new session never raises the notice even when its context is high.
sessionStore.clear()
const fresh = render(
  { projectedTokens: 520, contextWindow: 1000 },
  { running: false, updatedAt: Date.now() + 60_000 },
)
assert.equal(findTree(fresh, node => String(node.props?.className || '').includes('cg-notice')), null)

function renderSettings(view) {
  return materialize(config.component({ t, view }))
}

const summary = renderSettings('summary')
assert.equal(typeof summary, 'string')
assert.match(summary, /settingsSummary/)
assert.match(summary, /noticeSummary/)

const page = renderSettings('page')
assert.equal(page.type, React.Fragment)
assert.ok(findTree(page, node => node.props?.className === 'cg-form'))
const toggle = findTree(page, node => node.props?.className === 'cg-form-toggle-input')
assert.ok(toggle, 'the reopen-notice switch must render')
assert.equal(toggle.props.type, 'checkbox')
assert.equal(toggle.props.checked, true)
assert.ok(findTree(page, node => (node.children || []).includes('noticeSettingLabel')))

// Disabling the switch must only suppress the reopen notice, not the bar.
storage.set('dsh-context-gauge.settings.v1', JSON.stringify({
  warnPercent: 30,
  dangerPercent: 50,
  noticeEnabled: false,
}))
eventListeners.get('storage')?.({ key: 'dsh-context-gauge.settings.v1' })

const summaryOff = renderSettings('summary')
assert.match(summaryOff, /noticeSummary\{"state":"noticeOff"\}/)
const pageOff = renderSettings('page')
const toggleOff = findTree(pageOff, node => node.props?.className === 'cg-form-toggle-input')
assert.equal(toggleOff.props.checked, false)

sessionStore.clear()
const disabledNotice = render(
  { projectedTokens: 520, contextWindow: 1000 },
  { running: false, updatedAt: Date.now() - 86_400_000 },
)
assert.equal(findTree(disabledNotice, node => String(node.props?.className || '').includes('cg-notice')), null)
assert.ok(findTree(disabledNotice, node => String(node.props?.className || '').includes('cg-bar')))

const zh = JSON.parse(await readFile(new URL('../locale/zh.json', import.meta.url), 'utf8'))
assert.equal(zh.meta.title, '上下文提醒')

const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
assert.equal(pkg.version, '0.1.2')
assert.equal(pkg.scripts.test, 'node test/smoke.mjs')

console.log('smoke test passed')