import test from 'node:test'
import assert from 'node:assert/strict'
import { buildAdvisorSnapshot } from '../lib/snapshot.js'

const textMessage = (role, text, kind = role) => ({
  role,
  source: { kind },
  content: [{ type: 'text', text }],
})

test('complete snapshot keeps conversation evidence and omits reasoning internals', () => {
  const result = buildAdvisorSnapshot([
    textMessage('system', 'hidden system prompt', 'system-prompt'),
    textMessage('user', 'Build a calculator', 'user'),
    {
      role: 'assistant', source: { kind: 'model' },
      content: [{ type: 'reasoning', text: 'private reasoning' }, { type: 'text', text: 'I will inspect it.' }],
    },
  ], 10000)
  assert.equal(result.truncated, false)
  assert.equal(result.totalMessages, 3)
  assert.match(result.text, /hidden system prompt/u)
  assert.match(result.text, /Build a calculator/u)
  assert.match(result.text, /I will inspect it/u)
  assert.doesNotMatch(result.text, /private reasoning/u)
})

test('bounded snapshot explicitly reports omissions and retains recent evidence', () => {
  const messages = [textMessage('system', 'system rules', 'system-prompt'), textMessage('user', 'original requirement', 'user')]
  for (let index = 0; index < 20; index += 1) messages.push(textMessage('assistant', `step-${index}-` + 'x'.repeat(200), 'model'))
  const result = buildAdvisorSnapshot(messages, 1800)
  assert.equal(result.truncated, true)
  assert.ok(result.omittedMessages > 0)
  assert.ok(result.text.length <= 1800)
  assert.match(result.text, /step-19|explicitly omitted|explicitly truncated/iu)
})

test('one oversized latest message is explicitly clipped within budget', () => {
  const result = buildAdvisorSnapshot([
    textMessage('user', 'start', 'user'),
    textMessage('assistant', 'a'.repeat(20000), 'model'),
  ], 2000)
  assert.equal(result.truncated, true)
  assert.ok(result.text.length <= 2000)
  assert.match(result.text, /explicitly omitted|explicitlyTruncated/iu)
})

test('image references are deduplicated and capped without embedding bytes', () => {
  const image = id => ({
    type: 'image',
    attachment: { id, name: `${id}.png`, mediaType: 'image/png', bytes: 10, width: 20, height: 20, sha256: id, variants: {} },
  })
  const message = {
    role: 'user', source: { kind: 'user' },
    content: [image('a'), image('a'), image('b'), image('c'), image('d'), image('e')],
  }
  const result = buildAdvisorSnapshot([message], 20000)
  assert.deepEqual(result.images.map(block => block.attachment.id), ['b', 'c', 'd', 'e'])
  assert.doesNotMatch(JSON.stringify(result.images), /data:/u)
})
