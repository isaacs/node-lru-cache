import { assert, test } from 'ubqtest'
import { LRUCache } from '../dist/esm/node/index.js'
import { fixedClock } from './fixtures/clock.ts'

// A pending fetch has no value, so it has no ttl. The ttl of the value
// starts when the fetch resolves, so a fetchMethod that takes longer than
// the ttl is not purged.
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

// A pending fetch for a new key has no ttl to keep, so noUpdateTTL does
// not apply. The ttl of the value starts when the fetch resolves.
test('a fetched value for a new key gets a ttl with noUpdateTTL', async () => {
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
  assert.equal(c.getRemainingTTL('a'), 50)
  await clock.tick(40)
  assert.equal(c.get('a'), 'value for a')
  await clock.tick(20)
  assert.equal(c.size, 0, 'purged after its own ttl')
  assert.deepEqual(disposed, [['value for a', 'a', 'expire']])
})

test('a refresh gets a ttl with noUpdateTTL if the old value expired', async () => {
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
  assert.equal(c.getRemainingTTL('a'), 50)
  assert.deepEqual(disposed, [[1, 'a', 'expire']])
  await clock.tick(60)
  assert.equal(c.size, 0, 'purged after its own ttl')
  assert.deepEqual(disposed, [
    [1, 'a', 'expire'],
    [2, 'a', 'expire'],
  ])
})

test('a refresh keeps the ttl of a fresh old value with noUpdateTTL', async () => {
  const clock = fixedClock()
  const c = new LRUCache<string, number>({
    max: 10,
    ttl: 50,
    ttlAutopurge: true,
    noUpdateTTL: true,
    fetchMethod: async (_, stale = 0) => {
      await new Promise(res => setTimeout(res, 10))
      return stale + 1
    },
  })

  c.set('a', 1)
  await clock.tick(30)
  const p = c.fetch('a', { forceRefresh: true })
  await clock.tick(10)
  assert.equal(await p, 2)
  assert.equal(c.getRemainingTTL('a'), 10)
  await clock.tick(20)
  assert.equal(c.size, 0, 'purged at the ttl of the old value')
})

test('set() with noUpdateTTL over a pending fetch for a new key', async () => {
  const clock = fixedClock()
  const c = new LRUCache<string, string>({
    max: 10,
    ttl: 50,
    ttlAutopurge: true,
    fetchMethod: async () => {
      await new Promise(res => setTimeout(res, 100))
      return 'fetched'
    },
  })

  const p = c.fetch('a')
  await clock.tick(60)
  assert.equal(
    c.getRemainingTTL('a'),
    Infinity,
    'a pending fetch has no ttl',
  )
  c.set('a', 'set', { noUpdateTTL: true })
  await assert.rejects(p, { message: 'replaced' })
  assert.equal(c.getRemainingTTL('a'), 50)
  await clock.tick(60)
  assert.equal(c.size, 0)
})

test('the ttl option of fetch() starts when the fetch resolves', async () => {
  const clock = fixedClock()
  const c = new LRUCache<string, string>({
    max: 10,
    ttl: 50,
    ttlAutopurge: true,
    fetchMethod: async () => {
      await new Promise(res => setTimeout(res, 100))
      return 'fetched'
    },
  })

  const p = c.fetch('a', { ttl: 1234 })
  await clock.tick(100)
  assert.equal(await p, 'fetched')
  assert.equal(c.getRemainingTTL('a'), 1234)
  await clock.tick(1200)
  assert.equal(c.get('a'), 'fetched')
  await clock.tick(40)
  assert.equal(c.size, 0)

  // the same for a refresh that outlives the old value
  c.set('b', 'old')
  const r = c.fetch('b', { forceRefresh: true, ttl: 1234 })
  await clock.tick(100)
  assert.equal(await r, 'fetched')
  assert.equal(c.getRemainingTTL('b'), 1234)
})

// The pending fetch keeps the size of the old value until it settles, so
// the expiry of the old value does not evict anything.
test('expiry of the old value does not evict the fetch', async () => {
  const clock = fixedClock()
  const c = new LRUCache<string, string>({
    maxSize: 10,
    backgroundFetchSize: 5,
    ttl: 50,
    ttlAutopurge: true,
    sizeCalculation: v => v.length,
    fetchMethod: async () => {
      await new Promise(res => setTimeout(res, 100))
      return 'n'
    },
  })

  c.set('a', 'x')
  c.set('b', 'y'.repeat(9), { ttl: 0 })
  const p = c.fetch('a', { forceRefresh: true })
  await clock.tick(60)
  assert.equal(c.peek('a', { allowStale: true }), undefined)
  assert.equal(c.calculatedSize, 10)
  assert.equal(c.has('b'), true)
  await clock.tick(40)
  assert.equal(await p, 'n')
  assert.equal(c.get('a'), 'n')
  assert.equal(c.calculatedSize, 10)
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

test('staleFetchTimeout waits for a refresh after purgeStale()', async () => {
  const clock = fixedClock()
  const c = new LRUCache<string, string>({
    max: 10,
    ttl: 10,
    staleFetchTimeout: 20,
    fetchMethod: async () => {
      await new Promise(res => setTimeout(res, 40))
      return 'fresh'
    },
  })

  c.set('a', 'old')
  await clock.tick(15)
  const status: LRUCache.Status<string, string> = {}
  const first = c.fetch('a', { status })
  assert.equal(c.purgeStale(), true)
  await clock.tick(20)
  const second = c.fetch('a')
  await clock.tick(20)
  assert.equal(await first, 'fresh')
  assert.equal(await second, 'fresh')
  assert.equal(status.returnedStale, undefined)
  assert.equal(status.fetchTimedOut, undefined)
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
