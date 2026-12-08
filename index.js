import { Service } from '@deepseek-ai/cordis'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { z as zod } from 'zod'
import {
  advisorDomain,
  applySelectionPatch,
  Config as AdvisorConfig,
  defaultSelection,
  inspectSelection,
  normalizeSelection,
  recordSelection,
  selectionEnabled,
} from './lib/config.js'
import { executeAdvisorReview } from './lib/review.js'

const ROUTE = '/api/advisor-mode'
// Host half reloads through dsh-hmr module replacement; keep this marker stable.
const BODY_LIMIT = 16 * 1024
const TOOL_NAME = 'advisor'

const ON_DEMAND_GUIDANCE = `Advisor mode is enabled. Call advisor() with no arguments at these decision points:
- after initial exploration and before substantial implementation;
- when troubleshooting repeatedly stalls;
- before abandoning the current approach for another one;
- before considering the task complete and delivering it.
When the user explicitly asks for advisor consultation at a particular point, call advisor() at that point without adding parameters.
For a webpage, chart, or other visual deliverable, inspect the latest rendered screenshot before consulting. Treat the returned advice as read-only review evidence: apply useful corrections, verify them, and do not let the advisor replace your execution loop.`

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error)
}

function jsonResponse(status, value) {
  const body = JSON.stringify(value)
  return new Response(body, {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'content-length': String(Buffer.byteLength(body, 'utf8')),
    },
  })
}

async function readBody(request) {
  const text = await request.text()
  if (text.length > BODY_LIMIT) throw new Error('request body is too large')
  if (text.trim() === '') return {}
  try {
    const value = JSON.parse(text)
    if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('request body must be an object')
    return value
  } catch (error) {
    throw new Error(`request body is not valid JSON: ${errorMessage(error)}`)
  }
}

function sessionIdOf(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,191}$/u.test(value)) {
    throw new Error('a valid sessionId is required')
  }
  return value
}

export default class AdvisorModeService extends Service {
  static Config = AdvisorConfig
  static inject = [
    'agents', 'llm', 'tools', 'systemPrompt', 'sessionProjections',
    'storageDomain', 'configEditor', 'connection',
  ]

  constructor(ctx, config) {
    super(ctx, 'advisorMode')
    this.config = config
    this.domain = undefined
    this.progress = undefined
    this.statuses = new Map()
    this.inflight = new Map()
    this.mutations = new Map()
    this.reviewControllers = new Map()
    this.finalReviews = new Map()
    this.lastProgressSteps = new Map()
    this.lifetime = new AbortController()
  }

