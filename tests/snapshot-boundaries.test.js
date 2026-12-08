import test from 'node:test'
import assert from 'node:assert/strict'
import { buildAdvisorSnapshot } from '../lib/snapshot.js'

const msg = (role, text, kind = role) => ({ role, source: { kind }, content: [{ type: 'text', text }] })

test('truncation keeps system framing, first human request, and newest evidence', () => {
  const messages = [
    msg('system', 'SYSTEM RULES', 'system-prompt'),
    msg('user', 'ORIGINAL REQUEST', 'user'),
    ...Array.from({ length: 30 }, (_, i) => msg('assistant', `middle-${i} ${'y'.repeat(300)}`, 'model')),
    msg('tool', 'NEWEST TOOL RESULT', 'tool'),
  ]
  const snapshot = buildAdvisorSnapshot(messages, 3000)
  assert.equal(snapshot.truncated, true)
  assert.ok(snapshot.text.length <= 3000)
  assert.match(snapshot.text, /SYSTEM RULES/u)
  assert.match(snapshot.text, /ORIGINAL REQUEST/u)
  assert.match(snapshot.text, /NEWEST TOOL RESULT/u)
  assert.match(snapshot.text, /explicitly truncated/u)
})

test('tool results and tool calls survive into the snapshot', () => {
  const messages = [
    msg('user', 'request', 'user'),
    { role: 'assistant', source: { kind: 'model' }, content: [{ type: 'tool-call', name: 'pwsh', arguments: '{"command":"ls"}' }] },
    { role: 'tool', source: { kind: 'tool' }, content: [{ type: 'text', text: 'file list output' }] },
  ]
  const snapshot = buildAdvisorSnapshot(messages, 100000)
  assert.match(snapshot.text, /file list output/u)
  assert.match(snapshot.text, /pwsh/u)
})

test('reasoning and replay internals never enter the snapshot', () => {
  const messages = [
    msg('user', 'request', 'user'),
    {
      role: 'assistant', source: { kind: 'model' },
      content: [
        { type: 'reasoning', text: 'PRIVATE CHAIN OF THOUGHT' },
        { type: 'text', text: 'visible answer' },
      ],
    },
  ]
  const snapshot = buildAdvisorSnapshot(messages, 100000)
  assert.doesNotMatch(snapshot.text, /PRIVATE CHAIN OF THOUGHT/u)
  assert.match(snapshot.text, /visible answer/u)
})

test('a single oversized newest message is clipped, not dropped', () => {
  const messages = [msg('user', 'request', 'user'), msg('assistant', 'z'.repeat(100000), 'model')]
  const snapshot = buildAdvisorSnapshot(messages, 2500)
  assert.ok(snapshot.text.length <= 2500)
  assert.match(snapshot.text, /explicitly omitted/u)
})

test('image references are deduplicated, capped at four, and carry no bytes', () => {
  const image = id => ({ type: 'image', attachment: { id, name: `${id}.png`, width: 8, height: 8, bytes: 1234 } })
  const messages = [{
    role: 'user', source: { kind: 'user' },
    content: [image('a'), image('a'), image('b'), image('c'), image('d'), image('e')],
  }]
  const snapshot = buildAdvisorSnapshot(messages, 100000)
  assert.deepEqual(snapshot.images.map(block => block.attachment.id), ['b', 'c', 'd', 'e'])
  assert.doesNotMatch(JSON.stringify(snapshot.images), /data:/u)
})

test('empty conversations produce an empty, untruncated snapshot', () => {
  const snapshot = buildAdvisorSnapshot([], 1000)
  assert.equal(snapshot.totalMessages, 0)
  assert.equal(snapshot.truncated, false)
})

test('every real user requirement survives while advisor notices and middle evidence may be omitted', () => {
  const messages = [
    msg('system', 'SYSTEM RULES', 'system-prompt'),
    msg('user', 'FIRST REQUIREMENT', 'user'),
    msg('user', 'AUTOMATED NOTICE', 'advisor-mode'),
    ...Array.from({ length: 30 }, (_, i) => msg('assistant', `middle-${i} ${'y'.repeat(300)}`, 'model')),
    msg('user', 'SECOND REQUIREMENT', 'user'),
    msg('tool', 'CURRENT TAIL', 'tool'),
  ]
  const snapshot = buildAdvisorSnapshot(messages, 2600)
  assert.match(snapshot.text, /FIRST REQUIREMENT/u)
  assert.match(snapshot.text, /SECOND REQUIREMENT/u)
  assert.match(snapshot.text, /CURRENT TAIL/u)
  assert.equal(snapshot.omittedMessages, snapshot.totalMessages - snapshot.messages.filter(message => message.sourceKind !== 'advisor-snapshot').length)
})

