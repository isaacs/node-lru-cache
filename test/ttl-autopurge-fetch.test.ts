import { assert, test } from 'ubqtest'
import { LRUCache } from '../dist/esm/node/index.js'
import { fixedClock } from './fixtures/clock.ts'

// The ttl of the placeholder for a pending fetch starts when the fetch
// starts. If the fetchMethod takes longer than the ttl, then the purge
// timer found the placeholder stale, and deleted it, which aborted the
// fetch, so that fetch() rejected and the cache was never filled.
test('ttlAutopurge does not abort a fetch slower than the ttl', async () => {
  const clock = fixedClock()
  const disposed: unknown[][] = []
  const c = new LRUCache<string, string>({
    max: 10,
    ttl: 50,
    ttlAutopurge: true,
    dispose: (...event) => disposed.push(event),
    fetchMethod: async k => {
      await new Promise(res => setTimeout(res, 100))
      return `value for ${k}`
    },
  })

  const p = c.fetch('a')
  await clock.tick(100)
  assert.equal(await p, 'value for a')
  assert.equal(c.get('a'), 'value for a', 'the result is in the cache')
  assert.deepEqual(disposed, [])

  // the ttl of the value starts when the fetch resolves
  await clock.tick(40)
  assert.equal(c.get('a'), 'value for a')
  await clock.tick(20)
  assert.equal(c.size, 0, 'purged after its own ttl')
  assert.deepEqual(disposed, [['value for a', 'a', 'expire']])
})

test('ttlAutopurge expires the old value, not the forced refresh', async () => {
  const clock = fixedClock()
  const disposed: unknown[][] = []
  const disposedAfter: unknown[][] = []
  const c = new LRUCache<string, number>({
    max: 10,
    ttl: 50,
    ttlAutopurge: true,
    dispose: (...event) => disposed.push(event),
    disposeAfter: (...event) => disposedAfter.push(event),
    fetchMethod: async (_, stale = 0) => {
      await new Promise(res => setTimeout(res, 40))
      return stale + 1
    },
  })

  c.set('a', 1)
  await clock.tick(30)
  const p = c.fetch('a', { forceRefresh: true })
  assert.equal(c.get('a', { allowStale: true }), 1, 'stale while fetching')
  // the old value expires while the refresh is pending
  await clock.tick(25)
  assert.deepEqual(disposed, [[1, 'a', 'expire']])
  assert.deepEqual(disposedAfter, [[1, 'a', 'expire']])
  assert.equal(c.get('a', { allowStale: true }), undefined)
  assert.equal(c.size, 1, 'the fetch is still pending')
  await clock.tick(15)
  assert.equal(await p, 2)
  assert.equal(c.get('a'), 2)
  assert.deepEqual(disposed, [[1, 'a', 'expire']])
  assert.deepEqual(disposedAfter, [[1, 'a', 'expire']])
})

test('ttlAutopurge purges a value put back by a failed fetch', async () => {
  const clock = fixedClock()
  const disposed: unknown[][] = []
  const c = new LRUCache<string, number>({
    max: 10,
    ttl: 50,
    ttlAutopurge: true,
    allowStaleOnFetchRejection: true,
    dispose: (...event) => disposed.push(event),
    fetchMethod: async () => {
      await new Promise(res => setTimeout(res, 10))
      throw new Error('nope')
    },
  })

  c.set('a', 1)
  await clock.tick(30)
  const p = c.fetch('a', { forceRefresh: true })
  await clock.tick(10)
  assert.equal(await p, 1, 'the old value, put back')
  assert.equal(c.size, 1)
  await clock.tick(20)
  assert.equal(c.size, 0, 'purged at its own ttl')
  assert.deepEqual(disposed, [[1, 'a', 'expire']])
})

test('ttlAutopurge: a fetch that fails after the old value expired', async () => {
  const clock = fixedClock()
  const disposed: unknown[][] = []
  const c = new LRUCache<string, number>({
    max: 10,
    ttl: 50,
    ttlAutopurge: true,
    allowStaleOnFetchRejection: true,
    dispose: (...event) => disposed.push(event),
    fetchMethod: async () => {
      await new Promise(res => setTimeout(res, 40))
      throw new Error('nope')
    },
  })

  c.set('a', 1)
  await clock.tick(30)
  const p = c.fetch('a', { forceRefresh: true })
  await clock.tick(40)
  assert.equal(await p, undefined, 'the old value already expired')
  assert.equal(c.size, 0)
  assert.deepEqual(disposed, [[1, 'a', 'expire']])
})

