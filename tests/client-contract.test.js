import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = readFileSync(join(root, 'client.js'), 'utf8')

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
  for (const pattern of [/minimax/i, /M3\.1/u, /\bM4\b/u, /rayfi/u, /app\.asar/u, /mysql-mcp/u, /h\('select'/u]) {
    assert.equal(pattern.test(source), false, `forbidden pattern ${pattern}`)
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
  assert.match(row, /h\(DetailsPanel, \{ sessionId: props\.sessionId, callId: props\.callId, t \}\)/u)
})

test('running row streams live status; the settings dialog keeps advice out', () => {
  const row = source.slice(source.indexOf('function AdvisorToolRow'), source.indexOf('function AdvisorOptions'))
  assert.match(row, /setInterval\(tick, 600\)/u)
  assert.match(row, /t\('tool\.waiting'\)/u)
  assert.match(row, /const expandable = running \|\| body !== ''/u)
  assert.match(row, /result\?\.meta\?\.thinking/u)
  assert.match(row, /t\('tool\.thinking'\)/u)
  assert.match(row, /t\('tool\.conclusion'\)/u)
  assert.match(source, /function renderMarkdown/u)
  assert.match(row, /renderMarkdown\(conclusionText\)/u)
  assert.match(row, /renderMarkdown\(thinkingText\)/u)
  assert.equal(/dangerouslySetInnerHTML/u.test(source), false)
  const styles = source.match(/const STYLES = `([\s\S]*?)`\n/)[1]
  assert.equal(/font-style:\s*italic/u.test(styles), false)
  const statusView = source.slice(source.indexOf('function StatusView'), source.indexOf('function AdvisorGlyph'))
  assert.match(statusView, /status\.state !== 'error'\) return null/u)
  assert.equal(/status\.success|status\.running|status\.noConcerns/u.test(statusView), false)
  assert.match(source, /inject: \(sessionId\) => \(\{ sessionId \}\)/u)
})
