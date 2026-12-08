import test from 'node:test'
import assert from 'node:assert/strict'
import { buildAdvisorSnapshot } from '../lib/snapshot.js'

const msg = (role, text, kind = role) => ({ role, source: { kind }, content: [{ type: 'text', text }] })

test('per-message cap disabled (0) preserves the original two-argument behavior', () => {
  const messages = [msg('user', 'request', 'user'), msg('assistant', 'A'.repeat(50000), 'model')]
  const snapshot = buildAdvisorSnapshot(messages, 1000000, 0)
  assert.equal(snapshot.truncated, false)
  assert.equal(snapshot.omittedMessages, 0)
  assert.ok(snapshot.text.length > 50000)
  // Identical to the legacy two-argument call.
  assert.deepEqual(snapshot, buildAdvisorSnapshot(messages, 1000000))
})

test('per-message cap clips an oversized message even when the total fits the budget', () => {
  const messages = [msg('user', 'request', 'user'), msg('assistant', 'B'.repeat(50000), 'model')]
  const snapshot = buildAdvisorSnapshot(messages, 1000000, 2000)
  assert.equal(snapshot.truncated, true)
  assert.equal(snapshot.omittedMessages, 0)
  assert.equal(snapshot.totalMessages, 2)
  assert.ok(snapshot.text.length < 50000)
  assert.match(snapshot.text, /explicitly omitted/u)
  assert.match(snapshot.text, /per-message budget/u)
  // Head and tail of the oversized evidence survive the clip.
  assert.match(snapshot.text, /BBBB/u)
})

test('per-message cap leaves short messages untouched', () => {
  const messages = [msg('system', 'SYSTEM RULES', 'system-prompt'), msg('user', 'ORIGINAL REQUEST', 'user'), msg('tool', 'NEWEST RESULT', 'tool')]
  const snapshot = buildAdvisorSnapshot(messages, 100000, 12000)
  assert.equal(snapshot.truncated, false)
  assert.match(snapshot.text, /SYSTEM RULES/u)
  assert.match(snapshot.text, /ORIGINAL REQUEST/u)
  assert.match(snapshot.text, /NEWEST RESULT/u)
})

test('image references survive per-message clipping of their carrier message', () => {
  const image = { type: 'image', attachment: { id: 'i1', name: 'shot.png', width: 8, height: 8, bytes: 999 } }
  const messages = [{
    role: 'user', source: { kind: 'user' },
    content: [image, { type: 'text', text: 'C'.repeat(50000) }],
  }]
  const snapshot = buildAdvisorSnapshot(messages, 1000000, 2000)
  assert.equal(snapshot.truncated, true)
  assert.deepEqual(snapshot.images.map(block => block.attachment.id), ['i1'])
  assert.doesNotMatch(JSON.stringify(snapshot.images), /data:/u)
})

test('text clipping reports the exact number of omitted characters', () => {
  const original = `HEAD-${'x'.repeat(5000)}-TAIL`
  const snapshot = buildAdvisorSnapshot([msg('assistant', original, 'model')], 100000, 1000)
  const clipped = snapshot.messages[0].content[0].text
  const marker = clipped.match(/\n\[explicitly omitted (\d+) characters\]\n/u)
  assert.ok(marker)
  assert.equal(Number(marker[1]), original.length - (clipped.length - marker[0].length))
  assert.match(clipped, /^HEAD-/u)
  assert.match(clipped, /-TAIL$/u)
})

test('per-message cap and total budget compose: clipping feeds the bounded selection', () => {
  const messages = [msg('user', 'ORIGINAL REQUEST', 'user')]
  for (let index = 0; index < 40; index += 1) messages.push(msg('assistant', `step-${index} ` + 'D'.repeat(3000), 'model'))
  const snapshot = buildAdvisorSnapshot(messages, 6000, 1500)
  assert.equal(snapshot.truncated, true)
  assert.ok(snapshot.text.length <= 6000)
  assert.match(snapshot.text, /ORIGINAL REQUEST/u)
})