import { assert, cleanup, describe, test } from 'ubqtest'
import { channel, tracingChannel } from 'node:diagnostics_channel'
import { LRUCache } from '../dist/esm/node/index.js'

const methods = [
  'set',
  'get',
  'has',
  'peek',
  'memo',
  'fetch',
  'forceFetch',
] as const

test('reusing options does not reuse generated status', () => {
  let now = 1
  const cache = new LRUCache<string, number>({
    max: 10,
    ttl: 1,
    ttlResolution: 0,
    perf: { now: () => now },
  })
  cache.set('one', 1)
  cache.set('two', 2)
  const metrics = channel('lru-cache:metrics')
  const messages: unknown[] = []
  const listener = (message: unknown) => {
    if ((message as LRUCache.Status<string, number>).op === 'get') {
      messages.push(message)
    }
  }
  metrics.subscribe(listener)
  cleanup(() => metrics.unsubscribe(listener))
  now = 3
  const options = Object.create({ allowStale: true })
  assert.equal(cache.get('one', options), 1)
  assert.equal(cache.get('two', options), 2)
  assert.deepEqual(Object.keys(options), [])
  assert.notEqual(messages[0], messages[1])
  assert.match<unknown>(messages, [{ key: 'one' }, { key: 'two' }])
})

test('reusing options for concurrent fetches', async () => {
  const metrics = channel('lru-cache:metrics')
  const statuses = new Map<string, LRUCache.Status<string, number>>()
  const resolvers = new Map<string, (v: number) => void>()
  const cache = new LRUCache<string, number>({
    max: 10,
    fetchMethod: (k, _v, { options }) => {
      statuses.set(k, options.status!)
      return new Promise<number>(resolve => resolvers.set(k, resolve))
    },
  })
  const listener = () => {}
  metrics.subscribe(listener)
  cleanup(() => metrics.unsubscribe(listener))
  const options = {}
  const one = cache.fetch('one', options)
  const two = cache.fetch('two', options)
  assert.equal(resolvers.size, 2, 'both fetches pending')
  resolvers.get('one')!(1)
  resolvers.get('two')!(2)
  assert.equal(await one, 1)
  assert.equal(await two, 2)
  assert.notEqual(statuses.get('one'), statuses.get('two'))
  assert.equal(statuses.get('one')?.key, 'one')
  assert.equal(statuses.get('two')?.key, 'two')
})

for (const subscribed of [false, true]) {
  describe(`frozen options, diagnostics ${subscribed}`, () => {
    for (const method of methods) {
      for (const explicitStatus of [false, true]) {
        test(`${method}, status ${explicitStatus}`, async () => {
          const messages: unknown[] = []
          if (subscribed) {
            const metrics = channel('lru-cache:metrics')
            const tracing = tracingChannel('lru-cache')
            const listener = (message: unknown) => {
              messages.push(message)
            }
            const handlers = { start: listener } as Parameters<
              typeof tracing.subscribe
            >[0]
            metrics.subscribe(listener)
            tracing.subscribe(handlers)
            cleanup(() => {
              metrics.unsubscribe(listener)
              tracing.unsubscribe(handlers)
            })
          }
          const cache = new LRUCache<string, number>({
            max: 10,
            memoMethod: () => 2,
            fetchMethod: async () => 3,
          })
          cache.set('key', 1)
          messages.length = 0
          const status: LRUCache.Status<string, number> = {}
          const options = Object.freeze(
            Object.defineProperty(
              explicitStatus ? { status } : {},
              'forceRefresh',
              { value: true },
            ),
          )
          const result =
            method === 'set'
              ? cache.set('key', 4, options)
              : await (
                  cache[method] as (k: string, o: object) => unknown
                ).call(cache, 'key', options)
          const expected =
            method === 'set'
              ? cache
              : method === 'has'
                ? true
                : method === 'memo'
                  ? 2
                  : method === 'fetch' || method === 'forceFetch'
                    ? 3
                    : 1
          assert.equal<unknown>(result, expected)
          assert.equal(Object.hasOwn(options, 'status'), explicitStatus)
          if (explicitStatus) {
            assert.equal(options.status, status)
            assert.equal<unknown>(
              status.op,
              method === 'forceFetch' ? 'fetch' : method,
            )
            assert.equal(status.key, 'key')
          }
          if (subscribed) {
            assert(messages.length)
            if (explicitStatus) assert(messages.includes(status))
          }
        })
      }
    }
  })
}
