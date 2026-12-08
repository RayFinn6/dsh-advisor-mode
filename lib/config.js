import z from '@deepseek-ai/schemastery'
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'
import { z as zod } from 'zod'

/** Hard defensive ceiling. Legacy/user configuration cannot send unbounded reviews. */
export const ABSOLUTE_MAX_SNAPSHOT_CHARS = 250000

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
  mode: z.union(['on-demand', 'proactive', 'hybrid']).default('on-demand').volatile(),
  reviewEverySteps: z.number().step(1).min(1).max(1000).default(10).volatile(),
  maxOutputTokens: z.number().step(1).min(256).max(32768).default(8192),
  /** Overall deadline, including queueing, model work, and request archives. */
  timeoutMs: z.number().step(1).min(5000).max(1800000).default(300000),
  /** A single provider attempt. A retry uses a reduced snapshot. */
  attemptTimeoutMs: z.number().step(1).min(5000).max(600000).default(90000),
  maxAttempts: z.number().step(1).min(1).max(3).default(2),
  retrySnapshotScale: z.number().min(0.1).max(1).default(0.5),
  maxSnapshotChars: z.number().step(1).min(8000).max(12000000).default(60000),
  hardMaxSnapshotChars: z.number().step(1).min(8000).max(ABSOLUTE_MAX_SNAPSHOT_CHARS).default(ABSOLUTE_MAX_SNAPSHOT_CHARS),
  maxMessageChars: z.number().step(1).min(0).max(2000000).default(12000),
  maxAdviceChars: z.number().step(1).min(1000).max(200000).default(40000),
  maxThinkingChars: z.number().step(1).min(0).max(500000).default(50000),
  redactSnapshots: z.boolean().default(true),
  archivePreview: z.boolean().default(true),
  archivePreviewChars: z.number().step(1).min(0).max(120000).default(30000),
  archiveRetentionPerSession: z.number().step(1).min(1).max(100).default(20),
  /** Automatic delivery failures are always visible; block additionally steers. */
  finalFailurePolicy: z.union(['warn', 'allow', 'block']).default('warn'),
})

const sessionRecordSchema = zod.object({
  provider: zod.string(),
  model: zod.string(),
  reasoningEffort: zod.string(),
  mode: zod.enum(['on-demand', 'proactive', 'hybrid']),
  reviewEverySteps: zod.number().int().min(1).max(1000),
  customized: zod.boolean().default(false),
  updatedAt: zod.number().int().nonnegative(),
}).strict()

const diagnosticSchema = zod.object({
  phase: zod.string(),
  attempt: zod.number().int().nonnegative(),
  time: zod.number().int().nonnegative(),
  durationMs: zod.number().int().nonnegative().optional(),
  detail: zod.string().optional(),
}).strict()

const requestRecordSchema = zod.object({
  sessionId: zod.string(),
  callId: zod.string(),
  reviewId: zod.string().optional(),
  kind: zod.enum(['on-demand', 'progress', 'final']),
  state: zod.enum(['running', 'success', 'error', 'incomplete', 'cancelled']),
  time: zod.number().int().nonnegative(),
  durationMs: zod.number().int().nonnegative().optional(),
  queueMs: zod.number().int().nonnegative().optional(),
  provider: zod.string(),
  model: zod.string(),
  reasoningEffort: zod.string(),
  maxTokens: zod.number().int(),
  system: zod.string(),
  instruction: zod.string(),
  error: zod.string().optional(),
  errorCode: zod.string().optional(),
  retryable: zod.boolean().optional(),
  attempt: zod.number().int().nonnegative().optional(),
  attempts: zod.number().int().nonnegative().optional(),
  cut: zod.number().int().nonnegative().optional(),
  progressStep: zod.number().int().nonnegative().optional(),
  lastMessageId: zod.string().optional(),
  snapshotHash: zod.string().optional(),
  verdict: zod.string().optional(),
  partialText: zod.string().optional(),
  partialThinking: zod.string().optional(),
  redactions: zod.number().int().nonnegative().optional(),
  usageIn: zod.number().optional(),
  usageOut: zod.number().optional(),
  diagnostics: zod.array(diagnosticSchema).optional(),
  snapshot: zod.object({
    totalMessages: zod.number().int(),
    omittedMessages: zod.number().int(),
    truncated: zod.boolean(),
    chars: zod.number().int(),
    images: zod.number().int(),
    preview: zod.string().optional(),
    previewTruncated: zod.boolean(),
    redactions: zod.number().int().nonnegative().optional(),
    sinceMessageId: zod.string().optional(),
  }).strict(),
}).strict()

