import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeSelection } from '../lib/config.js'
import { executeAdvisorReview, WORKSPACE_COMPLIANCE_CLAUSE, WORKSPACE_COMPLIANCE_UNAVAILABLE_CLAUSE } from '../lib/review.js'

const selection = normalizeSelection({
  provider: 'custom-route', model: 'custom-model', reasoningEffort: 'high', mode: 'on-demand', reviewEverySteps: 10,
})
const config = { maxSnapshotChars: 3000000, maxOutputTokens: 4096, timeoutMs: 300000 }

function fakeContext(answer) {
  const observed = { options: undefined }
  const ctx = {
    llm: {
      resolveModelInfo: async (provider, model) => ({
        provider, id: model, name: model,
        context: { contextWindow: 777777 },
        reasoning: { efforts: [{ id: 'high', name: 'High' }], defaultEffort: 'high' },
        inputModalities: ['text'],
      }),
      prepareCall: async callConfig => ({
        config: { ...callConfig },
        stream: async function* (options) {
          observed.options = options
          yield { type: 'text-delta', index: 0, text: answer }
          yield { type: 'usage', usage: { inputTokens: 1, outputTokens: 1 } }
          yield { type: 'finish', reason: { kind: 'stop' } }
        },
      }),
    },
  }
  return { ctx, observed }
}

const agentFrom = messages => ({ session: { id: 'main-session', deriveMessages: () => messages } })
const rootAgentsMessage = {
  role: 'user',
  source: {
    kind: 'agent-instructions', form: 'instructions', baseline: true,
    changes: [{ action: 'set', scope: '.\u0000AGENTS.md', path: 'AGENTS.md' }],
  },
  content: [{ type: 'text', text: '<system-reminder>\nInstructions from: AGENTS.md\n\nRun tests before delivery.\n</system-reminder>' }],
}
const withRootAgents = [
  { role: 'system', source: { kind: 'system-prompt' }, content: [{ type: 'text', text: 'system framing' }] },
  { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'original request' }] },
  rootAgentsMessage,
  { role: 'tool', source: { kind: 'tool' }, content: [{ type: 'text', text: 'tool result evidence' }] },
]
const plainMessages = [
  { role: 'system', source: { kind: 'system-prompt' }, content: [{ type: 'text', text: 'system framing' }] },
  { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'original request' }] },
  { role: 'tool', source: { kind: 'tool' }, content: [{ type: 'text', text: 'tool result evidence' }] },
]
const userGlobalOnly = [{
  role: 'user',
  source: { kind: 'agent-instructions', form: 'instructions', baseline: true, changes: [{ action: 'set', scope: 'user-global\u0000AGENTS.md', path: '~/.dsh/AGENTS.md' }] },
  content: [{ type: 'text', text: '<system-reminder>\nInstructions from: ~/.dsh/AGENTS.md\n\nGlobal rule.\n</system-reminder>' }],
}]

test('final review appends the AGENTS.md compliance audit and archives the same instruction', async () => {
  const { ctx, observed } = fakeContext('NO_CONCERNS')
  let archived
  await executeAdvisorReview({
    ctx, agent: agentFrom(withRootAgents), selection, kind: 'final', config,
    onRequest: request => { archived = request },
  })
  const requestText = observed.options.messages[0].content[0].text
  assert.ok(requestText.includes(WORKSPACE_COMPLIANCE_CLAUSE))
  assert.ok(archived.instruction.includes(WORKSPACE_COMPLIANCE_CLAUSE))
  assert.ok(requestText.startsWith(archived.instruction))
  assert.ok(!observed.options.system.includes(WORKSPACE_COMPLIANCE_CLAUSE))
})

test('on-demand and progress reviews never append the compliance audit', async () => {
  for (const kind of ['on-demand', 'progress']) {
    const { ctx, observed } = fakeContext(kind === 'progress' ? 'NO_CONCERNS' : 'advice')
    await executeAdvisorReview({ ctx, agent: agentFrom(withRootAgents), selection, kind, config })
    assert.ok(!observed.options.messages[0].content[0].text.includes(WORKSPACE_COMPLIANCE_CLAUSE), kind)
  }
})

test('final review without an injected project-root AGENTS.md keeps the plain instruction', async () => {
  const { ctx, observed } = fakeContext('NO_CONCERNS')
  await executeAdvisorReview({ ctx, agent: agentFrom(plainMessages), selection, kind: 'final', config })
  assert.ok(!observed.options.messages[0].content[0].text.includes(WORKSPACE_COMPLIANCE_CLAUSE))
})

test('final review with only user-global instructions does not audit the project root', async () => {
  const { ctx, observed } = fakeContext('NO_CONCERNS')
  await executeAdvisorReview({ ctx, agent: agentFrom(userGlobalOnly), selection, kind: 'final', config })
  assert.ok(!observed.options.messages[0].content[0].text.includes(WORKSPACE_COMPLIANCE_CLAUSE))
})

test('a reduced final snapshot retains AGENTS.md but cannot earn a clean NO_CONCERNS', async () => {
  const messages = [...withRootAgents]
  for (let index = 0; index < 60; index += 1) {
    messages.push({ role: 'assistant', source: { kind: 'model' }, content: [{ type: 'text', text: `step-${index} ` + 'x'.repeat(400) }] })
  }
  const { ctx, observed } = fakeContext('NO_CONCERNS')
  const result = await executeAdvisorReview({
    ctx, agent: agentFrom(messages), selection, kind: 'final',
    config: { ...config, maxSnapshotChars: 3000 },
  })
  assert.ok(observed.options.messages[0].content[0].text.includes(WORKSPACE_COMPLIANCE_CLAUSE))
  assert.ok(!observed.options.messages[0].content[0].text.includes(WORKSPACE_COMPLIANCE_UNAVAILABLE_CLAUSE))
  assert.equal(result.incomplete, true)
  assert.equal(result.noConcerns, false)
})