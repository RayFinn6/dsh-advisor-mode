import test from 'node:test'
import assert from 'node:assert/strict'
import { projectRootAgentsActive, projectRootAgentsVisible, projectRootAgentsAudit } from '../lib/instructions.js'
import { buildAdvisorSnapshot } from '../lib/snapshot.js'

const change = (action, path) => ({ action, scope: `.\u0000${path}`, path })
const instructions = (changes, text, baseline = false) => ({
  role: 'user',
  source: { kind: 'agent-instructions', form: 'instructions', ...(baseline ? { baseline: true } : {}), changes },
  content: [{ type: 'text', text }],
})

const rootBaseline = instructions(
  [change('set', 'AGENTS.md')],
  '<system-reminder>\nInstructions from: AGENTS.md\n\nRun tests before delivery.\n</system-reminder>',
  true,
)
const userGlobalBaseline = instructions(
  [change('set', '~/.dsh/AGENTS.md')],
  '<system-reminder>\nInstructions from: ~/.dsh/AGENTS.md\n\nGlobal rule.\n</system-reminder>',
  true,
)
const systemMessage = { role: 'system', source: { kind: 'system-prompt' }, content: [{ type: 'text', text: 'rules' }] }
const userRequest = { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'original request' }] }

test('active only when the project-root AGENTS.md was injected', () => {
  assert.equal(projectRootAgentsActive([]), false)
  assert.equal(projectRootAgentsActive([systemMessage, userRequest]), false)
  assert.equal(projectRootAgentsActive([userGlobalBaseline]), false)
  assert.equal(projectRootAgentsActive([rootBaseline]), true)
})

test('root CLAUDE.md, local overlay, and nested AGENTS.md do not count as the root AGENTS.md', () => {
  assert.equal(projectRootAgentsActive([instructions([change('set', 'CLAUDE.md')], 'Instructions from: CLAUDE.md\n\nx', true)]), false)
  assert.equal(projectRootAgentsActive([instructions([change('set', 'AGENTS.local.md')], 'Instructions from: AGENTS.local.md\n\nx', true)]), false)
  assert.equal(projectRootAgentsActive([instructions([change('set', 'pkg/AGENTS.md')], 'Instructions from: pkg/AGENTS.md\n\nx', true)]), false)
})

test('later removal or a replacement baseline that drops the file turns the audit off', () => {
  const removed = instructions([change('remove', 'AGENTS.md')], 'Instructions removed: AGENTS.md')
  assert.equal(projectRootAgentsActive([rootBaseline, removed]), false)
  const replacementDrops = instructions([change('remove', 'AGENTS.md')], 'baseline replaces', true)
  assert.equal(projectRootAgentsActive([rootBaseline, replacementDrops]), false)
})

test('a mid-session replace keeps the file active', () => {
  const replaced = instructions([change('replace', 'AGENTS.md')], 'Updated instructions from: AGENTS.md\n\nNew rule.')
  assert.equal(projectRootAgentsActive([rootBaseline, replaced]), true)
})

test('visibility requires the root section heading to survive into the snapshot', () => {
  assert.equal(projectRootAgentsVisible(buildAdvisorSnapshot([rootBaseline], 100000).messages), true)
  assert.equal(projectRootAgentsVisible(buildAdvisorSnapshot([userGlobalBaseline], 100000).messages), false)
  const additional = instructions([change('set', 'AGENTS.md')], 'Additional instructions from: AGENTS.md\n\nx')
  const updated = instructions([change('replace', 'AGENTS.md')], 'Updated instructions from: AGENTS.md\n\nx')
  assert.equal(projectRootAgentsVisible(buildAdvisorSnapshot([additional], 100000).messages), true)
  assert.equal(projectRootAgentsVisible(buildAdvisorSnapshot([updated], 100000).messages), true)
})

test('a reduced snapshot retains the latest effective root instructions', () => {
  const messages = [systemMessage, userRequest, rootBaseline]
  for (let index = 0; index < 40; index += 1) {
    messages.push({ role: 'assistant', source: { kind: 'model' }, content: [{ type: 'text', text: `step-${index} ` + 'x'.repeat(300) }] })
  }
  const snapshot = buildAdvisorSnapshot(messages, 2000)
  assert.equal(snapshot.truncated, true)
  assert.equal(projectRootAgentsVisible(snapshot.messages), true)
  assert.match(snapshot.text, /Run tests before delivery/u)
})

test('a replacement baseline without the root file deactivates it', () => {
  const replacement = instructions([change('set', '~/.dsh/AGENTS.md')], 'Instructions from: ~/.dsh/AGENTS.md\n\nGlobal only.', true)
  assert.equal(projectRootAgentsActive([rootBaseline, replacement]), false)
})

test('visibility accepts only the latest active root carrier, never an old baseline', () => {
  const replaced = instructions([change('replace', 'AGENTS.md')], 'Updated instructions from: AGENTS.md\n\nNew rule.')
  const messages = [systemMessage, userRequest, rootBaseline, replaced]
  for (let index = 0; index < 40; index += 1) {
    messages.push({ role: 'assistant', source: { kind: 'model' }, content: [{ type: 'text', text: `step-${index} ` + 'x'.repeat(300) }] })
  }
  const snapshot = buildAdvisorSnapshot(messages, 2200)
  assert.equal(projectRootAgentsVisible(snapshot.messages), true)
  assert.match(snapshot.text, /New rule/u)
  assert.doesNotMatch(snapshot.text, /Run tests before delivery/u)
  assert.equal(projectRootAgentsVisible([{ sourceKind: 'agent-instructions', content: rootBaseline.content }]), false)
  assert.equal(projectRootAgentsVisible([{ currentProjectRootAgents: true, content: [{ type: 'text', text: 'clipped away' }] }]), false)
})

test('audit needs both injection and snapshot visibility', () => {
  const full = buildAdvisorSnapshot([systemMessage, userRequest, rootBaseline], 100000)
  assert.equal(projectRootAgentsAudit([systemMessage, userRequest, rootBaseline], full.messages), true)
  const globalOnly = buildAdvisorSnapshot([userGlobalBaseline], 100000)
  assert.equal(projectRootAgentsAudit([userGlobalBaseline], globalOnly.messages), false)
})