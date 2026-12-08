import test from 'node:test'
import assert from 'node:assert/strict'
import { executeAdvisorReview } from '../lib/review.js'
import { baseConfig, fakeAgent, textMessages } from './helpers.js'

const selection = { provider: 'p', model: 'm', reasoningEffort: 'high', mode: 'on-demand', reviewEverySteps: 10 }

function ctxWith(streamFactory, info = { context: { contextWindow: 100000 }, reasoning: { efforts: [{ id: 'high', name: 'High' }] }, inputModalities: ['text'] }) {
  const seen = {}
  return {
    seen,
    llm: {
      resolveModelInfo: async (provider, model, signal) => { seen.resolveSignal = signal; return { provider, id: model, name: model, ...info } },
      prepareCall: async (config, signal) => {
        seen.prepareSignal = signal
        seen.config = config
        return { config: { ...config }, stream: options => { seen.options = options; return streamFactory(options, signal) } }
      },
    },
  }
}

async function* chunks(text, finish = { kind: 'stop' }, extra = []) {
  yield { type: 'text-delta', index: 0, text }
  yield* extra
  yield { type: 'finish', reason: finish }
}

test('metadata resolution shares the review deadline', async () => {
  const ctx = ctxWith(() => chunks('unused'))
  ctx.llm.resolveModelInfo = (_p, _m, signal) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => { reject(signal.reason) }, { once: true })
  })
  // AbortSignal.timeout() is unref'd: keep the test event loop alive while the
  // fake lookup waits for the deadline, or the runner cancels the test.
  const keepAlive = setTimeout(() => {}, 5000)
  try {
    await assert.rejects(executeAdvisorReview({
      ctx, agent: fakeAgent('s', { messages: textMessages() }), selection, config: baseConfig({ timeoutMs: 15 }), kind: 'final',
    }), /exceeded 15 ms/u)
  } finally {
    clearTimeout(keepAlive)
  }
})

test('a hanging stream is cut by the same deadline', async () => {
  const ctx = ctxWith((_options, signal) => (async function* () {
    await new Promise((_, reject) => {
      if (signal.aborted) reject(signal.reason)
      else signal.addEventListener('abort', () => { reject(signal.reason) }, { once: true })
    })
  })())
  const keepAlive = setTimeout(() => {}, 5000)
  try {
    await assert.rejects(executeAdvisorReview({
      ctx, agent: fakeAgent('s', { messages: textMessages() }), selection, config: baseConfig({ timeoutMs: 15 }), kind: 'progress',
    }), /exceeded 15 ms/u)
  } finally {
    clearTimeout(keepAlive)
  }
})

test('caller cancellation propagates and is not reported as a timeout', async () => {
  const controller = new AbortController()
  const ctx = ctxWith((_options, signal) => (async function* () {
    await new Promise((_, reject) => {
      if (signal.aborted) reject(signal.reason)
      else signal.addEventListener('abort', () => { reject(signal.reason) }, { once: true })
    })
  })())
  const pending = executeAdvisorReview({
    ctx, agent: fakeAgent('s', { messages: textMessages() }), selection, config: baseConfig(), kind: 'final', signal: controller.signal,
  })
  controller.abort(new Error('user moved on'))
  await assert.rejects(pending, /user moved on/u)
})

test('tool-call, empty, and text-less max-tokens outputs are explicit failures', async () => {
  const agent = fakeAgent('s', { messages: textMessages() })
  const cases = [
    [() => chunks('   ', { kind: 'max-tokens' }), /output-token limit/u],
    [() => (async function* () {
      yield { type: 'block-start', index: 0, blockType: 'tool-call' }
      yield { type: 'tool-call-delta', index: 0, id: 'c1', name: 'pwsh', argumentsDelta: '{}' }
      yield { type: 'block-end', index: 0, block: { type: 'tool-call', id: 'c1', name: 'pwsh', arguments: '{}' } }
      yield { type: 'finish', reason: { kind: 'stop' } }
    })(), /unexpectedly requested a tool/u],
    [() => chunks('   '), /returned no text/u],
    [() => chunks('x', { kind: 'error', failure: { message: 'rate limited', code: 'RATE_LIMIT' } }), /rate limited/u],
  ]
  for (const [factory, pattern] of cases) {
    await assert.rejects(executeAdvisorReview({
      ctx: ctxWith(factory), agent, selection, config: baseConfig(), kind: 'on-demand',
    }), pattern)
  }
})

