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