const adviceFindingSchema = zod.object({
  id: zod.string(),
  text: zod.string(),
  requiredEvidence: zod.string(),
  status: zod.enum(['pending', 'verified', 'rejected', 'unresolved']),
  evidence: zod.string().optional(),
}).strict()

const adviceRecordSchema = zod.object({
  sessionId: zod.string(),
  reviewId: zod.string(),
  kind: zod.enum(['on-demand', 'progress', 'final']),
  createdAt: zod.number().int().nonnegative(),
  findings: zod.array(adviceFindingSchema),
}).strict()

export const advisorDomain = defineDomain({
  name: 'advisor_mode',
  version: 1,
  layout: 'per-record',
  tables: {
    sessions: domainTable(sessionRecordSchema),
    requests: domainTable(requestRecordSchema),
    advice: domainTable(adviceRecordSchema),
  },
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

export function manualMode(selection) {
  return selection.mode === 'on-demand' || selection.mode === 'hybrid'
}

export function periodicMode(selection) {
  return selection.mode === 'proactive' || selection.mode === 'hybrid'
}

export function finalMode(selection) {
  return selection.mode === 'proactive' || selection.mode === 'hybrid'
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
  if (!['on-demand', 'proactive', 'hybrid'].includes(mode)) throw new Error('mode must be on-demand, proactive, or hybrid')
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

export function effectiveLimits(config, modelLimit = ABSOLUTE_MAX_SNAPSHOT_CHARS) {
  const configured = Number(liveValue(config.maxSnapshotChars) ?? 60000)
  const hard = Math.min(ABSOLUTE_MAX_SNAPSHOT_CHARS, Number(liveValue(config.hardMaxSnapshotChars) ?? ABSOLUTE_MAX_SNAPSHOT_CHARS))
  return {
    maxSnapshotChars: Math.max(8000, Math.min(configured, hard, modelLimit)),
    configuredSnapshotChars: configured,
    hardMaxSnapshotChars: hard,
    maxMessageChars: Number(liveValue(config.maxMessageChars) ?? 12000),
    timeoutMs: Number(liveValue(config.timeoutMs) ?? 300000),
    attemptTimeoutMs: Number(liveValue(config.attemptTimeoutMs) ?? 90000),
    archivePreview: liveValue(config.archivePreview) !== false,
    redactSnapshots: liveValue(config.redactSnapshots) !== false,
  }
}

export async function inspectSelection(ctx, selection, signal) {
  if (!selectionEnabled(selection)) return {
    info: undefined,
    capabilities: { contextWindow: null, reasoning: null },
    maxSnapshotChars: ABSOLUTE_MAX_SNAPSHOT_CHARS,
  }
  const info = await ctx.llm.resolveModelInfo(selection.provider, selection.model, signal)
  if (selection.reasoningEffort !== '') {
    const supported = info.reasoning?.efforts.some(effort => effort.id === selection.reasoningEffort) === true
    if (!supported) throw new Error(`model "${info.name}" does not support reasoning effort "${selection.reasoningEffort}"`)
  }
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
    // Reserve prompt/output headroom and retain a defensive character estimate.
    maxSnapshotChars: Math.max(8000, Math.min(ABSOLUTE_MAX_SNAPSHOT_CHARS, (effectiveContext - 16384) * 2)),
  }
}