test('onText reports accumulated advice and thinking while streaming', async () => {
  const seen = []
  const ctx = ctxWith(() => (async function* () {
    yield { type: 'reasoning-delta', index: 0, text: 'think ' }
    yield { type: 'text-delta', index: 1, text: 'Check ' }
    yield { type: 'text-delta', index: 1, text: 'tests.' }
    yield { type: 'finish', reason: { kind: 'stop' } }
  })())
  await executeAdvisorReview({
    ctx, agent: fakeAgent('s', { messages: textMessages() }), selection, config: baseConfig(), kind: 'on-demand',
    onText: (text, thinking) => { seen.push([text, thinking]) },
  })
  assert.deepEqual(seen, [['', 'think '], ['Check ', 'think '], ['Check tests.', 'think ']])
})

test('reasoning blocks surface as result thinking for the transcript', async () => {
  const ctx = ctxWith(() => (async function* () {
    yield { type: 'reasoning-delta', index: 0, text: 'weigh evidence' }
    yield { type: 'text-delta', index: 1, text: 'advice' }
    yield { type: 'finish', reason: { kind: 'stop' } }
  })())
  const result = await executeAdvisorReview({
    ctx, agent: fakeAgent('s', { messages: textMessages() }), selection, config: baseConfig(), kind: 'on-demand',
  })
  assert.equal(result.thinking, 'weigh evidence')
  assert.equal(result.text, 'advice')
})

test('request archive exposes prompts and a bounded snapshot preview', async () => {
  const messages = textMessages()
  messages.push({ role: 'assistant', source: { kind: 'model' }, content: [{ type: 'text', text: 'x'.repeat(200000) }] })
  let archived
  const ctx = ctxWith(() => chunks('advice'), {
    context: { contextWindow: 1000000 },
    reasoning: { efforts: [{ id: 'high', name: 'High' }] },
    inputModalities: ['text'],
  })
  const result = await executeAdvisorReview({
    ctx, agent: fakeAgent('s', { messages }), selection, config: baseConfig({ maxSnapshotChars: 250000, maxMessageChars: 0, archivePreviewChars: 120000 }), kind: 'on-demand',
    onRequest: request => { archived = request },
  })
  assert.match(archived.system, /read-only advisor/u)
  assert.match(archived.instruction, /explicitly consulted/u)
  assert.equal(archived.maxTokens, 4096)
  assert.equal(archived.snapshot.truncated, false)
  assert.equal(archived.snapshot.chars > 120000, true)
  assert.equal(archived.snapshot.preview.length, 120000)
  assert.equal(archived.snapshot.previewTruncated, true)
  assert.equal(result.text, 'advice')
})

test('max-tokens salvages partial advice with an explicit notice', async () => {
  const agent = fakeAgent('s', { messages: textMessages() })
  const ctx = ctxWith(() => chunks('Check the original requirement.', { kind: 'max-tokens' }, [
    { type: 'usage', usage: { inputTokens: 7, outputTokens: 4096 } },
  ]))
  const result = await executeAdvisorReview({
    ctx, agent, selection, config: baseConfig(), kind: 'on-demand',
  })
  assert.match(result.text, /Check the original requirement\./u)
  assert.match(result.text, /4096-token output limit/u)
  assert.match(result.text, /advice above is partial/u)
  assert.equal(result.noConcerns, false)
  assert.deepEqual(result.usage, { inputTokens: 7, outputTokens: 4096 })
})

test('a cut stream never earns a clean NO_CONCERNS verdict', async () => {
  const agent = fakeAgent('s', { messages: textMessages() })
  for (const kind of ['progress', 'final']) {
    const result = await executeAdvisorReview({
      ctx: ctxWith(() => chunks('NO_CONCERNS', { kind: 'max-tokens' })), agent, selection, config: baseConfig(), kind,
    })
    assert.equal(result.noConcerns, false)
    assert.match(result.text, /output limit/u)
  }
})

