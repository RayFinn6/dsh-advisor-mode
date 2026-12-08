import test from 'node:test'
import assert from 'node:assert/strict'
import { baseConfig, fakeAgent, makeService, textMessages } from './helpers.js'

const ROUTE = { provider: 'custom-route', model: 'custom-model' }

test('init materializes a per-session record from defaults for live agents', async () => {
  const agent = fakeAgent('s1', { messages: textMessages() })
  const h = await makeService({ agents: [agent], config: baseConfig({ ...ROUTE, mode: 'proactive', reviewEverySteps: 7 }) })
  const record = h.records.get('s1')
  assert.equal(record.provider, 'custom-route')
  assert.equal(record.mode, 'proactive')
  assert.equal(record.reviewEverySteps, 7)
  assert.equal(record.customized, false)
})

test('running status carries live partial output for the transcript row', async () => {
  let release
  const gate = new Promise(resolve => { release = resolve })
  const agent = fakeAgent('s1', { messages: textMessages() })
  const h = await makeService({
    agents: [agent],
    config: baseConfig(ROUTE),
    llmStream: async function* () {
      yield { type: 'reasoning-delta', index: 0, text: 'weighing ' }
      yield { type: 'text-delta', index: 1, text: 'Check tests.' }
      await gate
      yield { type: 'finish', reason: { kind: 'stop' } }
    },
  })
  const pending = h.service.review(agent, 'on-demand')
  const deadline = Date.now() + 2000
  let running
  while (Date.now() < deadline) {
    running = h.service.latestStatus('s1')
    if (running?.state === 'running' && running.text === 'Check tests.') break
    await new Promise(resolve => setTimeout(resolve, 5))
  }
  assert.equal(running?.state, 'running')
  assert.equal(running.text, 'Check tests.')
  assert.equal(running.thinking, 'weighing ')
  release()
  const result = await pending
  assert.equal(result.text, 'Check tests.')
  assert.equal(h.service.latestStatus('s1').state, 'success')
})

test('init waits out an already-open domain during hot replacement', async () => {
  const agent = fakeAgent('s1', { messages: textMessages() })
  const h = await makeService({ agents: [agent], config: baseConfig(ROUTE), domainOpenFailures: 3 })
  assert.equal(h.records.get('s1').provider, 'custom-route')
  assert.deepEqual(h.warnings, [])
})

test('request route archives per call so each row shows its own request', async () => {
  const agent = fakeAgent('s1', { messages: textMessages() })
  const h = await makeService({ agents: [agent], config: baseConfig(ROUTE) })
  const before = await h.post('request', { sessionId: 's1', callId: 'call-1' })
  assert.equal(before.ok, true)
  assert.equal(before.request, null)
  await h.service.review(agent, 'on-demand', undefined, 'call-1')
  const marked = fakeAgent('s1', {
    messages: [...textMessages(), { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'SECOND-CONTEXT-MARKER' }] }],
  })
  await h.service.review(marked, 'on-demand', undefined, 'call-2')
  const first = await h.post('request', { sessionId: 's1', callId: 'call-1' })
  const second = await h.post('request', { sessionId: 's1', callId: 'call-2' })
  const sessionOnly = await h.post('request', { sessionId: 's1' })
  assert.equal(first.request.state, 'success')
  assert.equal(second.request.state, 'success')
  assert.match(first.request.system, /read-only advisor/u)
  assert.match(first.request.instruction, /explicitly consulted/u)
  assert.equal(first.request.snapshot.totalMessages, 3)
  assert.equal(first.request.usageIn, 10)
  assert.equal(first.request.usageOut, 20)
  assert.equal(typeof first.request.durationMs, 'number')
  assert.equal(first.request.snapshot.preview.includes('SECOND-CONTEXT-MARKER'), false)
  assert.equal(second.request.snapshot.preview.includes('SECOND-CONTEXT-MARKER'), true)
  assert.equal(sessionOnly.request, null)
  // Archive keys become filenames: no Windows-illegal colon inside the key.
  const requestKeys = [...h.records.keys()].filter(k => k.startsWith('requests:'))
  assert.equal(requestKeys.length > 0, true)
  assert.equal(requestKeys.every(k => !k.slice('requests:'.length).includes(':')), true)
})