  async [Service.init]() {
    const ctx = this.ctx
    this.domain = await this.openDomain()
    this.progress = await ctx.sessionProjections.register({
      key: 'advisorModeProgress',
      stateSchema: zod.object({ steps: zod.number().int().nonnegative(), turns: zod.number().int().nonnegative() }),
      stateVersion: 1,
      init: () => ({ steps: 0, turns: 0 }),
      apply: (state, event) => {
        if (event.type === 'step/end') return { ...state, steps: state.steps + 1 }
        if (event.type === 'turn/start') return { ...state, turns: state.turns + 1 }
        return state
      },
    })

    const materializeSelection = async (agent) => {
      if (agent.session.header.origin === 'subagent') return
      if (this.domain.table('sessions').get(agent.id) !== undefined) return
      await this.domain.table('sessions').put(agent.id, {
        ...defaultSelection(this.config), customized: false, updatedAt: Date.now(),
      })
    }
    ctx.on('agent/created', ({ agent }) => materializeSelection(agent).catch(error => {
      ctx.logger.warn(`advisor-mode: could not materialize session selection: ${errorMessage(error)}`)
    }))
    await Promise.all(ctx.agents.list().map(materializeSelection))

    ctx.effect(() => ctx.tools.register(defineTool({
      name: TOOL_NAME,
      description: 'Consult the configured read-only advisor about the current committed conversation. Use at the decision points described in the system prompt. Takes no arguments.',
      parameters: {},
      output: {
        schema: {
          type: 'object',
          properties: { text: { type: 'string' }, thinking: { type: 'string' } },
          additionalProperties: false,
        },
        // The model sees only the advice; the reasoning rides durable meta so
        // the transcript can show both without polluting model context.
        render: (_args, value) => [{ type: 'text', text: value.text }],
        presentationMeta: (_args, value) => ({ thinking: value.thinking }),
      },
      execute: async (_args, exec) => {
        if (exec.agent === undefined) throw new Error('advisor() requires a calling agent')
        const result = await this.review(exec.agent, 'on-demand', exec.signal, exec.callId)
        if (result === null) throw new Error('an advisor review is already running; continue after it settles')
        return { text: result.text, thinking: result.thinking ?? '' }
      },
      timeoutMs: 600000,
    }), {
      when: ({ agent }) => {
        if (agent.session.header.origin === 'subagent') return false
        const selection = this.selectionFor(agent.id)
        return selectionEnabled(selection) && selection.mode === 'on-demand'
      },
    }), 'advisor-mode: advisor tool')

    ctx.effect(() => ctx.systemPrompt.section({
      name: 'advisor:on-demand',
      order: 2750,
      interpolate: false,
      text: (context) => {
        const agent = context.agent
        if (agent === undefined || agent.session.header.origin === 'subagent') return ''
        // tools.get() ignores `when` conditions, so gate on the same predicate
        // the tool registration uses instead of probing tool visibility.
        const selection = this.selectionFor(agent.id)
        return selectionEnabled(selection) && selection.mode === 'on-demand' ? ON_DEMAND_GUIDANCE : ''
      },
    }), 'advisor-mode: on-demand guidance')

    ctx.on('agent/inbox/inserted', ({ agent, message }) => {
      if (message.source?.kind === 'user') {
        this.reviewControllers.get(agent.id)?.abort(new Error('Advisor review interrupted by a new user message'))
      }
    })

    ctx.on('session/event', (session, event) => {
      if (event.type === 'user/message' && event.data.source?.kind === 'user') {
        this.reviewControllers.get(session.id)?.abort(new Error('Advisor review interrupted by a new user message'))
      }
      if (event.type !== 'step/end' || session.header.origin === 'subagent') return
      const agent = ctx.agents.get(session.id)
      if (agent === undefined) return
      const selection = this.selectionFor(session.id)
      if (!selectionEnabled(selection) || selection.mode !== 'proactive') return
      const steps = this.progress.stateOf(session).steps
      if (steps === 0 || steps % selection.reviewEverySteps !== 0 || this.lastProgressSteps.get(session.id) === steps) return
      this.lastProgressSteps.set(session.id, steps)
      void this.review(agent, 'progress', this.lifetime.signal)
        .then(result => { if (result !== null) this.deliver(agent, 'progress', result) })
        .catch(error => { ctx.logger.warn(`advisor-mode: periodic review failed: ${errorMessage(error)}`) })
    })

    ctx.on('agent/turn-stopping', async ({ agent, signal }) => {
      if (agent.session.header.origin === 'subagent') return
      const selection = this.selectionFor(agent.id)
      if (!selectionEnabled(selection) || selection.mode !== 'proactive') return
      try {
        const result = await this.review(agent, 'final', signal)
        if (result !== null) this.deliver(agent, 'final', result)
      } catch (error) {
        // A provider failure must not permanently trap an otherwise finished turn.
        ctx.logger.warn(`advisor-mode: final review failed; allowing delivery: ${errorMessage(error)}`)
      }
    })

    this.registerRoutes()
    ctx.effect(() => async () => {
      this.lifetime.abort(new Error('Advisor Mode plugin is unloading'))
      await Promise.allSettled([...this.inflight.values()])
      await Promise.allSettled([...this.mutations.values()])
      await this.domain?.close()
    }, 'advisor-mode: lifetime')
  }

  selectionFor(sessionId) {
    return recordSelection(this.domain.table('sessions').get(sessionId)) ?? defaultSelection(this.config)
  }