test('max-tokens drops unsafe tool calls and keeps the output-limit notice', async () => {
  const agent = fakeAgent('s', { messages: textMessages() })
  const long = Array.from({ length: 400 }, (_, i) => `word${i}`).join(' ')
  const ctx = ctxWith(() => (async function* () {
    yield { type: 'text-delta', index: 0, text: long }
    yield { type: 'block-start', index: 1, blockType: 'tool-call' }
    yield { type: 'tool-call-delta', index: 1, id: 'c1', name: 'pwsh', argumentsDelta: '{}' }
    yield { type: 'finish', reason: { kind: 'max-tokens' } }
  })())
  const result = await executeAdvisorReview({
    ctx, agent, selection, config: baseConfig(), kind: 'on-demand',
  })
  assert.equal(result.text.startsWith(long), true)
  assert.equal(/truncated to 300 words/u.test(result.text), false)
  assert.match(result.text, /output limit/u)
  assert.equal(/pwsh/u.test(result.text), false)
})

test('long advice is preserved in full and usage is attributed to the advisor route', async () => {
  const long = Array.from({ length: 400 }, (_, i) => `word${i}`).join(' ')
  const ctx = ctxWith(() => chunks(long, { kind: 'stop' }, [{ type: 'usage', usage: { inputTokens: 111, outputTokens: 222 } }]))
  const result = await executeAdvisorReview({
    ctx, agent: fakeAgent('s', { messages: textMessages() }), selection, config: baseConfig(), kind: 'on-demand',
  })
  assert.equal(result.text, long) // no word-count truncation
  assert.equal(/truncated to 300 words/u.test(result.text), false)
  assert.deepEqual(result.usage, { inputTokens: 111, outputTokens: 222 })
  assert.equal(result.provider, 'p')
  assert.equal(result.model, 'm')
  assert.equal(result.reasoningEffort, 'high')
})

test('NO_CONCERNS is honored only for runtime reviews, not explicit consultation', async () => {
  const agent = fakeAgent('s', { messages: textMessages() })
  for (const kind of ['progress', 'final']) {
    const result = await executeAdvisorReview({ ctx: ctxWith(() => chunks('NO_CONCERNS')), agent, selection, config: baseConfig(), kind })
    assert.equal(result.noConcerns, true)
  }
  const consulted = await executeAdvisorReview({ ctx: ctxWith(() => chunks('NO_CONCERNS')), agent, selection, config: baseConfig(), kind: 'on-demand' })
  assert.equal(consulted.noConcerns, false)
})

test('truncated snapshots are labelled inside the advisor prompt', async () => {
  const messages = textMessages()
  messages.push({ role: 'assistant', source: { kind: 'model' }, content: [{ type: 'text', text: 'x'.repeat(50000) }] })
  const ctx = ctxWith(() => chunks('advice'))
  const result = await executeAdvisorReview({
    ctx, agent: fakeAgent('s', { messages }), selection, config: baseConfig({ maxSnapshotChars: 4000 }), kind: 'final',
  })
  assert.equal(result.truncated, true)
  assert.match(ctx.seen.options.messages[0].content[0].text, /explicitly reduced/u)
  assert.match(ctx.seen.options.messages[0].content[0].text, /explicitly omitted/u)
})

test('images ride along only for image-capable routes', async () => {
  const image = { type: 'image', attachment: { id: 'i1', name: 'shot.png', width: 10, height: 10 } }
  const messages = [...textMessages(), { role: 'user', source: { kind: 'user' }, content: [image] }]
  const agent = fakeAgent('s', { messages })
  const textOnly = ctxWith(() => chunks('advice'))
  await executeAdvisorReview({ ctx: textOnly, agent, selection, config: baseConfig(), kind: 'on-demand' })
  assert.equal(textOnly.seen.options.messages[0].content.length, 1)
  const vision = ctxWith(() => chunks('advice'), { context: { contextWindow: 100000 }, reasoning: { efforts: [{ id: 'high', name: 'High' }] }, inputModalities: ['text', 'image'] })
  await executeAdvisorReview({ ctx: vision, agent, selection, config: baseConfig(), kind: 'on-demand' })
  assert.equal(vision.seen.options.messages[0].content.length, 2)
})
