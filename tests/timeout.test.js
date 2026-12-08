import test from 'node:test'
import assert from 'node:assert/strict'
import { Config } from '../lib/config.js'
import { baseConfig, makeService } from './helpers.js'

test('review timeout defaults to five minutes overall with shorter bounded attempts', () => {
  assert.equal(new Config({}).timeoutMs, 300000)
  assert.equal(new Config({}).attemptTimeoutMs, 90000)
  assert.equal(new Config({}).maxAttempts, 2)
  assert.equal(new Config({ timeoutMs: 1800000 }).timeoutMs, 1800000)
  assert.equal(new Config({ timeoutMs: 5000 }).timeoutMs, 5000)
  assert.throws(() => new Config({ timeoutMs: 1800001 }))
  assert.throws(() => new Config({ timeoutMs: 4999 }))
})

test('advisor tool executor budget exceeds the configured review deadline by one minute', async () => {
  const long = await makeService({ config: baseConfig({ timeoutMs: 1800000 }) })
  assert.equal(long.tools.get('advisor').definition.timeoutMs, 1860000)
  const short = await makeService({ config: baseConfig({ timeoutMs: 300000 }) })
  assert.equal(short.tools.get('advisor').definition.timeoutMs, 360000)
})