test('legacy bare-callId archives never cross sessions', async () => {
  const agent = fakeAgent('s1', { messages: textMessages() })
  const h = await makeService({ agents: [agent], config: baseConfig(ROUTE) })
  h.records.set('requests:shared-call', { sessionId: 's2', callId: 'shared-call', state: 'success' })
  const cross = await h.post('request', { sessionId: 's1', callId: 'shared-call' })
  assert.equal(cross.ok, true)
  assert.equal(cross.request, null)
  const own = await h.post('request', { sessionId: 's2', callId: 'shared-call' })
  assert.equal(own.request.sessionId, 's2')
})

test('same callId in two sessions never cross-reads archives', async () => {
  const a1 = fakeAgent('s1', { messages: textMessages() })
  const a2 = fakeAgent('s2', { messages: [...textMessages(), { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'OTHER-SESSION' }] }] })
  const h = await makeService({ agents: [a1, a2], config: baseConfig(ROUTE) })
  await h.service.review(a1, 'on-demand', undefined, 'shared-call')
  await h.service.review(a2, 'on-demand', undefined, 'shared-call')
  const r1 = await h.post('request', { sessionId: 's1', callId: 'shared-call' })
  const r2 = await h.post('request', { sessionId: 's2', callId: 'shared-call' })
  assert.equal(r1.request.sessionId, 's1')
  assert.equal(r2.request.sessionId, 's2')
  assert.equal(r1.request.snapshot.preview.includes('OTHER-SESSION'), false)
  assert.equal(r2.request.snapshot.preview.includes('OTHER-SESSION'), true)
})

test('request archives survive a plugin restart bound to the session', async () => {
  const agent = fakeAgent('s1', { messages: textMessages() })
  const h = await makeService({ agents: [agent], config: baseConfig(ROUTE) })
  await h.service.review(agent, 'on-demand', undefined, 'call-1')
  const restarted = await makeService({ records: h.records, config: baseConfig(ROUTE) })
  const after = await restarted.post('request', { sessionId: 's1', callId: 'call-1' })
  assert.equal(after.ok, true)
  assert.equal(after.request.state, 'success')
  assert.equal(after.request.sessionId, 's1')
  assert.equal(after.request.callId, 'call-1')
  assert.match(after.request.system, /read-only advisor/u)
  assert.equal(after.request.snapshot.preview.length > 0, true)
})

test('saving a draft on a non-home session persists only the session record', async () => {
  const agent = fakeAgent('s1', { messages: textMessages() })
  const h = await makeService({ agents: [agent], progress: { s1: { steps: 3, turns: 1 } } })
  const result = await h.post('select', { sessionId: 's1', patch: { ...ROUTE, reasoningEffort: 'high' } })
  assert.equal(result.ok, true)
  assert.equal(h.records.get('s1').customized, true)
  assert.equal(h.records.get('s1').reasoningEffort, 'high')
  assert.equal(h.configEdits.length, 0)
  assert.equal(result.isHome, false)
})

test('saving on the blank home session also writes the new-session default', async () => {
  const agent = fakeAgent('s1', { messages: textMessages() })
  const h = await makeService({ agents: [agent], progress: { s1: { steps: 0, turns: 0 } } })
  const result = await h.post('select', { sessionId: 's1', patch: ROUTE })
  assert.equal(result.ok, true)
  assert.equal(result.isHome, true)
  assert.equal(h.configEdits.length, 1)
  assert.equal(h.getDefaults().model, 'custom-model')
})

test('an unsupported reasoning effort rejects the save without writing', async () => {
  const agent = fakeAgent('s1', { messages: textMessages() })
  const h = await makeService({ agents: [agent], progress: { s1: { steps: 1, turns: 1 } } })
  const before = h.writes.length
  const result = await h.post('select', { sessionId: 's1', patch: { ...ROUTE, reasoningEffort: 'ultra' } })
  assert.equal(result.ok, false)
  assert.match(result.error, /does not support reasoning effort/u)
  assert.equal(h.writes.length, before)
})

test('concurrent saves serialize and merge disjoint fields', async () => {
  const agent = fakeAgent('s1', { messages: textMessages() })
  const h = await makeService({ agents: [agent], progress: { s1: { steps: 1, turns: 1 } }, config: baseConfig(ROUTE) })
  const [a, b] = await Promise.all([
    h.post('select', { sessionId: 's1', patch: { mode: 'proactive' } }),
    h.post('select', { sessionId: 's1', patch: { reviewEverySteps: 5 } }),
  ])
  assert.equal(a.ok, true)
  assert.equal(b.ok, true)
  const record = h.records.get('s1')
  assert.equal(record.mode, 'proactive')
  assert.equal(record.reviewEverySteps, 5)
})

