import {
  assert,
  beforeEach,
  describe,
  type FakeClock,
  mockImport,
  test,
} from 'ubqtest'
import { LRUCache } from '../dist/esm/node/index.js'
import { fixedClock } from './fixtures/clock.ts'
import { cleanStatus } from './fixtures/status.ts'
import { expose } from './fixtures/expose.ts'

let clock: FakeClock
let LRU: typeof LRUCache

const runTests = () => {
  const statuses: LRUCache.Status<{}, {}>[] = []
  const s = (): LRUCache.Status<{}, {}> => {
    const status: LRUCache.Status<{}, {}> = {}
    statuses.push(status)
    return status
  }

  test('ttl tests defaults', async () => {
    statuses.length = 0
    await clock.tick(1)
    const c = new LRU({ max: 5, ttl: 10, ttlResolution: 0 })
    const e = expose(c, LRU)
    c.set(1, 1, { status: s() })
    assert.equal(c.get(1, { status: s() }), 1, '1 get not stale')
    await clock.tick(5)
    assert.equal(c.get(1, { status: s() }), 1, '1 get not stale')
    assert.equal(c.getRemainingTTL(1), 5, '5ms left to live')
    assert.equal(
      c.getRemainingTTL('not in cache'),
      0,
      'thing doesnt exist',
    )
    await clock.tick(5)
    assert.equal(c.get(1, { status: s() }), 1, '1 get not stale')
    assert.equal(c.getRemainingTTL(1), 0, 'almost stale')
    assert.equal(e.isStale(e.keyMap.get(1)), false)
    await clock.tick(1)
    assert.equal(c.getRemainingTTL(1), -1, 'gone stale')
    assert.equal(e.isStale(e.keyMap.get(1)), true)
    await clock.tick(1)
    assert.equal(c.getRemainingTTL(1), -2, 'even more stale')
    assert.equal(c.size, 1, 'still there though')
    assert.equal(c.has(1, { status: s() }), false, '1 has stale')
    assert.equal(c.get(1, { status: s() }), undefined)
    assert.equal(c.size, 0)

    c.set(2, 2, { ttl: 100 })
    await clock.tick(50)
    assert.equal(c.has(2, { status: s() }), true)
    assert.equal(c.get(2, { status: s() }), 2)
    await clock.tick(51)
    assert.equal(c.has(2), false)
    assert.equal(c.get(2, { status: s() }), undefined)

    c.clear()
    for (let i = 0; i < 9; i++) {
      c.set(i, i, { status: s() })
    }
    // now we have 9 items
    // get an expired item from old set
    await clock.tick(11)
    assert.equal(c.peek(4), undefined)
    assert.equal(c.has(4, { status: s() }), false)
    assert.equal(c.get(4, { status: s() }), undefined)

    // set an item WITHOUT a ttl on it
    c.set('immortal', true, { ttl: 0 })
    await clock.tick(100)
    assert.equal(c.getRemainingTTL('immortal'), Infinity)
    assert.equal(c.get('immortal', { status: s() }), true)
    c.get('immortal', { updateAgeOnGet: true })
    await clock.tick(100)
    assert.equal(c.get('immortal', { status: s() }), true)
    assert.snapshot(statuses.map(cleanStatus), 'status updates')
  })

  test('ttl tests with ttlResolution=100', async () => {
    statuses.length = 0
    const c = new LRU({ ttl: 10, ttlResolution: 100, max: 10 })
    const e = expose(c, LRU)
    c.set(1, 1, { status: s() })
    assert.equal(c.get(1, { status: s() }), 1, '1 get not stale')
    await clock.tick(5)
    assert.equal(c.get(1, { status: s() }), 1, '1 get not stale')
    await clock.tick(5)
    assert.equal(c.get(1, { status: s() }), 1, '1 get not stale')
    await clock.tick(1)
    assert.equal(c.has(1, { status: s() }), true, '1 has stale')
    assert.equal(c.get(1, { status: s() }), 1)
    await clock.tick(100)
    assert.equal(c.has(1, { status: s() }), false, '1 has stale')
    assert.equal(c.get(1, { status: s() }), undefined)
    assert.equal(c.size, 0)
    assert.snapshot(statuses.map(cleanStatus), 'status updates')
  })

  test('ttlResolution only respected if non-negative integer', () => {
    const invalids = [-1, null, undefined, 'banana', {}]
    for (const i of invalids) {
      //@ts-expect-error
      const c = new LRU({ ttl: 5, ttlResolution: i, max: 5 })
      assert.notEqual<unknown>(c.ttlResolution, i)
      assert.equal(c.ttlResolution, Math.floor(c.ttlResolution))
      assert(c.ttlResolution >= 0)
    }
  })

  test('ttlAutopurge', async () => {
    statuses.length = 0
    const c = new LRU({
      ttl: 10,
      ttlAutopurge: true,
      ttlResolution: 0,
    })
    c.set(1, 1, { status: s() })
    c.set(2, 2, { status: s() })
    assert.equal(c.size, 2)
    c.set(2, 3, { ttl: 11, status: s() })
    await clock.tick(11)
    assert.equal(c.size, 1)
    await clock.tick(1)
    assert.equal(c.size, 0)
    assert.snapshot(statuses.map(cleanStatus), 'status updates')
  })

  test('ttl on set, not on cache', async () => {
    statuses.length = 0
    const c = new LRU({ max: 5, ttlResolution: 0 })
    c.set(1, 1, { ttl: 10, status: s() })
    assert.equal(c.get(1, { status: s() }), 1)
    await clock.tick(5)
    assert.equal(c.get(1, { status: s() }), 1)
    await clock.tick(5)
    assert.equal(c.get(1, { status: s() }), 1)
    await clock.tick(1)
    assert.equal(c.has(1, { status: s() }), false)
    assert.equal(c.get(1, { status: s() }), undefined)
    assert.equal(c.size, 0)

    c.set(2, 2, { ttl: 100, status: s() })
    await clock.tick(50)
    assert.equal(c.has(2, { status: s() }), true)
    assert.equal(c.get(2, { status: s() }), 2)
    await clock.tick(51)
    assert.equal(c.has(2, { status: s() }), false)
    assert.equal(c.get(2, { status: s() }), undefined)

    c.clear()
    for (let i = 0; i < 9; i++) {
      c.set(i, i, { ttl: 10, status: s() })
    }
    // now we have 9 items
    // get an expired item from old set
    await clock.tick(11)
    assert.equal(c.has(4, { status: s() }), false)
    assert.equal(c.get(4, { status: s() }), undefined)

    assert.snapshot(statuses.map(cleanStatus), 'status updates')
  })

  test('ttl with allowStale', async () => {
    const c = new LRU({
      max: 5,
      ttl: 10,
      allowStale: true,
      ttlResolution: 0,
    })
    c.set(1, 1)
    assert.equal(c.get(1), 1)
    await clock.tick(5)
    assert.equal(c.get(1), 1)
    await clock.tick(5)
    assert.equal(c.get(1), 1)
    await clock.tick(1)
    assert.equal(c.has(1), false)

    assert.equal(c.get(1, { status: s(), noDeleteOnStaleGet: true }), 1)
    assert.equal(c.get(1), 1)
    assert.equal(c.get(1), undefined)
    assert.equal(c.size, 0)

    c.set(2, 2, { ttl: 100 })
    await clock.tick(50)
    assert.equal(c.has(2), true)
    assert.equal(c.get(2), 2)
    await clock.tick(51)
    assert.equal(c.has(2), false)
    assert.equal(c.get(2), 2)
    assert.equal(c.get(2), undefined)

    c.clear()
    for (let i = 0; i < 9; i++) {
      c.set(i, i)
    }
    // now we have 9 items
    // get an expired item from old set
    await clock.tick(11)
    assert.equal(c.has(4), false)
    assert.equal(c.get(4), 4)
    assert.equal(c.get(4), undefined)
  })

  test('ttl with updateAgeOnGet/updateAgeOnHas', async () => {
    const c = new LRU({
      max: 5,
      ttl: 10,
      updateAgeOnGet: true,
      updateAgeOnHas: true,
      ttlResolution: 0,
    })
    c.set(1, 1)
    assert.equal(c.get(1), 1)
    await clock.tick(5)
    assert.equal(c.has(1), true)
    await clock.tick(5)
    assert.equal(c.get(1), 1)
    await clock.tick(1)
    assert.equal(c.getRemainingTTL(1), 9)
    assert.equal(c.has(1), true)
    assert.equal(c.getRemainingTTL(1), 10)
    assert.equal(c.get(1), 1)
    assert.equal(c.size, 1)
    c.clear()

    c.set(2, 2, { ttl: 100 })
    for (let i = 0; i < 10; i++) {
      await clock.tick(50)
      assert.equal(c.has(2), true)
      assert.equal(c.get(2), 2)
    }
    await clock.tick(101)
    assert.equal(c.has(2), false)
    assert.equal(c.get(2), undefined)

    c.clear()
    for (let i = 0; i < 9; i++) {
      c.set(i, i)
    }
    // now we have 9 items
    // get an expired item
    assert.equal(c.has(3), false)
    assert.equal(c.get(3), undefined)
    await clock.tick(11)
    assert.equal(c.has(4), false)
    assert.equal(c.get(4), undefined)
  })

  test('purge stale items', async () => {
    const c = new LRU({ max: 10, ttlResolution: 0 })
    for (let i = 0; i < 10; i++) {
      c.set(i, i, { ttl: i + 1 })
    }
    await clock.tick(3)
    assert.equal(c.size, 10)
    assert.equal(c.purgeStale(), true)
    assert.equal(c.size, 8)
    assert.equal(c.purgeStale(), false)

    await clock.tick(100)
    assert.equal(c.size, 8)
    assert.equal(c.purgeStale(), true)
    assert.equal(c.size, 0)
    assert.equal(c.purgeStale(), false)
    assert.equal(c.size, 0)
  })

  test('no update ttl', async () => {
    const statuses: LRUCache.Status<any, any>[] = []
    const s = (): LRUCache.Status<any, any> => {
      const status: LRUCache.Status<any, any> = {}
      statuses.push(status)
      return status
    }
    const c = new LRU({
      max: 10,
      ttlResolution: 0,
      noUpdateTTL: true,
      ttl: 10,
    })
    for (let i = 0; i < 3; i++) {
      c.set(i, i)
    }
    await clock.tick(9)
    // set, but do not update ttl.  this will fall out.
    c.set(0, 0, { status: s() })

    // set, but update the TTL
    c.set(1, 1, { noUpdateTTL: false, status: s() })
    await clock.tick(9)
    c.purgeStale()

    assert.equal(
      c.get(2, { status: s() }),
      undefined,
      'fell out of cache normally',
    )
    assert.equal(
      c.get(1, { status: s() }),
      1,
      'still in cache, ttl updated',
    )
    assert.equal(
      c.get(0, { status: s() }),
      undefined,
      'fell out of cache, despite update',
    )

    await clock.tick(9)
    c.purgeStale()
    assert.equal(
      c.get(1, { status: s() }),
      undefined,
      'fell out of cache after ttl update',
    )
  })

  // https://github.com/isaacs/node-lru-cache/issues/203
  test('indexes/rindexes can walk over stale entries', async () => {
    const c = new LRU({ max: 10, ttl: 10 })
    const e = expose(c, LRU)
    for (let i = 0; i < 3; i++) {
      c.set(i, i)
    }
    await clock.tick(9)
    for (let i = 3; i < 10; i++) {
      c.set(i, i)
    }
    c.get(1)
    c.get(3)
    await clock.tick(9)
    const indexes = [...e.indexes()]
    const indexesStale = [...e.indexes({ allowStale: true })]
    const rindexes = [...e.rindexes()]
    const rindexesStale = [...e.rindexes({ allowStale: true })]
    assert.deepEqual<unknown>(
      {
        indexes,
        indexesStale,
        rindexes,
        rindexesStale,
      },
      {
        indexes: [3, 9, 8, 7, 6, 5, 4],
        indexesStale: [3, 1, 9, 8, 7, 6, 5, 4, 2, 0],
        rindexes: [4, 5, 6, 7, 8, 9, 3],
        rindexesStale: [0, 2, 4, 5, 6, 7, 8, 9, 1, 3],
      },
    )
  })

  // https://github.com/isaacs/node-lru-cache/issues/203
  test('clear() disposes stale entries', async () => {
    const disposed: unknown[] = []
    const disposedAfter: unknown[] = []
    const c = new LRU({
      max: 3,
      ttl: 10,
      dispose: (v: unknown, k: unknown) => disposed.push([v, k]),
      disposeAfter: (v: unknown, k: unknown) => disposedAfter.push([v, k]),
    })
    for (let i = 0; i < 4; i++) {
      c.set(i, i)
    }
    assert.deepEqual(disposed, [[0, 0]])
    assert.deepEqual(disposedAfter, [[0, 0]])
    await clock.tick(20)
    c.clear()
    assert.deepEqual(disposed, [
      [0, 0],
      [1, 1],
      [2, 2],
      [3, 3],
    ])
    assert.deepEqual(disposedAfter, [
      [0, 0],
      [1, 1],
      [2, 2],
      [3, 3],
    ])
  })

  test('purgeStale() lockup', async () => {
    const c = new LRU({
      max: 3,
      ttl: 10,
      updateAgeOnGet: true,
    })
    c.set(1, 1)
    c.set(2, 2)
    c.set(3, 3)
    await clock.tick(5)
    c.get(2)
    await clock.tick(15)
    assert.equal(c.purgeStale(), true, 'did not get locked up')
  })

  test('entry with a start time of 0 becomes stale', () => {
    let now = 0
    const c = new LRU({ max: 3, ttl: 10, perf: { now: () => now } })
    c.set(1, 1)
    assert.equal(c.getRemainingTTL(1), 10)
    now = 11
    assert.equal(c.getRemainingTTL(1), -1)
    assert.equal(c.has(1), false)
    assert.equal(c.purgeStale(), true)
    assert.equal(c.size, 0)
    c.set(2, 2, { start: 0 })
    assert.equal(c.has(2), false)
    assert.equal(c.get(2), undefined)
  })

  test('set item pre-stale', () => {
    const c = new LRU({
      max: 3,
      ttl: 10,
      allowStale: true,
    })
    c.set(1, 1)
    assert.equal(c.has(1), true)
    assert.equal(c.get(1), 1)
    c.set(2, 2, { start: clock.now - 11 })
    assert.equal(c.has(2), false)
    assert.equal(c.get(2), 2)
    assert.equal(c.get(2), undefined)
    c.set(2, 2, { start: clock.now - 11 })
    const dump = c.dump()
    assert.snapshot(dump, 'dump with stale values')
    const d = new LRU({ max: 3, ttl: 10, allowStale: true })
    d.load(dump)
    assert.equal(d.has(2), false)
    assert.equal(d.get(2), 2)
    assert.equal(d.get(2), undefined)
  })

  test('no delete on stale get', async () => {
    const c = new LRU({
      noDeleteOnStaleGet: true,
      ttl: 10,
      max: 3,
    })
    c.set(1, 1)
    await clock.tick(11)
    assert.equal(c.has(1), false)
    assert.equal(c.get(1), undefined)
    assert.equal(c.get(1, { allowStale: true }), 1)
    assert.equal(
      c.get(1, { allowStale: true, noDeleteOnStaleGet: false }),
      1,
    )
    assert.equal(c.get(1, { allowStale: true }), undefined)
  })

  test('updateAgeOnGet reschedules ttlAutopurge timer', async () => {
    const c = new LRU({
      ttl: 100,
      ttlAutopurge: true,
      updateAgeOnGet: true,
      ttlResolution: 0,
    })
    // set an entry
    c.set('a', 1)
    assert.equal(c.size, 1)

    // get it before original TTL expires — this should refresh the TTL
    await clock.tick(80)
    assert.equal(c.get('a'), 1, 'still alive before original TTL')
    assert.equal(c.size, 1, 'size is 1 after get')

    // advance past the original TTL (80 + 30 = 110 from set, but only 30 from get)
    await clock.tick(30)
    assert.equal(
      c.size,
      1,
      'entry survives past original TTL because get refreshed it',
    )
    assert.equal(c.get('a'), 1, 'entry is still retrievable')

    // now let the refreshed TTL expire without any more gets
    // after the second get above, the TTL was refreshed again
    // advance past that refreshed TTL (100 + 1 for the timer margin)
    await clock.tick(102)
    assert.equal(
      c.size,
      0,
      'entry is autopurged after refreshed TTL expires',
    )
    assert.equal(c.get('a'), undefined, 'entry is gone')
  })

  test('updateAgeOnGet + ttlAutopurge: entry eventually purged if not re-accessed', async () => {
    const c = new LRU({
      ttl: 50,
      ttlAutopurge: true,
      updateAgeOnGet: true,
      ttlResolution: 0,
    })
    c.set('b', 2)
    assert.equal(c.size, 1)

    // access once before TTL expires, refreshing the timer
    await clock.tick(30)
    assert.equal(c.get('b'), 2, 'alive before TTL')

    // do NOT access again — let the refreshed TTL expire
    // the refreshed TTL starts at t=30, expires at t=30+50+1=81
    await clock.tick(52)
    assert.equal(
      c.size,
      0,
      'entry autopurged after refreshed TTL with no further access',
    )
    assert.equal(c.get('b'), undefined, 'entry is gone')
  })
}

describe('tests with performance.now()', () => {
  beforeEach(() => {
    clock = fixedClock()
    LRU = LRUCache
  })
  runTests()
})

describe('tests using Date.now()', () => {
  beforeEach(async () => {
    clock = fixedClock()
    // load a new instance of the module while there is no performance
    // global, so that it uses Date.
    const { performance } = globalThis
    // @ts-expect-error
    globalThis.performance = undefined
    try {
      const mod = await mockImport(
        () => import('../dist/esm/node/index.js'),
        [[() => import('../dist/esm/node/perf.js'), {}]],
      )
      LRU = mod.LRUCache
    } finally {
      globalThis.performance = performance
    }
  })
  runTests()
})