test('includePaths promotes matching evidence ahead of unrelated recent messages', () => {
  const messages = [msg('user', 'request', 'user')]
  for (let index = 0; index < 30; index += 1) {
    messages.push(msg('tool', index === 2 ? 'critical evidence for src/critical.js' : `noise-${index} ${'n'.repeat(300)}`, 'tool'))
  }
  const snapshot = buildAdvisorSnapshot(messages, 2600, 0, { includePaths: ['src/critical.js'] })
  assert.match(snapshot.text, /critical evidence for src\/critical\.js/u)
  assert.ok(snapshot.text.length <= 2600)
  const windowsPath = buildAdvisorSnapshot(messages, 2600, 0, { includePaths: ['src\\critical.js'] })
  assert.match(windowsPath.text, /critical evidence for src\/critical\.js/u)
})

test('sinceMessageId selects a delta with user requirements and framing intact', () => {
  const messages = [
    { ...msg('system', 'SYSTEM RULES', 'system-prompt'), id: 'm1' },
    { ...msg('user', 'FIRST REQUIREMENT', 'user'), id: 'm2' },
    { ...msg('assistant', 'OLD DELTA CONTENT', 'model'), id: 'm3' },
    { ...msg('user', 'SECOND REQUIREMENT', 'user'), id: 'm4' },
    { ...msg('assistant', 'NEW DELTA CONTENT', 'model'), id: 'm5' },
    { ...msg('tool', 'CURRENT TAIL', 'tool'), id: 'm6' },
  ]
  const snapshot = buildAdvisorSnapshot(messages, 20000, 0, { sinceMessageId: 'm3' })
  assert.doesNotMatch(snapshot.text, /OLD DELTA CONTENT/u)
  assert.match(snapshot.text, /SYSTEM RULES/u)
  assert.match(snapshot.text, /FIRST REQUIREMENT/u)
  assert.match(snapshot.text, /SECOND REQUIREMENT/u)
  assert.match(snapshot.text, /NEW DELTA CONTENT/u)
  assert.match(snapshot.text, /CURRENT TAIL/u)
  assert.equal(snapshot.lastMessageId, 'm6')
  assert.equal(snapshot.totalMessages, 5)
})

test('total truncation retains at most four images from selected carriers only', () => {
  const image = id => ({ type: 'image', attachment: { id, name: `${id}.png`, width: 8, height: 8, bytes: 1234 } })
  const messages = [
    msg('user', 'request', 'user'),
    { role: 'assistant', source: { kind: 'model' }, content: [image('omitted')] },
    ...Array.from({ length: 20 }, (_, i) => msg('assistant', `middle-${i} ${'y'.repeat(300)}`, 'model')),
    { role: 'tool', source: { kind: 'tool' }, content: [image('a'), image('b'), image('c'), image('d'), image('e'), image('f'), { type: 'text', text: 'z'.repeat(10000) }] },
  ]
  const snapshot = buildAdvisorSnapshot(messages, 3000)
  assert.deepEqual(snapshot.images.map(block => block.attachment.id), ['c', 'd', 'e', 'f'])
  assert.doesNotMatch(JSON.stringify(snapshot.images), /omitted/u)
  assert.ok(snapshot.text.length <= 3000)
})

test('block clipping keeps JSON tool arguments valid and preserves call identity', () => {
  const messages = [{
    role: 'assistant', id: 'assistant-1', source: { kind: 'model', callId: 'source-call' },
    content: [{ type: 'tool-call', id: 'call-1', toolCallId: 'tool-1', name: 'pwsh', arguments: JSON.stringify({ command: 'x'.repeat(20000) }) }],
  }]
  const snapshot = buildAdvisorSnapshot(messages, 100000, 1000)
  const call = snapshot.messages[0].content[0]
  assert.doesNotThrow(() => JSON.parse(call.arguments))
  assert.equal(call.id, 'call-1')
  assert.equal(call.toolCallId, 'tool-1')
  assert.equal(snapshot.messages[0].source.callId, 'source-call')
  assert.equal(snapshot.messages[0].explicitlyTruncated, true)
})
