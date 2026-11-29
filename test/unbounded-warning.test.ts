import { assert, cleanup, mockImport, test } from 'ubqtest'
import { LRUCache } from '../dist/esm/node/index.js'

test('emits warning', () => {
  const { emitWarning } = process
  cleanup(() => {
    process.emitWarning = emitWarning
  })
  const warnings: [string, string, string][] = []
  Object.defineProperty(process, 'emitWarning', {
    value: (msg: string, type: string, code: string) => {
      warnings.push([msg, type, code])
    },
    configurable: true,
    writable: true,
  })
  //@ts-expect-error
  new LRUCache({
    ttl: 100,
  })
  assert.deepEqual(warnings, [
    [
      'TTL caching without ttlAutopurge, max, or maxSize can result in unbounded memory consumption.',
      'UnboundedCacheWarning',
      'LRU_CACHE_UNBOUNDED',
    ],
  ])
})

test('prints to stderr if no process.emitWarning', async () => {
  const { LRUCache: LRU } = await mockImport(
    () => import('../dist/commonjs/node/index.js'),
    [],
  )
  const { error } = console
  const { emitWarning } = process
  cleanup(() => {
    console.error = error
    process.emitWarning = emitWarning
  })
  const warnings: [string][] = []
  Object.defineProperty(console, 'error', {
    value: (msg: string) => {
      warnings.push([msg])
    },
    configurable: true,
    writable: true,
  })
  Object.defineProperty(process, 'emitWarning', {
    value: undefined,
    configurable: true,
    writable: true,
  })
  //@ts-expect-error
  new LRU({
    ttl: 100,
  })
  //@ts-expect-error
  new LRU({
    ttl: 100,
  })
  assert.deepEqual(warnings, [
    [
      '[LRU_CACHE_UNBOUNDED] UnboundedCacheWarning: TTL caching without ttlAutopurge, max, or maxSize can result in unbounded memory consumption.',
    ],
  ])
})
