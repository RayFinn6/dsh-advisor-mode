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

test('default redaction covers credentials without mutating source evidence', () => {
  const secretText = [
    'password=hunter2',
    'API_TOKEN=token-value',
    'Authorization: Bearer bearer-value',
    'postgres://dbuser:dbpass@example.test/app',
    'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJVadQssw5c',
    '-----BEGIN PRIVATE KEY-----\nprivate-key-material\n-----END PRIVATE KEY-----',
    'PUBLIC_SETTING=visible',
  ].join('\n')
  const message = textMessage('user', secretText, 'user')
  const result = buildAdvisorSnapshot([message], 20000)
  assert.ok(result.redactions >= 6)
  assert.equal(JSON.parse(result.text).redactions, result.redactions)
  assert.equal(result.lastMessageId, null)
  for (const secret of ['hunter2', 'token-value', 'bearer-value', 'dbuser:dbpass', 'eyJhbGciOiJIUzI1NiJ9', 'private-key-material']) {
    assert.doesNotMatch(result.text, new RegExp(secret.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), 'u'))
  }
  assert.match(result.text, /PUBLIC_SETTING=visible/u)
  assert.match(result.text, /REDACTED/u)
  assert.equal(message.content[0].text, secretText)
})

test('object tool arguments redact sensitive properties and preserve safe evidence', () => {
  const result = buildAdvisorSnapshot([{
    role: 'assistant', source: { kind: 'model' },
    content: [{ type: 'tool-call', id: 'call-object', name: 'request', arguments: { url: 'https://example.test', apiKey: 'object-secret', nested: { password: 'nested-secret' } } }],
  }], 20000)
  const args = result.messages[0].content[0].arguments
  assert.equal(args.url, 'https://example.test')
  assert.equal(args.apiKey, '[REDACTED]')
  assert.equal(args.nested.password, '[REDACTED]')
  assert.equal(result.messages[0].content[0].id, 'call-object')
  assert.equal(result.redactions, 2)
  assert.doesNotMatch(result.text, /object-secret|nested-secret/u)
})

test('message and tool provenance survive simplification', () => {
  const result = buildAdvisorSnapshot([
    {
      role: 'assistant', id: 'message-1', turn: 3, step: 8,
      source: { kind: 'model', callId: 'source-call', provider: 'provider-name' },
      content: [{ type: 'tool-call', id: 'call-1', toolCallId: 'tool-call-1', name: 'pwsh', arguments: '{"command":"ls"}' }],
    },
    {
      role: 'tool', id: 'message-2', toolCallId: 'tool-call-1', isError: true,
      source: { kind: 'tool', callId: 'source-call' }, content: [{ type: 'text', text: 'failed' }],
    },
  ], 20000)
  const [call, tool] = result.messages
  assert.equal(call.id, 'message-1')
  assert.equal(call.turn, 3)
  assert.equal(call.step, 8)
  assert.equal(call.source.provider, 'provider-name')
  assert.equal(call.source.callId, 'source-call')
  assert.equal(call.content[0].id, 'call-1')
  assert.equal(call.content[0].toolCallId, 'tool-call-1')
  assert.equal(tool.toolCallId, 'tool-call-1')
  assert.equal(tool.isError, true)
  assert.equal(tool.source.callId, 'source-call')
  assert.equal(result.lastMessageId, 'message-2')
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
