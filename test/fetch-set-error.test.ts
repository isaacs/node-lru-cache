import { assert, beforeEach, type FakeClock, test } from 'ubqtest'
import { LRUCache } from '../dist/esm/node/index.js'
import { fixedClock } from './fixtures/clock.ts'

let clock: FakeClock
beforeEach(() => {
  clock = fixedClock()
})

test('fetch miss cleans up when sizeCalculation returns invalid size', async () => {
  let calls = 0
  const cache = new LRUCache<string, string>({
    max: 5,
    maxSize: 10,
    sizeCalculation: v => v.length,
    fetchMethod: async () => (++calls === 1 ? '' : 'ok'),
  })
  cache.set('keep', 'peer')
  const status: LRUCache.Status<string, string> = {}
  await assert.rejects(cache.fetch('k', { status }), {
    message: 'sizeCalculation return invalid (expect positive integer)',
  })
  assert.equal(status.fetchResolved, true)
  assert.equal(status.fetchUpdated, undefined)
  assert.equal(cache.has('k'), false)
  assert.equal(cache.size, 1)
  assert.equal(cache.calculatedSize, 4)
  assert.equal(cache.get('keep'), 'peer')

  assert.equal(await cache.fetch('k'), 'ok')
  assert.equal(calls, 2)
  assert.equal(cache.size, 2)
  assert.equal(cache.calculatedSize, 6)
  assert.equal(cache.get('k'), 'ok')
})

test('fetch miss cleans up sole entry when sizeCalculation throws', async () => {
  let calls = 0
  const cache = new LRUCache<string, string>({
    max: 5,
    maxSize: 10,
    sizeCalculation: v => {
      if (v === 'bad') throw new Error('boom')
      return v.length
    },
    fetchMethod: async () => (++calls === 1 ? 'bad' : 'good'),
  })
  await assert.rejects(cache.fetch('k'), { message: 'boom' })
  assert.equal(cache.has('k'), false)
  assert.equal(cache.size, 0)
  assert.equal(cache.calculatedSize, 0)

  assert.equal(await cache.fetch('k'), 'good')
  assert.equal(calls, 2)
  assert.equal(cache.size, 1)
  assert.equal(cache.calculatedSize, 4)
})

test('refresh deletes stale entry when sizeCalculation fails', async () => {
  let calls = 0
  const disposed: unknown[] = []
  const cache = new LRUCache<string, string>({
    max: 5,
    maxSize: 10,
    sizeCalculation: v => v.length,
    dispose: (v, k, reason) => disposed.push([v, k, reason]),
    fetchMethod: async () => (++calls === 1 ? '' : 'new'),
  })
  cache.set('k', 'old')
  await assert.rejects(cache.fetch('k', { forceRefresh: true }), {
    message: 'sizeCalculation return invalid (expect positive integer)',
  })
  assert.deepEqual(disposed, [['old', 'k', 'fetch']])
  assert.equal(cache.has('k'), false)
  assert.equal(cache.size, 0)
  assert.equal(cache.calculatedSize, 0)

  assert.equal(await cache.fetch('k'), 'new')
  assert.equal(calls, 2)
  assert.equal(cache.calculatedSize, 3)
})

test('refresh restores old entry with noDeleteOnFetchRejection', async () => {
  let calls = 0
  const disposed: unknown[] = []
  const cache = new LRUCache<string, string>({
    max: 5,
    maxSize: 10,
    noDeleteOnFetchRejection: true,
    sizeCalculation: v => v.length,
    dispose: (v, k, reason) => disposed.push([v, k, reason]),
    fetchMethod: async () => (++calls === 1 ? '' : 'new'),
  })
  cache.set('k', 'old')
  await assert.rejects(cache.fetch('k', { forceRefresh: true }), {
    message: 'sizeCalculation return invalid (expect positive integer)',
  })
  assert.deepEqual(disposed, [])
  assert.equal(cache.peek('k', { allowStale: true }), 'old')
  assert.equal(cache.size, 1)
  assert.equal(cache.calculatedSize, 3)

  assert.equal(await cache.fetch('k', { forceRefresh: true }), 'new')
  assert.equal(calls, 2)
  assert.equal(cache.get('k'), 'new')
  assert.equal(cache.calculatedSize, 3)
})

test('late update after staleFetchTimeout cleans up when sizeCalculation fails', async () => {
  for (const noDeleteOnFetchRejection of [false, true]) {
    let calls = 0
    const cache = new LRUCache<string, string>({
      max: 5,
      maxSize: 10,
      ttl: 100,
      staleFetchTimeout: 50,
      noDeleteOnFetchRejection,
      sizeCalculation: v => v.length,
      fetchMethod: async () => {
        const n = ++calls
        return new Promise<string>(resolve =>
          setTimeout(() => resolve(n === 1 ? '' : 'fresh'), 100),
        )
      },
    })
    cache.set('k', 'old')
    await clock.tick(150)

    const p1 = cache.fetch('k')
    await clock.tick(50)
    assert.equal(await p1, 'old')
    await clock.tick(50)
    await new Promise<void>(r => queueMicrotask(r))

    if (noDeleteOnFetchRejection) {
      assert.equal(cache.peek('k', { allowStale: true }), 'old')
      assert.equal(cache.calculatedSize, 3)
    } else {
      assert.equal(cache.has('k'), false)
      assert.equal(cache.size, 0)
      assert.equal(cache.calculatedSize, 0)
    }

    const p2 = cache.fetch('k', { staleFetchTimeout: 0 })
    await clock.tick(100)
    assert.equal(await p2, 'fresh')
    assert.equal(calls, 2)
    assert.equal(cache.get('k'), 'fresh')
    assert.equal(cache.calculatedSize, 5)
  }
})

test('sizeCalculation replacing key before throwing is preserved', async () => {
  const cache = new LRUCache<string, string>({
    max: 5,
    maxSize: 10,
    sizeCalculation: v => {
      if (v === 'bad') {
        cache.set('k', 'kept')
        throw new Error('boom')
      }
      return v.length
    },
    fetchMethod: async () => 'bad',
  })
  await assert.rejects(cache.fetch('k'), { message: 'boom' })
  assert.equal(cache.get('k'), 'kept')
  assert.equal(cache.size, 1)
  assert.equal(cache.calculatedSize, 4)
})