  /* Hot replacement starts the new fiber while the old one may still be closing
     the same domain; wait out that window instead of failing the reload. */
  async openDomain() {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.ctx.storageDomain.open(advisorDomain)
      } catch (error) {
        if (attempt >= 50 || !/already-open|closing/i.test(errorMessage(error))) throw error
        await new Promise(resolve => setTimeout(resolve, 100))
      }
    }
  }

  /* Durable per-call archive in the session-bound storage domain: readable for
     as long as the session exists, across plugin and app restarts. Persistence
     failure degrades to a warning — it must never fail an otherwise good review. */
  archiveRequest(key, value) {
    return this.domain.table('requests').put(key, value).catch(error => {
      this.ctx.logger.warn(`advisor-mode: could not persist request archive: ${errorMessage(error)}`)
    })
  }

  isHome(sessionId) {
    try {
      const agent = this.ctx.agents.get(sessionId)
      return agent !== undefined && agent.session.header.origin !== 'subagent'
        && this.progress.stateOf(agent.session).turns === 0
    } catch {
      return false
    }
  }

  async saveDefaults(selection) {
    const entry = this.ctx.fiber.entry
    if (entry === undefined) throw new Error('the active profile does not allow configuration edits')
    await this.ctx.configEditor.edit(entry, current => ({ ...current, ...selection }))
  }

  async serializeMutation(sessionId, operation) {
    const previous = this.mutations.get(sessionId) ?? Promise.resolve()
    const run = previous.catch(() => {}).then(operation)
    this.mutations.set(sessionId, run)
    try {
      return await run
    } finally {
      if (this.mutations.get(sessionId) === run) this.mutations.delete(sessionId)
    }
  }

  async stateFor(sessionId) {
    const record = this.domain.table('sessions').get(sessionId)
    const selection = recordSelection(record) ?? defaultSelection(this.config)
    const defaults = defaultSelection(this.config)
    let capabilities = { contextWindow: null, reasoning: null }
    let configurationError
    try {
      capabilities = (await inspectSelection(this.ctx, selection, this.lifetime.signal)).capabilities
    } catch (error) {
      configurationError = errorMessage(error)
    }
    return {
      ok: true,
      selection,
      defaults,
      isOverride: record?.customized === true,
      isHome: this.isHome(sessionId),
      status: this.statuses.get(sessionId) ?? null,
      capabilities,
      ...configurationError === undefined ? {} : { configurationError },
    }
  }

  async review(agent, kind, callerSignal, callId) {
    const id = agent.id
    // Per-record storage names files by key: ':' is illegal on Windows, so
    // session/call composite keys use a filesystem-safe separator.
    const archiveId = callId === undefined ? `${id}__${kind}__${Date.now()}` : `${id}__${callId}`
    let archiveBase
    if (kind === 'progress' && this.inflight.has(id)) return null
    while (this.inflight.has(id)) {
      await this.inflight.get(id).catch(() => {})
      if (kind === 'progress') return null
    }
    const cut = agent.session.seq
    const previousFinal = this.finalReviews.get(id)
    if (kind === 'final' && previousFinal?.cut === cut) return previousFinal.result
    const selection = this.selectionFor(id)
    if (!selectionEnabled(selection)) throw new Error('advisor mode is disabled for this session')
    const startedAt = Date.now()
    const running = {
      state: 'running', kind, text: '', thinking: '', time: startedAt, noConcerns: false,
      provider: selection.provider, model: selection.model, reasoningEffort: selection.reasoningEffort,
    }
    this.statuses.set(id, running)
    const controller = new AbortController()
    this.reviewControllers.set(id, controller)
    const signals = [this.lifetime.signal, controller.signal]
    if (callerSignal !== undefined) signals.push(callerSignal)
    const signal = AbortSignal.any(signals)
    const promise = executeAdvisorReview({
      ctx: this.ctx, agent, selection, config: this.config, kind, signal,
      // Live partial output for the transcript row's expandable running body.
      onText: (text, thinking) => {
        const current = this.statuses.get(id)
        if (current !== undefined && current.state === 'running') this.statuses.set(id, { ...current, text, thinking })
      },
      // Transparency archive: exactly what the advisor received, keyed by call
      // and persisted with the session so every row keeps its own request.
      onRequest: async request => {
        archiveBase = {
          sessionId: id, callId: callId ?? '', kind, state: 'running', time: startedAt,
          provider: selection.provider, model: selection.model, reasoningEffort: selection.reasoningEffort,
          ...request,
        }
        await this.archiveRequest(archiveId, archiveBase)
      },
    })
    this.inflight.set(id, promise)
    try {
      const result = await promise
      this.statuses.set(id, {
        state: 'success', kind, text: result.text, time: Date.now(), durationMs: Date.now() - startedAt,
        noConcerns: result.noConcerns, truncated: result.truncated, omittedMessages: result.omittedMessages,
        provider: result.provider, model: result.model, reasoningEffort: result.reasoningEffort,
        usage: result.usage,
      })
      if (kind === 'final') this.finalReviews.set(id, { cut, result })
      if (archiveBase !== undefined) {
        await this.archiveRequest(archiveId, {
          ...archiveBase, state: 'success', durationMs: Date.now() - startedAt,
          usageIn: result.usage?.inputTokens, usageOut: result.usage?.outputTokens,
        })
      }
      return result
    } catch (error) {
      const displayMessage = controller.signal.aborted ? errorMessage(controller.reason) : errorMessage(error)
      this.statuses.set(id, {
        state: 'error', kind, text: displayMessage, time: Date.now(), durationMs: Date.now() - startedAt,
        noConcerns: false, provider: selection.provider, model: selection.model,
      })
      if (archiveBase !== undefined) {
        await this.archiveRequest(archiveId, {
          ...archiveBase, state: 'error', error: displayMessage, durationMs: Date.now() - startedAt,
        })
      }
      throw error
    } finally {
      if (this.inflight.get(id) === promise) this.inflight.delete(id)
      if (this.reviewControllers.get(id) === controller) this.reviewControllers.delete(id)
    }
  }

  deliver(agent, kind, result) {
    if (result.noConcerns) return
    const selection = this.selectionFor(agent.id)
    if (!selectionEnabled(selection)) return
    if (kind === 'progress' && selection.mode !== 'proactive') return
    if (kind === 'final' && selection.mode !== 'proactive') return
    const heading = kind === 'final'
      ? 'Advisor final review found issues. Address them before delivery; do not present the unreviewed result as complete.'
      : 'Advisor periodic review found issues. Apply the relevant corrections in the next steps.'
    const message = createUserMessage({
      content: [{ type: 'text', text: `${heading}\n\n${result.text}` }],
      source: { kind: 'advisor-mode', form: 'notice', summary: `Advisor ${kind} review` },
    })
    if (kind === 'final') agent.steer(message)
    else agent.inject(message)
  }

  async handle(request, action) {
    try {
      const querySession = new URL(request.url).searchParams.get('sessionId')
      const body = request.method === 'POST' ? await readBody(request) : {}
      const sessionId = sessionIdOf(body.sessionId ?? querySession)
      if (action === 'state') {
        if (request.method !== 'POST') return jsonResponse(405, { ok: false, error: 'method not allowed' })
        return jsonResponse(200, await this.stateFor(sessionId))
      }
      if (request.method !== 'POST') return jsonResponse(405, { ok: false, error: 'method not allowed' })
      if (action === 'select') {
        await this.serializeMutation(sessionId, async () => {
          const table = this.domain.table('sessions')
          const previousRecord = table.get(sessionId)
          const current = this.selectionFor(sessionId)
          const next = applySelectionPatch(current, body.patch)
          await inspectSelection(this.ctx, next, this.lifetime.signal)
          this.reviewControllers.get(sessionId)?.abort(new Error('Advisor review cancelled because its configuration changed'))
          this.finalReviews.delete(sessionId)
          await table.put(sessionId, { ...next, customized: true, updatedAt: Date.now() })
          if (!this.isHome(sessionId)) return
          try {
            await this.saveDefaults(next)
          } catch (defaultError) {
            try {
              if (previousRecord === undefined) await table.delete(sessionId)
              else await table.put(sessionId, previousRecord)
            } catch (rollbackError) {
              throw new Error(`default save failed and the session rollback also failed: ${errorMessage(rollbackError)}`, { cause: defaultError })
            }
            throw new Error(`default save failed; the current session selection was rolled back: ${errorMessage(defaultError)}`, { cause: defaultError })
          }
        })
      } else if (action === 'capabilities') {
        const provider = body.provider
        const model = body.model
        if (typeof provider !== 'string' || typeof model !== 'string' || provider.trim() === '' || model.trim() === '') {
          throw new Error('provider and model are required for capability lookup')
        }
        const selection = normalizeSelection({
          ...this.selectionFor(sessionId), provider, model, reasoningEffort: '',
        })
        const inspected = await inspectSelection(this.ctx, selection, this.lifetime.signal)
        return jsonResponse(200, { ok: true, capabilities: inspected.capabilities })
      } else if (action === 'request') {
        const table = this.domain.table('requests')
        const key = typeof body.callId === 'string' && body.callId !== '' ? `${sessionId}__${body.callId}` : sessionId
        // Bare-callId keys predate the composite scheme; never cross sessions.
        const record = table.get(key) ?? (typeof body.callId === 'string' ? table.get(body.callId) : undefined)
        const matched = record !== undefined && record.sessionId === sessionId ? record : null
        return jsonResponse(200, { ok: true, request: matched })
      } else if (action === 'default') {
        await this.serializeMutation(sessionId, async () => {
          const selection = body.selection === undefined ? this.selectionFor(sessionId) : normalizeSelection(body.selection)
          await inspectSelection(this.ctx, selection, this.lifetime.signal)
          await this.saveDefaults(selection)
        })
      } else {
        return jsonResponse(404, { ok: false, error: 'unknown advisor action' })
      }
      return jsonResponse(200, await this.stateFor(sessionId))
    } catch (error) {
      this.ctx.logger.warn(`advisor-mode: ${action} request failed: ${errorMessage(error)}`)
      return jsonResponse(200, { ok: false, error: errorMessage(error) })
    }
  }

  registerRoutes() {
    const registry = this.ctx.connection.fetch
    for (const action of ['state', 'select', 'capabilities', 'default', 'request']) {
      const method = 'POST'
      this.ctx.effect(() => registry.register({
        path: `${ROUTE}/${action}`,
        methods: [method],
        requestBody: 'buffered',
        fetch: request => this.handle(request, action),
      }), `advisor-mode: ${action} route`)
    }
  }
}
