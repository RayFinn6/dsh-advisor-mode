import test from 'node:test'
import assert from 'node:assert/strict'
import AdvisorModeService from '../index.js'
import { Service } from '@deepseek-ai/cordis'

function config() {
  return {
    provider: '', model: '', reasoningEffort: '', mode: 'on-demand', reviewEverySteps: 10,
    maxOutputTokens: 4096, timeoutMs: 300000, maxSnapshotChars: 60000,
  }
}

test('host state endpoint returns disabled defaults for a live DSH session', async () => {
  const warnings = []
  const agent = { session: { header: { origin: undefined } } }
  const ctx = {
    reflect: { provide: () => {} },
    agents: { get: id => id === 'session-1' ? agent : undefined },
    llm: { resolveModelInfo: async () => { throw new Error('disabled selection must not resolve') } },
    logger: { warn: message => { warnings.push(message) } },
  }
  const service = new AdvisorModeService(ctx, config())
  service.domain = { table: () => ({ get: () => undefined, entries: () => [][Symbol.iterator]() }) }
  service.progress = { stateOf: () => ({ steps: 0, turns: 0 }) }
  const response = await service.handle(new Request('https://host.local/api/advisor-mode/state', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: 'session-1' }),
  }), 'state')
  const body = await response.json()
  assert.equal(body.ok, true, JSON.stringify(body))
  assert.equal(body.selection.provider, '')
  assert.equal(body.selection.model, '')
  assert.equal(body.selection.reviewEverySteps, 10)
  assert.equal(body.isHome, true)
  assert.deepEqual(warnings, [])
})

test('inbox admission interrupts an in-flight review before the next model step', async () => {
  const listeners = new Map()
  const table = { get: () => undefined, put: async () => {}, delete: async () => {}, entries: () => [][Symbol.iterator](), deleteMany: async () => 0 }
  const ctx = {
    reflect: { provide: () => {} },
    agents: { get: () => undefined, list: () => [] },
    llm: {},
    tools: { register: () => () => {}, get: () => undefined },
    systemPrompt: { section: () => () => {} },
    sessionProjections: { register: async () => ({ stateOf: () => ({ steps: 0, turns: 0 }) }) },
    storageDomain: { open: async () => ({ table: () => table, close: async () => {} }) },
    configEditor: {},
    connection: { fetch: { register: () => () => {} } },
    logger: { warn: () => {} },
    effect: callback => { callback(); return () => {} },
    on: (name, listener) => { listeners.set(name, listener) },
    fiber: {},
  }
  const service = new AdvisorModeService(ctx, config())
  await service[Service.init]()
  const controller = new AbortController()
  service.reviewControllers.set('session-1', controller)
  listeners.get('agent/inbox/inserted')({
    agent: { id: 'session-1' }, message: { source: { kind: 'user' } },
  })
  assert.equal(controller.signal.aborted, true)
  assert.match(controller.signal.reason.message, /interrupted by a new user message/u)
})

test('capability lookup reads model metadata without persisting a selection', async () => {
  let writes = 0
  const table = { get: () => undefined, put: async () => { writes += 1 }, delete: async () => {}, entries: () => [][Symbol.iterator]() }
  const ctx = {
    reflect: { provide: () => {} },
    agents: { get: () => undefined },
    llm: { resolveModelInfo: async (provider, model) => ({
      provider, id: model, name: model, context: { contextWindow: 333333 },
    }) },
    logger: { warn: () => {} },
  }
  const service = new AdvisorModeService(ctx, config())
  service.domain = { table: () => table }
  const response = await service.handle(new Request('https://host.local/api/advisor-mode/capabilities', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 'session-1', provider: 'custom', model: 'configured-model' }),
  }), 'capabilities')
  const body = await response.json()
  assert.equal(body.ok, true)
  assert.equal(body.capabilities.contextWindow, 333333)
  assert.equal(writes, 0)
})

test('host state reports an invalid session id without hanging', async () => {
  const ctx = { reflect: { provide: () => {} }, agents: { get: () => undefined }, llm: {}, logger: { warn: () => {} } }
  const service = new AdvisorModeService(ctx, config())
  const response = await service.handle(new Request('https://host.local/api/advisor-mode/state', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: 'bad/id' }),
  }), 'state')
  const body = await response.json()
  assert.equal(body.ok, false)
  assert.match(body.error, /valid sessionId/u)
})
