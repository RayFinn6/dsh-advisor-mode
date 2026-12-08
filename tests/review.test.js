import test from 'node:test'
import assert from 'node:assert/strict'
import { applySelectionPatch, inspectSelection, normalizeSelection } from '../lib/config.js'
import { executeAdvisorReview } from '../lib/review.js'

function modelInfo(overrides = {}) {
  return {
    provider: 'custom-route',
    id: 'custom-model',
    name: 'Custom model',
    context: { contextWindow: 777777 },
    reasoning: { efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }], defaultEffort: 'low' },
    inputModalities: ['text'],
    ...overrides,
  }
}

function fakeAgent(images = []) {
  return {
    session: {
      id: 'main-session',
      deriveMessages: () => [
        { role: 'system', source: { kind: 'system-prompt' }, content: [{ type: 'text', text: 'system framing' }] },
        { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'original request' }, ...images] },
        { role: 'tool', source: { kind: 'tool' }, content: [{ type: 'text', text: 'tool result evidence' }] },
      ],
    },
  }
}

function fakeContext(answer, info = modelInfo()) {
  const observed = { inspect: [], prepare: [], options: undefined }
  const ctx = {
    llm: {
      resolveModelInfo: async (provider, model) => {
        observed.inspect.push({ provider, model })
        return info
      },
      prepareCall: async (config) => {
        observed.prepare.push(config)
        return {
          config: { ...config },
          stream: async function* (options) {
            observed.options = options
            yield { type: 'text-delta', index: 0, text: answer }
            yield { type: 'usage', usage: { inputTokens: 123, outputTokens: 45 } }
            yield { type: 'finish', reason: { kind: 'stop' } }
          },
        }
      },
    },
  }
  return { ctx, observed }
}

const selection = normalizeSelection({
  provider: 'custom-route', model: 'custom-model', reasoningEffort: 'high', mode: 'on-demand', reviewEverySteps: 10,
})

test('selection accepts arbitrary provider/model and patches only known fields', () => {
  assert.equal(selection.provider, 'custom-route')
  assert.equal(selection.model, 'custom-model')
  assert.equal(applySelectionPatch(selection, { mode: 'proactive' }).mode, 'proactive')
  assert.throws(() => applySelectionPatch(selection, { contextWindow: 400000 }), /unknown selection field/u)
  assert.throws(() => normalizeSelection({ ...selection, model: '' }), /selected together/u)
})

test('model inspection uses configured context and validates live reasoning selection', async () => {
  const { ctx } = fakeContext('unused')
  const inspected = await inspectSelection(ctx, selection)
  assert.equal(inspected.capabilities.contextWindow, 777777)
  assert.equal(inspected.maxSnapshotChars, 250000)
  assert.deepEqual(inspected.capabilities.reasoning.efforts.map(effort => effort.id), ['low', 'high'])
  await assert.rejects(inspectSelection(ctx, { ...selection, reasoningEffort: 'extreme' }), /does not support/u)
})

test('advisor request is tool-less, provider-neutral, and separately metered', async () => {
  const { ctx, observed } = fakeContext('Check the original requirement.\nRun the focused tests.')
  const result = await executeAdvisorReview({
    ctx, agent: fakeAgent(), selection, kind: 'on-demand',
    config: { maxSnapshotChars: 3000000, maxOutputTokens: 4096, timeoutMs: 300000 },
  })
  assert.match(result.text, /Check the original requirement/u)
  assert.equal(result.truncated, false)
  assert.deepEqual(result.usage, { inputTokens: 123, outputTokens: 45 })
  assert.equal(result.provider, 'custom-route')
  assert.equal(result.model, 'custom-model')
  assert.equal(result.reasoningEffort, 'high')
  assert.equal(observed.options.tools, undefined)
  assert.equal(observed.options.sessionId, 'main-session')
  assert.equal(observed.options.purpose, 'advisor')
  assert.match(observed.options.system, /read-only advisor/u)
  const requestText = observed.options.messages[0].content[0].text
  assert.match(requestText, /original request/u)
  assert.match(requestText, /tool result evidence/u)
  assert.match(requestText, /system framing/u)
})

test('proactive no-concerns marker stays distinct from actionable advice', async () => {
  const { ctx } = fakeContext('NO_CONCERNS')
  const result = await executeAdvisorReview({
    ctx, agent: fakeAgent(), selection, kind: 'progress',
    config: { maxSnapshotChars: 3000000, maxOutputTokens: 4096, timeoutMs: 300000 },
  })
  assert.equal(result.noConcerns, true)
  assert.equal(result.text, 'NO_CONCERNS')
})

test('deadline also covers exact-model metadata resolution', async () => {
  const { ctx } = fakeContext('unused')
  ctx.llm.resolveModelInfo = (_provider, _model, signal) => new Promise((_, reject) => {
    if (signal?.aborted) reject(signal.reason)
    else signal?.addEventListener('abort', () => { reject(signal.reason) }, { once: true })
  })
  // AbortSignal.timeout() is unref'd: without a ref'd timer the test process'
  // event loop drains while the fake lookup waits, cancelling the test.
  const keepAlive = setTimeout(() => {}, 5000)
  try {
    await assert.rejects(executeAdvisorReview({
      ctx, agent: fakeAgent(), selection, kind: 'final',
      config: { maxSnapshotChars: 3000000, maxOutputTokens: 4096, timeoutMs: 10 },
    }), /exceeded 10 ms/u)
  } finally {
    clearTimeout(keepAlive)
  }
})

test('image blocks are attached only when the exact route advertises image input', async () => {
  const image = { type: 'image', attachment: { id: 'image-1', name: 'proof.png', width: 20, height: 20 } }
  const textOnly = fakeContext('advice')
  await executeAdvisorReview({
    ctx: textOnly.ctx, agent: fakeAgent([image]), selection, kind: 'progress',
    config: { maxSnapshotChars: 3000000, maxOutputTokens: 4096, timeoutMs: 300000 },
  })
  assert.equal(textOnly.observed.options.messages[0].content.length, 1)

  const capable = fakeContext('advice', modelInfo({ inputModalities: ['text', 'image'] }))
  await executeAdvisorReview({
    ctx: capable.ctx, agent: fakeAgent([image]), selection, kind: 'progress',
    config: { maxSnapshotChars: 3000000, maxOutputTokens: 4096, timeoutMs: 300000 },
  })
  assert.equal(capable.observed.options.messages[0].content.length, 2)
  assert.equal(capable.observed.options.messages[0].content[1].attachment.id, 'image-1')
})