test('a rejected home default save rolls the session record back', async () => {
  const agent = fakeAgent('s1', { messages: textMessages() })
  const h = await makeService({
    agents: [agent], progress: { s1: { steps: 0, turns: 0 } },
    config: baseConfig(ROUTE), configEditFails: true,
  })
  const previous = h.records.get('s1')
  const result = await h.post('select', { sessionId: 's1', patch: { mode: 'proactive' } })
  assert.equal(result.ok, false)
  assert.match(result.error, /rolled back/u)
  assert.deepEqual(h.records.get('s1'), previous)
})

test('capability lookup never writes session or default configuration', async () => {
  const agent = fakeAgent('s1', { messages: textMessages() })
  const h = await makeService({ agents: [agent] })
  const writesBefore = h.writes.length
  const result = await h.post('capabilities', { sessionId: 's1', ...ROUTE })
  assert.equal(result.ok, true)
  assert.equal(result.capabilities.contextWindow, 200000)
  assert.equal(h.writes.length, writesBefore)
  assert.equal(h.configEdits.length, 0)
})

test('default save accepts an explicit draft without touching the session record', async () => {
  const agent = fakeAgent('s1', { messages: textMessages() })
  const h = await makeService({ agents: [agent], progress: { s1: { steps: 2, turns: 1 } } })
  const writesBefore = h.writes.length
  const result = await h.post('default', { sessionId: 's1', selection: { ...ROUTE, mode: 'proactive', reviewEverySteps: 4, reasoningEffort: '' } })
  assert.equal(result.ok, true)
  assert.equal(h.getDefaults().reviewEverySteps, 4)
  assert.equal(h.writes.length, writesBefore)
})

test('proactive mode reviews every N steps and injects actionable advice once', async () => {
  const agent = fakeAgent('s1', { messages: textMessages() })
  const progress = { s1: { steps: 0, turns: 1 } }
  const h = await makeService({ agents: [agent], progress, config: baseConfig({ ...ROUTE, mode: 'proactive', reviewEverySteps: 2 }) })
  for (let step = 1; step <= 4; step += 1) {
    progress.s1.steps = step
    h.emit('session/event', [agent.session, { type: 'step/end', data: { turn: 1, step } }])
    await new Promise(resolve => { setImmediate(resolve) })
  }
  await new Promise(resolve => { setTimeout(resolve, 20) })
  assert.equal(h.llmCalls.length, 2)
  assert.equal(agent.calls.inject.length, 2)
  assert.match(agent.calls.inject[0].content[0].text, /periodic review found issues/u)
})

test('NO_CONCERNS periodic results stay silent and duplicate steps are deduped', async () => {
  const agent = fakeAgent('s1', { messages: textMessages() })
  const progress = { s1: { steps: 0, turns: 1 } }
  const h = await makeService({ agents: [agent], progress, llmBehavior: 'no-concerns', config: baseConfig({ ...ROUTE, mode: 'proactive', reviewEverySteps: 1 }) })
  progress.s1.steps = 1
  h.emit('session/event', [agent.session, { type: 'step/end', data: {} }])
  h.emit('session/event', [agent.session, { type: 'step/end', data: {} }])
  await new Promise(resolve => { setTimeout(resolve, 20) })
  assert.equal(h.llmCalls.length, 1)
  assert.equal(agent.calls.inject.length, 0)
})

test('on-demand mode never triggers periodic reviews', async () => {
  const agent = fakeAgent('s1', { messages: textMessages() })
  const progress = { s1: { steps: 0, turns: 1 } }
  const h = await makeService({ agents: [agent], progress, config: baseConfig({ ...ROUTE, mode: 'on-demand', reviewEverySteps: 1 }) })
  progress.s1.steps = 1
  h.emit('session/event', [agent.session, { type: 'step/end', data: {} }])
  await new Promise(resolve => { setTimeout(resolve, 20) })
  assert.equal(h.llmCalls.length, 0)
})

