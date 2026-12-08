import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = readFileSync(join(root, 'client.js'), 'utf8').replace(/\r\n/g, '\n')

function dictionary(name) {
  const match = source.match(new RegExp(`const ${name} = \\{([\\s\\S]*?)\\n    \\}`))
  assert.ok(match, `${name} dictionary present`)
  const keys = [...match[1].matchAll(/'([^']+)':/g)].map(m => m[1])
  return new Set(keys)
}

test('client module parses as valid JavaScript', () => {
  const result = spawnSync(process.execPath, ['--check', join(root, 'client.js')], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
})

test('English and Chinese dictionaries expose identical keys', () => {
  const en = dictionary('en')
  const zh = dictionary('zh')
  assert.deepEqual([...en].sort(), [...zh].sort())
})

test('every static and dynamic locale key resolves in both dictionaries', () => {
  const en = dictionary('en')
  const zh = dictionary('zh')
  const staticKeys = [...source.matchAll(/\bt\('([^']+)'/g)].map(m => m[1])
  const dynamicKeys = [
    ...['transport', 'http', 'malformed', 'catalog', 'steps', 'generic'].map(code => `error.${code}`),
    ...['select', 'default'].map(action => `busy.${action}`),
    'notice.select', 'notice.default',
  ]
  for (const key of [...staticKeys, ...dynamicKeys]) {
    assert.ok(en.has(key), `en missing ${key}`)
    assert.ok(zh.has(key), `zh missing ${key}`)
  }
})

test('no vendor branding, machine paths, or native select controls remain', () => {
  // The package's own id is not UI branding and must not fail this check.
  const visibleSource = source.replace("id: '@rayfinn/dsh-advisor-mode'", "id: 'advisor-mode'")
  for (const pattern of [/minimax/i, /M3\.1/u, /\bM4\b/u, /rayfi/u, /app\.asar/u, /mysql-mcp/u, /h\('select'/u]) {
    assert.equal(pattern.test(visibleSource), false, `forbidden pattern ${pattern}`)
  }
})

test('styles use only host theme tokens, never literal colors', () => {
  const styles = source.match(/const STYLES = `([\s\S]*?)`\n/)
  assert.ok(styles)
  assert.equal(/#[0-9a-f]{3,8}\b/i.test(styles[1]), false)
  assert.equal(/rgba?\(/i.test(styles[1]), false)
  assert.match(styles[1], /--dsw-alias-/u)
})

test('primary save action sits rightmost and only save commits the draft', () => {
  const actions = source.slice(source.indexOf("className: 'dsh-am-actions'"))
  const reset = actions.indexOf("t('action.reset')")
  const saveDefault = actions.indexOf("t('action.saveDefault')")
  const save = actions.indexOf("t('action.save')")
  assert.ok(reset >= 0 && saveDefault > reset && save > saveDefault)
  const commits = [...source.matchAll(/runMutation\('select'/g)].length
  assert.equal(commits, 1)
  assert.match(source, /updateDraft\(\{ reasoningEffort: value \}\)/u)
  assert.match(source, /updateDraft\(\{ mode: value \}\)/u)
  assert.match(source, /updateDraft\(\{ reviewEverySteps: value \}\)/u)
})

test('successful save closes the dialog; failures keep it open', () => {
  const success = source.slice(source.indexOf("if (action === 'select') {"), source.indexOf('setNotice(successNotice)'))
  assert.match(success, /closeRef\.current\(\)/u)
})

test('dropdowns portal above the dialog and never scroll the host document', () => {
  assert.match(source, /portalMenu\(h\('div'/u)
  assert.equal(/scrollIntoView/u.test(source), false)
  assert.match(source, /preventScroll: true/u)
  assert.match(source, /menu\.scrollTop/u)
})

test('context row is hidden without a model and formatted from model metadata', () => {
  assert.match(source, /hasAdvisor \? h\(React\.Fragment, null,\n\s*h\('span', \{ className: 'dsh-am-field-label' \}, t\('field\.context'\)\)/u)
  assert.match(source, /Math\.round\(value \/ 1000\)/u)
  const gate = source.slice(source.indexOf('const contextLimit ='), source.indexOf('const reasoning ='))
  assert.equal(/contextMatchesDraft &&/u.test(gate), false)
})

test('module registers the model-menu row, overlay dialog, and advisor tool view', () => {
  assert.match(source, /name: 'conversation\.input\.model\.options'/u)
  assert.match(source, /name: 'shell\.overlay', id: 'advisor-mode\.dialog'/u)
  assert.match(source, /name: 'tool\.call\.toolview', key: 'advisor'/u)
  assert.match(source, /ctx\.locale\.register\(NS, \{ en, zh \}\)/u)
})

test('client waits for the model directory service instead of reading it once', () => {
  assert.match(source, /ctx\.inject\(\['slots', 'modelDirectories'\]/u)
  assert.match(source, /scope\.modelDirectories/u)
  assert.equal(/ctx\.get\('modelDirectories'\)/u.test(source), false)
})

test('a session directory that is not resolved yet reads as loading, not as a failure', () => {
  assert.equal(/setCatalogFailure\(\{ code: 'catalog', detail: '' \}\)/u.test(source), false)
  assert.match(source, /function useSessionDirectory\(directories, sessionId\)/u)
  assert.match(source, /directories\.directoryFor\(sessionId\)/u)
})

test('advisor tool row carries its own styles independent of the model menu', () => {
  const row = source.slice(source.indexOf('function AdvisorToolRow'), source.indexOf('function AdvisorOptions'))
  assert.match(row, /h\('style', null, STYLES\)/u)
})

test('settled row computes body before conclusionText (TDZ regression)', () => {
  const row = source.slice(source.indexOf('function AdvisorToolRow'), source.indexOf('function AdvisorOptions'))
  assert.ok(row.indexOf('const body =') >= 0)
  assert.ok(row.indexOf('const body =') < row.indexOf('const conclusionText ='))
})

test('markdown links only allow safe protocols', () => {
  assert.match(source, /\(https\?:\|mailto:\)/u)
  assert.match(source, /rel: 'noreferrer'/u)
})

test('transparency panel fetches the archived request on demand', () => {
  const panel = source.slice(source.indexOf('function DetailsPanel'), source.indexOf('function AdvisorToolRow'))
  assert.match(panel, /callHost\('POST', 'request', \{ sessionId, callId \}\)/u)
  assert.match(panel, /t\('details\.system'\)/u)
  assert.match(panel, /t\('details\.instruction'\)/u)
  assert.match(panel, /t\('details\.stats'/u)
  const row = source.slice(source.indexOf('function AdvisorToolRow'), source.indexOf('function AdvisorOptions'))
  assert.match(row, /t\('tool\.details'\)/u)
  assert.match(row, /h\(DetailsPanel, \{\s*sessionId: props\.sessionId, callId: props\.callId, reviewId: live\?\.reviewId, t,/u)
})

test('metadata-only archives and retry diagnostics remain visible', () => {
  const panel = source.slice(source.indexOf('function DetailsPanel'), source.indexOf('function AdvisorToolRow'))
  assert.match(panel, /const hasPreview = typeof snap\.preview === 'string'/u)
  assert.match(panel, /hasPreview\s*\? h\('pre'/u)
  assert.match(panel, /t\('details\.metadataOnly'\)/u)
  assert.match(panel, /t\('details\.redactions'\)/u)
  assert.match(panel, /t\('details\.attempts'\)/u)
  assert.match(panel, /request\.redactions/u)
  assert.match(panel, /snap\.redactions/u)
})

test('tool rows poll per-call lightweight status instead of session state', () => {
  const row = source.slice(source.indexOf('function AdvisorToolRow'), source.indexOf('function useSessionDirectory'))
  assert.match(row, /callHost\('POST', 'status', \{ sessionId: props\.sessionId, callId: props\.callId \}\)/u)
  assert.match(row, /setInterval\(tick, 1000\)/u)
  assert.doesNotMatch(row, /callHost\('POST', 'state'/u)
  assert.match(row, /t\('tool\.waiting'\)/u)
  assert.match(row, /const expandable = running \|\| !originalRunning \|\| body !== '' \|\| live !== null/u)
  assert.match(row, /result\?\.meta\?\.thinking/u)
  assert.match(row, /t\('tool\.thinking'\)/u)
  assert.match(row, /t\('tool\.conclusion'\)/u)
  assert.match(source, /function renderMarkdown/u)
  assert.match(row, /renderMarkdown\(conclusionText\)/u)
  assert.match(row, /renderMarkdown\(thinkingText\)/u)
  assert.equal(/dangerouslySetInnerHTML/u.test(source), false)
  const styles = source.match(/const STYLES = `([\s\S]*?)`\n/)[1]
  assert.equal(/font-style:\s*italic/u.test(styles), false)
  assert.match(source, /inject: \(sessionId\) => \(\{ sessionId \}\)/u)
})

test('review metadata, cancellation, and reduced-context retry use the Host contract', () => {
  const row = source.slice(source.indexOf('function AdvisorToolRow'), source.indexOf('function useSessionDirectory'))
  for (const field of ['reviewId', 'attempt', 'phase', 'durationMs', 'queueMs', 'diagnostics', 'verdict', 'truncated', 'partialText']) {
    assert.match(row, new RegExp(`live(?:\\?|)\\.${field}`, 'u'), `status field ${field}`)
  }
  assert.match(row, /t\('tool\.elapsed'\)/u)
  assert.match(row, /now - live\.time/u)
  assert.match(row, /callHost\('POST', 'cancel', \{ sessionId: props\.sessionId, callId: props\.callId \}\)/u)
  assert.match(row, /callHost\('POST', 'retry', \{ sessionId: props\.sessionId, callId: props\.callId \}\)/u)
  assert.match(row, /t\('tool\.cancel'\)/u)
  assert.match(row, /t\('tool\.retrySmaller'\)/u)
  assert.match(row, /const useLive = live !== null && \(originalRunning \|\| reviewRunning \|\| retryVersion > 0\)/u)
  assert.match(row, /setRetryVersion\(value => value \+ 1\)/u)
})

test('settings summarize every automatic review outcome and effective limits', () => {
  const statusView = source.slice(source.indexOf('function StatusView'), source.indexOf('function AdvisorGlyph'))
  assert.match(statusView, /'running', 'error', 'incomplete', 'success', 'cancelled'/u)
  assert.match(statusView, /status\.noConcerns === true/u)
  assert.match(statusView, /t\('status\.noConcerns'\)/u)
  assert.match(statusView, /state === 'error' \|\| state === 'incomplete'/u)
  assert.match(statusView, /effectiveLimits/u)
  assert.match(statusView, /limits\.maxSnapshotChars/u)
  assert.match(statusView, /limits\.maxMessageChars/u)
  assert.match(statusView, /limits\.attemptTimeoutMs/u)
  assert.match(statusView, /limits\.timeoutMs/u)
  assert.match(source, /h\(StatusView, \{ status, effectiveLimits: hostState\?\.effectiveLimits, t \}\)/u)
})

test('hybrid mode enables manual, periodic, and final reviews with step settings', () => {
  assert.match(source, /source\.mode === 'proactive' \|\| source\.mode === 'hybrid'/u)
  assert.match(source, /\{ value: 'hybrid', label: t\('mode\.hybrid'\) \}/u)
  assert.match(source, /selection\.mode === 'proactive' \|\| selection\.mode === 'hybrid'/u)
})
