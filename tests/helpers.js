/** Shared fake Host harness for Advisor Mode service-level tests. */
import { Service } from '@deepseek-ai/cordis'
import AdvisorModeService from '../index.js'

export function baseConfig(overrides = {}) {
  return {
    provider: '', model: '', reasoningEffort: '', mode: 'on-demand', reviewEverySteps: 10,
    maxOutputTokens: 4096, timeoutMs: 300000, attemptTimeoutMs: 300000, maxAttempts: 1,
    maxSnapshotChars: 60000, hardMaxSnapshotChars: 250000, maxMessageChars: 12000,
    archivePreview: true, archivePreviewChars: 30000, archiveRetentionPerSession: 20,
    finalFailurePolicy: 'warn',
    ...overrides,
  }
}

export function fakeAgent(id, { origin, messages = [], seq = 1 } = {}) {
  const calls = { inject: [], steer: [] }
  return {
    id,
    calls,
    session: {
      id,
      seq,
      header: { origin },
      deriveMessages: () => messages,
    },
    inject: message => { calls.inject.push(message) },
    steer: message => { calls.steer.push(message) },
  }
}

export function textMessages() {
  return [
    { role: 'system', source: { kind: 'system-prompt' }, content: [{ type: 'text', text: 'framing' }] },
    { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'build the feature' }] },
    { role: 'assistant', source: { kind: 'model' }, content: [{ type: 'text', text: 'working on it' }] },
  ]
}

/**
 * Build a fake Cordis context plus recording surfaces.
 * `llmBehavior` controls prepareCall streams: 'advice' | 'no-concerns' | 'error' | 'hang'.
 */
export async function makeService({
  config = baseConfig(),
  agents = [],
  progress = {},
  records = new Map(),
  domainOpenFailures = 0,
  llmBehavior = 'advice',
  llmStream = null,
  adviceText = 'Check the original requirement and run the focused tests.',
  modelInfo = { context: { contextWindow: 200000 }, reasoning: { efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }], defaultEffort: 'low' }, inputModalities: ['text'] },
  configEditFails = false,
} = {}) {
  const writes = []
  const listeners = new Map()
  const tools = new Map()
  const sections = new Map()
  const routes = new Map()
  const configEdits = []
  const warnings = []
  const disposers = []
  const llmCalls = []
  let defaults = { ...config }
  const agentById = new Map(agents.map(agent => [agent.id, agent]))

  const tableFor = name => {
    const keyOf = id => name === 'sessions' ? id : `${name}:${id}`
    return {
      get: id => records.get(keyOf(id)),
      put: async (id, value) => { writes.push({ id, value }); records.set(keyOf(id), value) },
      delete: async id => { writes.push({ id, deleted: true }); return records.delete(keyOf(id)) },
      deleteMany: async ids => {
        let count = 0
        for (const id of ids) { if (records.delete(keyOf(id))) count++; writes.push({ id, deleted: true }) }
        return count
      },
      entries: () => [...records.entries()].filter(([id]) => name === 'sessions' ? !id.includes(':') : id.startsWith(`${name}:`))
        .map(([id, value]) => [name === 'sessions' ? id : id.slice(name.length + 1), value])[Symbol.iterator](),
      keys: function () { return [...this.entries()].map(([id]) => id)[Symbol.iterator]() },
      get size() { return [...this.entries()].length },
    }
  }
  const domain = { table: name => tableFor(name), close: async () => {} }

  const ctx = {
    reflect: { provide: () => {} },
    fiber: { entry: { id: 'advisor-mode' } },
    logger: { warn: message => { warnings.push(message) }, info: () => {} },
    agents: { get: id => agentById.get(id), list: () => [...agentById.values()] },
    storageDomain: {
      open: async () => {
        if (domainOpenFailures > 0) {
          domainOpenFailures -= 1
          throw new Error('domain advisor_mode is already-open')
        }
        return domain
      },
    },
    sessionProjections: {
      register: async () => ({
        stateOf: session => progress[session.id] ?? { steps: 0, turns: 0 },
      }),
    },
    tools: {
      register: (definition, options) => { tools.set(definition.name, { definition, options }); return () => { tools.delete(definition.name) } },
      get: (name) => tools.get(name)?.definition,
    },
    systemPrompt: {
      section: (section) => { sections.set(section.name, section); return () => { sections.delete(section.name) } },
    },
    connection: { fetch: { register: route => { routes.set(route.path, route); return () => { routes.delete(route.path) } } } },
    configEditor: {
      edit: async (entry, change) => {
        if (configEditFails) throw new Error('profile layer rejects the edit')
        const next = change({ ...defaults })
        configEdits.push(next)
        defaults = { ...defaults, ...next }
      },
    },
    llm: {
      resolveModelInfo: async (provider, model) => ({ provider, id: model, name: model, ...modelInfo }),
      prepareCall: async (callConfig, signal) => {
        llmCalls.push({ callConfig, signal })
        return {
          config: { ...callConfig },
          stream: async function* (options) {
            llmCalls.at(-1).options = options
            if (llmStream !== null) {
              yield* llmStream(options, signal)
              return
            }
            if (llmBehavior === 'hang') {
              await new Promise((_, reject) => {
                if (signal?.aborted) reject(signal.reason)
                else signal?.addEventListener('abort', () => { reject(signal.reason) }, { once: true })
              })
              return
            }
            if (llmBehavior === 'error') throw new Error('provider unavailable')
            yield { type: 'text-delta', index: 0, text: llmBehavior === 'no-concerns' ? 'NO_CONCERNS' : adviceText }
            yield { type: 'usage', usage: { inputTokens: 10, outputTokens: 20 } }
            yield { type: 'finish', reason: { kind: 'stop' } }
          },
        }
      },
    },
    on: (name, listener) => { listeners.set(name, listener); return () => { listeners.delete(name) } },
    effect: (callback) => { const disposer = callback(); disposers.push(disposer); return disposer },
  }

  const service = new AdvisorModeService(ctx, config)
  await service[Service.init]()

  const post = async (action, body) => {
    const route = routes.get(`/api/advisor-mode/${action}`)
    if (route === undefined) throw new Error(`route ${action} not registered`)
    const response = await route.fetch(new Request(`https://host.local/api/advisor-mode/${action}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    }))
    return response.json()
  }

  return {
    service, ctx, post, records, writes, listeners, tools, sections, routes,
    configEdits, warnings, llmCalls, disposers,
    getDefaults: () => defaults,
    emit: (name, payload) => {
      const listener = listeners.get(name)
      if (listener === undefined) return undefined
      return Array.isArray(payload) ? listener(...payload) : listener(payload)
    },
  }
}
