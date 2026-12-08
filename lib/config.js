import z from '@deepseek-ai/schemastery'
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'
import { z as zod } from 'zod'

export const DEFAULT_SELECTION = Object.freeze({
  provider: '',
  model: '',
  reasoningEffort: '',
  mode: 'on-demand',
  reviewEverySteps: 10,
})

export const Config = z.object({
  provider: z.string().default('').volatile(),
  model: z.string().default('').volatile(),
  reasoningEffort: z.string().default('').volatile(),
  mode: z.union(['on-demand', 'proactive']).default('on-demand').volatile(),
  reviewEverySteps: z.number().step(1).min(1).max(1000).default(10).volatile(),
  maxOutputTokens: z.number().step(1).min(256).max(32768).default(32768),
  timeoutMs: z.number().step(1).min(5000).max(600000).default(300000),
  maxSnapshotChars: z.number().step(1).min(8000).max(12000000).default(3000000),
})

const sessionRecordSchema = zod.object({
  provider: zod.string(),
  model: zod.string(),
  reasoningEffort: zod.string(),
  mode: zod.enum(['on-demand', 'proactive']),
  reviewEverySteps: zod.number().int().min(1).max(1000),
  customized: zod.boolean().default(false),
  updatedAt: zod.number().int().nonnegative(),
}).strict()

const requestRecordSchema = zod.object({
  sessionId: zod.string(),
  callId: zod.string(),
  kind: zod.enum(['on-demand', 'progress', 'final']),
  state: zod.enum(['running', 'success', 'error']),
  time: zod.number().int().nonnegative(),
  durationMs: zod.number().int().nonnegative().optional(),
  provider: zod.string(),
  model: zod.string(),
  reasoningEffort: zod.string(),
  maxTokens: zod.number().int(),
  system: zod.string(),
  instruction: zod.string(),
  error: zod.string().optional(),
  usageIn: zod.number().optional(),
  usageOut: zod.number().optional(),
  snapshot: zod.object({
    totalMessages: zod.number().int(),
    omittedMessages: zod.number().int(),
    truncated: zod.boolean(),
    chars: zod.number().int(),
    images: zod.number().int(),
    preview: zod.string(),
    previewTruncated: zod.boolean(),
  }).strict(),
}).strict()

export const advisorDomain = defineDomain({
  name: 'advisor_mode',
  version: 1,
  layout: 'per-record',
  tables: { sessions: domainTable(sessionRecordSchema), requests: domainTable(requestRecordSchema) },
})

export function liveValue(value) {
  return value !== null && typeof value === 'object' && typeof value.get === 'function' ? value.get() : value
}

export function defaultSelection(config) {
  return normalizeSelection({
    provider: liveValue(config.provider),
    model: liveValue(config.model),
    reasoningEffort: liveValue(config.reasoningEffort),
    mode: liveValue(config.mode),
    reviewEverySteps: liveValue(config.reviewEverySteps),
  })
}

export function recordSelection(record) {
  return record === undefined ? undefined : normalizeSelection(record)
}

export function selectionEnabled(selection) {
  return selection.provider !== '' && selection.model !== ''
}

export function applySelectionPatch(current, patch) {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('selection patch must be an object')
  const allowed = new Set(Object.keys(DEFAULT_SELECTION))
  for (const key of Object.keys(patch)) {
    if (!allowed.has(key)) throw new Error(`unknown selection field "${key}"`)
  }
  return normalizeSelection({ ...current, ...patch })
}

export function normalizeSelection(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('advisor selection must be an object')
  const provider = stringField(value.provider, 'provider')
  const model = stringField(value.model, 'model')
  if ((provider === '') !== (model === '')) throw new Error('advisor provider and model must be selected together')
  const reasoningEffort = stringField(value.reasoningEffort, 'reasoningEffort')
  const mode = value.mode ?? 'on-demand'
  if (mode !== 'on-demand' && mode !== 'proactive') throw new Error('mode must be on-demand or proactive')
  const reviewEverySteps = Number(value.reviewEverySteps ?? 10)
  if (!Number.isSafeInteger(reviewEverySteps) || reviewEverySteps < 1 || reviewEverySteps > 1000) {
    throw new Error('reviewEverySteps must be an integer from 1 through 1000')
  }
  return { provider, model, reasoningEffort, mode, reviewEverySteps }
}

function stringField(value, name) {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') throw new Error(`${name} must be a string`)
  return value.trim()
}

export async function inspectSelection(ctx, selection, signal) {
  if (!selectionEnabled(selection)) return {
    info: undefined,
    capabilities: { contextWindow: null, reasoning: null },
    maxSnapshotChars: 256000,
  }
  const info = await ctx.llm.resolveModelInfo(selection.provider, selection.model, signal)
  if (selection.reasoningEffort !== '') {
    const supported = info.reasoning?.efforts.some(effort => effort.id === selection.reasoningEffort) === true
    if (!supported) throw new Error(`model "${info.name}" does not support reasoning effort "${selection.reasoningEffort}"`)
  }
  // The configured model owns its context size. The plugin never substitutes
  // a provider-specific context preset or changes the main session's route.
  const actualContext = info.context?.contextWindow ?? null
  const effectiveContext = actualContext ?? 128000
  return {
    info,
    capabilities: {
      contextWindow: actualContext,
      reasoning: info.reasoning === undefined ? null : {
        defaultEffort: info.reasoning.defaultEffort,
        efforts: info.reasoning.efforts.map(effort => ({ id: effort.id, name: effort.name })),
      },
    },
    // Conservative snapshot budgeting only; this is not a token-count claim.
    maxSnapshotChars: Math.max(8000, effectiveContext * 2),
  }
}