// With noUpdateTTL, set() does not start the ttl of the resolved value,
// so the timer that fired during the fetch is not set again. The value
// has the age of the placeholder, so it is stale when it arrives.
test('ttlAutopurge purges a fetched value with noUpdateTTL', async () => {
  const clock = fixedClock()
  const disposed: unknown[][] = []
  const c = new LRUCache<string, string>({
    max: 10,
    ttl: 50,
    ttlAutopurge: true,
    noUpdateTTL: true,
    dispose: (...event) => disposed.push(event),
    fetchMethod: async k => {
      await new Promise(res => setTimeout(res, 100))
      return `value for ${k}`
    },
  })

  const p = c.fetch('a')
  await clock.tick(100)
  assert.equal(await p, 'value for a')
  await clock.tick(10)
  assert.equal(c.size, 0, 'the stale value was purged')
  assert.deepEqual(disposed, [['value for a', 'a', 'expire']])
})

test('ttlAutopurge purges a refresh with noUpdateTTL', async () => {
  const clock = fixedClock()
  const disposed: unknown[][] = []
  const c = new LRUCache<string, number>({
    max: 10,
    ttl: 50,
    ttlAutopurge: true,
    noUpdateTTL: true,
    dispose: (...event) => disposed.push(event),
    fetchMethod: async (_, stale = 0) => {
      await new Promise(res => setTimeout(res, 40))
      return stale + 1
    },
  })

  c.set('a', 1)
  await clock.tick(30)
  const p = c.fetch('a', { forceRefresh: true })
  // the old value expires while the refresh is pending
  await clock.tick(40)
  assert.equal(await p, 2)
  await clock.tick(10)
  assert.equal(c.size, 0, 'the stale value was purged')
  assert.deepEqual(disposed, [
    [1, 'a', 'expire'],
    [2, 'a', 'expire'],
  ])
})

test('ttlAutopurge: the old value stops counting toward the size', async () => {
  const clock = fixedClock()
  const c = new LRUCache<string, string>({
    max: 10,
    ttl: 50,
    ttlAutopurge: true,
    maxSize: 1000,
    sizeCalculation: v => v.length,
    fetchMethod: async () => {
      await new Promise(res => setTimeout(res, 100))
      return 'new'
    },
  })

  c.set('a', 'x'.repeat(100))
  assert.equal(c.calculatedSize, 100)
  const p = c.fetch('a', { forceRefresh: true })
  assert.equal(c.calculatedSize, 100, 'the old value, until it expires')
  await clock.tick(60)
  assert.equal(c.calculatedSize, c.backgroundFetchSize)
  await clock.tick(40)
  assert.equal(await p, 'new')
  assert.equal(c.calculatedSize, 3)
})

test('purgeStale() does not abort a fetch slower than the ttl', async () => {
  const clock = fixedClock()
  const c = new LRUCache<string, string>({
    max: 10,
    ttl: 50,
    fetchMethod: async k => {
      await new Promise(res => setTimeout(res, 100))
      return `value for ${k}`
    },
  })

  const p = c.fetch('a')
  await clock.tick(60)
  assert.equal(c.purgeStale(), false, 'nothing to remove yet')
  assert.equal(c.size, 1, 'the fetch is still pending')
  await clock.tick(40)
  assert.equal(await p, 'value for a')
  assert.equal(c.get('a'), 'value for a')
})

test('purgeStale() expires the old value, and keeps the fetch', async () => {
  const clock = fixedClock()
  const disposed: unknown[][] = []
  const disposedAfter: unknown[][] = []
  const c = new LRUCache<string, number>({
    max: 10,
    ttl: 50,
    dispose: (...event) => disposed.push(event),
    disposeAfter: (...event) => disposedAfter.push(event),
    fetchMethod: async (_, stale = 0) => {
      await new Promise(res => setTimeout(res, 40))
      return stale + 1
    },
  })

  c.set('a', 1)
  await clock.tick(30)
  const p = c.fetch('a', { forceRefresh: true })
  await clock.tick(25)
  assert.equal(c.purgeStale(), true, 'the old value was removed')
  assert.deepEqual(disposed, [[1, 'a', 'expire']])
  assert.deepEqual(disposedAfter, [[1, 'a', 'expire']])
  assert.equal(c.purgeStale(), false, 'only the fetch is left')
  assert.equal(c.size, 1)
  await clock.tick(15)
  assert.equal(await p, 2)
  assert.equal(c.get('a'), 2)
})