test('final review steers the agent before delivery and dedupes an unchanged cut', async () => {
  const agent = fakeAgent('s1', { messages: textMessages(), seq: 9 })
  const h = await makeService({ agents: [agent], config: baseConfig({ ...ROUTE, mode: 'proactive' }) })
  await h.emit('agent/turn-stopping', { agent, signal: new AbortController().signal })
  assert.equal(h.llmCalls.length, 1)
  assert.equal(agent.calls.steer.length, 1)
  assert.match(agent.calls.steer[0].content[0].text, /final review found issues/u)
  await h.emit('agent/turn-stopping', { agent, signal: new AbortController().signal })
  assert.equal(h.llmCalls.length, 1)
  agent.session.seq = 10
  await h.emit('agent/turn-stopping', { agent, signal: new AbortController().signal })
  assert.equal(h.llmCalls.length, 2)
})

test('a failing final review logs and releases the turn instead of trapping it', async () => {
  const agent = fakeAgent('s1', { messages: textMessages() })
  const h = await makeService({ agents: [agent], llmBehavior: 'error', config: baseConfig({ ...ROUTE, mode: 'proactive' }) })
  await h.emit('agent/turn-stopping', { agent, signal: new AbortController().signal })
  assert.equal(agent.calls.steer.length, 1)
  assert.match(agent.calls.steer[0].content[0].text, /not advisor-certified/u)
})

test('a new human inbox message aborts an in-flight review immediately', async () => {
  const agent = fakeAgent('s1', { messages: textMessages() })
  const h = await makeService({ agents: [agent], llmBehavior: 'hang', config: baseConfig({ ...ROUTE, mode: 'proactive' }) })
  const stopping = h.emit('agent/turn-stopping', { agent, signal: new AbortController().signal })
  await new Promise(resolve => { setImmediate(resolve) })
  h.emit('agent/inbox/inserted', { agent, message: { source: { kind: 'user' } } })
  await stopping
  assert.ok(h.warnings.some(message => /interrupted by a new user message/u.test(message)))
  assert.equal(agent.calls.steer.length, 0)
})

test('the advisor tool is gated by mode, enablement, and subagent origin', async () => {
  const main = fakeAgent('s1', { messages: textMessages() })
  const child = fakeAgent('s2', { origin: 'subagent', messages: textMessages() })
  const h = await makeService({ agents: [main, child], config: baseConfig({ ...ROUTE, mode: 'on-demand' }) })
  const { options } = h.tools.get('advisor')
  assert.equal(options.when({ agent: main }), true)
  assert.equal(options.when({ agent: child }), false)
  await h.post('select', { sessionId: 's1', patch: { mode: 'proactive' } })
  assert.equal(options.when({ agent: main }), false)
  await h.post('select', { sessionId: 's1', patch: { provider: '', model: '', reasoningEffort: '' } })
  assert.equal(options.when({ agent: main }), false)
})

test('the on-demand prompt section appears only while the tool is visible', async () => {
  const agent = fakeAgent('s1', { messages: textMessages() })
  const h = await makeService({ agents: [agent], config: baseConfig({ ...ROUTE, mode: 'on-demand' }) })
  const section = h.sections.get('advisor:on-demand')
  const context = { agent, scope: undefined, toolSet: undefined }
  assert.match(section.text(context), /no-argument call remains valid/u)
  await h.post('select', { sessionId: 's1', patch: { mode: 'proactive' } })
  assert.equal(section.text(context), '')
})

test('executing advisor() returns read-only advice with no tool schemas in the request', async () => {
  const agent = fakeAgent('s1', { messages: textMessages() })
  const h = await makeService({ agents: [agent], config: baseConfig({ ...ROUTE, mode: 'on-demand' }) })
  const { definition } = h.tools.get('advisor')
  const value = await definition.execute({}, { agent, signal: new AbortController().signal })
  assert.match(value.text, /Check the original requirement/u)
  assert.equal(typeof value.thinking, 'string')
  assert.deepEqual(definition.output.render({}, value), [{ type: 'text', text: value.text }])
  assert.deepEqual(definition.output.presentationMeta({}, value), { thinking: value.thinking })
  assert.equal(h.llmCalls.at(-1).options.tools, undefined)
  assert.equal(h.llmCalls.at(-1).options.purpose, 'advisor')
})

test('registered routes cover exactly the documented surface', async () => {
  const h = await makeService({})
  assert.deepEqual([...h.routes.keys()].sort(), [
    '/api/advisor-mode/cancel',
    '/api/advisor-mode/capabilities',
    '/api/advisor-mode/default',
    '/api/advisor-mode/request',
    '/api/advisor-mode/retry',
    '/api/advisor-mode/select',
    '/api/advisor-mode/state',
    '/api/advisor-mode/status',
  ])
})
