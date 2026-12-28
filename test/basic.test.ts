import { createRequire } from 'module'
import { assert, mockImport, test } from 'ubqtest'
import { fixedClock } from './fixtures/clock.ts'
import { LRUCache as LRU } from '../dist/esm/node/index.js'
import { cleanStatus } from './fixtures/status.ts'
import { expose } from './fixtures/expose.ts'

test('verify require works as expected', async () => {
  const req = createRequire(import.meta.url)
  assert.equal(
    req.resolve('../'),
    req.resolve('../dist/commonjs/index.min.js'),
    'require resolves to expected module',
  )
  const { LRUCache } = await mockImport(
    () => import('../dist/esm/node/index.js'),
    [],
  )
  const { LRUCache: LRUCacheRaw } = await mockImport(
    () => import('lru-cache/raw'),
    [],
  )
  assert.equal(
    LRUCache.toString().split(/\r?\n/)[0]!.trim(),
    'class LRUCache {',
  )
  assert.equal(
    LRUCache.toString(),
    LRUCacheRaw.toString(),
    './raw endpoint is unminified',
  )
  const { LRUCache: LRUCacheMain } = await mockImport(
    () => import('lru-cache'),
    [],
  )
  const { LRUCache: LRUCacheMin } = await mockImport(
    // @ts-expect-error - the minified build has no types
    () => import('../dist/esm/node/index.min.js'),
    [],
  )
  assert.equal(LRUCacheMin.toString(), LRUCacheMain.toString())
})

test('basic operation', () => {
  const statuses: LRU.Status<any, any>[] = []
  const s = (): LRU.Status<any, any> => {
    const status: LRU.Status<any, any> = {}
    statuses.push(status)
    return status
  }

  //@ts-expect-error
  assert.throws(() => new LRU({ max: 10, perf: {} }), {
    name: 'TypeError',
    message: 'perf option must have a now() method if specified',
  })

  const c = new LRU<number | string | boolean, number | string>({
    max: 10,
    perf: Date,
  })
  assert.equal(c.perf, Date)
  for (let i = 0; i < 5; i++) {
    assert.equal(c.set(i, i, { status: s() }), c)
  }
  for (let i = 0; i < 5; i++) {
    assert.equal(c.get(i, { status: s() }), i)
  }
  assert.equal(c.size, 5)
  assert.snapshot([...c.entries()])
  assert.equal(
    c.getRemainingTTL(1),
    Infinity,
    'no ttl, so returns Infinity',
  )
  assert.equal(
    c.getRemainingTTL('not in cache'),
    0,
    'not in cache, no ttl',
  )

  for (let i = 5; i < 10; i++) {
    c.set(i, i, { status: s() })
  }
  // second time to get the update statuses
  for (let i = 5; i < 10; i++) {
    c.set(i, i, { status: s() })
  }
  assert.equal(c.size, 10)
  assert.snapshot([...c.entries()])

  for (let i = 0; i < 5; i++) {
    // this doesn't do anything, but shouldn't be a problem.
    c.get(i, { updateAgeOnGet: true, status: s() })
  }
  assert.equal(c.size, 10)
  assert.snapshot([...c.entries()])

  for (let i = 5; i < 10; i++) {
    c.get(i, { status: s() })
  }
  for (let i = 10; i < 15; i++) {
    c.set(i, i, { status: s() })
  }
  assert.equal(c.size, 10)
  assert.snapshot([...c.entries()])

  for (let i = 15; i < 20; i++) {
    c.set(i, i, { status: s() })
  }
  // got pruned and replaced
  assert.equal(c.size, 10)
  assert.snapshot([...c.entries()])

  for (let i = 0; i < 10; i++) {
    assert.equal(c.get(i, { status: s() }), undefined)
  }
  assert.snapshot([...c.entries()])

  for (let i = 0; i < 9; i++) {
    c.set(i, i)
  }
  assert.equal(c.size, 10)
  assert.equal(c.delete(19), true)
  assert.equal(c.delete(19), false)
  assert.equal(c.size, 9)
  c.set(10, 10, { status: s() })
  assert.equal(c.size, 10)

  c.clear()
  assert.equal(c.size, 0)
  for (let i = 0; i < 10; i++) {
    c.set(i, i, { status: s() })
  }
  assert.equal(c.size, 10)
  assert.equal(c.has(0, { status: s() }), true)
  assert.equal(c.size, 10)
  c.set(true, 'true', { status: s() })
  assert.equal(c.has(true, { status: s() }), true)
  assert.equal(c.get(true, { status: s() }), 'true')
  c.set(true, undefined)
  assert.equal(c.has(true, { status: s() }), false)

  assert.snapshot(statuses.map(cleanStatus), 'status tracking')
})

test('bad max values', () => {
  // @ts-expect-error
  assert.throws(() => new LRU(), Error)
  // @ts-expect-error
  assert.throws(() => new LRU(123), Error)
  // @ts-expect-error
  assert.throws(() => new LRU({}), Error)
  // @ts-expect-error
  assert.throws(() => new LRU(null), Error)
  assert.throws(() => new LRU({ max: -123 }), Error)
  assert.throws(() => new LRU({ max: 0 }), Error)
  assert.throws(() => new LRU({ max: 2.5 }), Error)
  assert.throws(() => new LRU({ max: Infinity }), Error)
  assert.throws(() => new LRU({ max: Number.MAX_SAFE_INTEGER * 2 }), Error)

  // ok to have a max of 0 if maxSize or ttl are set
  const sizeOnly = new LRU({ maxSize: 100 })

  // setting the size to invalid values
  assert.throws(() => sizeOnly.set('foo', 'bar'), TypeError)
  assert.throws(() => sizeOnly.set('foo', 'bar', { size: 0 }), TypeError)
  assert.throws(() => sizeOnly.set('foo', 'bar', { size: -1 }), TypeError)
  assert.throws(
    () =>
      sizeOnly.set('foo', 'bar', {
        sizeCalculation: () => -1,
      }),
    TypeError,
  )
  assert.throws(
    () =>
      sizeOnly.set('foo', 'bar', {
        sizeCalculation: () => 0,
      }),
    TypeError,
  )

  const ttlOnly = new LRU({ ttl: 1000, ttlAutopurge: true })
  // cannot set size when not tracking size
  assert.throws(() => ttlOnly.set('foo', 'bar', { size: 1 }), TypeError)
  assert.throws(() => ttlOnly.set('foo', 'bar', { size: 1 }), TypeError)

  const sizeTTL = new LRU({ maxSize: 100, ttl: 1000 })
  assert(sizeTTL instanceof LRU)
})

test('maxEntrySize larger than maxSize is rejected', () => {
  assert.throws(() => new LRU({ maxSize: 100, maxEntrySize: 200 }), {
    name: 'TypeError',
    message: 'maxEntrySize cannot be larger than maxSize',
  })
  assert.throws(
    () => new LRU({ maxSize: 100, maxEntrySize: 101 }),
    TypeError,
  )
  // equal or smaller per-entry limits remain valid
  assert(new LRU({ maxSize: 100, maxEntrySize: 100 }) instanceof LRU)
  assert(new LRU({ maxSize: 100, maxEntrySize: 50 }) instanceof LRU)
  // an explicit per-entry limit without a total size is still supported
  assert(new LRU({ max: 10, maxEntrySize: 50 }) instanceof LRU)
})

test('setting ttl with non-integer values', () => {
  assert.throws(() => new LRU({ max: 10, ttl: 10.5 }), TypeError)
  assert.throws(() => new LRU({ max: 10, ttl: -10 }), TypeError)
  // @ts-expect-error
  assert.throws(() => new LRU({ max: 10, ttl: 'banana' }), TypeError)
  assert.throws(() => new LRU({ max: 10, ttl: Infinity }), TypeError)
  assert.throws(() => new LRU({ max: 10, ttl: NaN }), TypeError)
})

test('setting per-entry ttl with non-integer values', async () => {
  const c = new LRU<string, number>({ max: 10, ttl: 1000 })
  for (const ttl of [10.5, -10, Infinity, NaN]) {
    assert.throws(() => c.set('k', 1, { ttl }), TypeError)
  }
  // @ts-expect-error
  assert.throws(() => c.set('k', 1, { ttl: 'banana' }), TypeError)
  // a rejected set does not store anything
  assert.equal(c.has('k'), false)
  // 0 still means no ttl, and a valid ttl still works
  c.set('k', 1, { ttl: 0 })
  assert.equal(c.getRemainingTTL('k'), Infinity)
  c.set('k', 1, { ttl: 100 })
  assert.equal(c.get('k'), 1)

  // load() rejects a bad ttl without clearing the cache
  assert.throws(() => c.load([['x', { value: 2, ttl: NaN }]]), TypeError)
  assert.equal(c.get('k'), 1)
  c.load([
    ['x', { value: 2, ttl: 0 }],
    ['y', { value: 3, ttl: 100 }],
  ])
  assert.equal(c.get('x'), 2)
  assert.equal(c.get('y'), 3)

  // fetch() and memo() ttl options are validated the same way
  const f = new LRU<string, number>({
    max: 10,
    fetchMethod: async () => 1,
  })
  await assert.rejects(f.fetch('k', { ttl: NaN }), TypeError)
  const m = new LRU<string, number>({
    max: 10,
    memoMethod: () => 1,
  })
  assert.throws(() => m.memo('k', { ttl: -1 }), TypeError)
  assert.equal(m.memo('k', { ttl: 100 }), 1)
})

test('setting maxSize with non-integer values', () => {
  assert.throws(() => new LRU({ max: 10, maxSize: 10.5 }), TypeError)
  assert.throws(() => new LRU({ max: 10, maxSize: -10 }), TypeError)
  assert.throws(() => new LRU({ max: 10, maxEntrySize: 10.5 }), TypeError)
  assert.throws(() => new LRU({ max: 10, maxEntrySize: -10 }), TypeError)
  assert.throws(
    // @ts-expect-error
    () => new LRU({ max: 10, maxEntrySize: 'banana' }),
    TypeError,
  )
  assert.throws(
    () => new LRU({ max: 10, maxEntrySize: Infinity }),
    TypeError,
  )
  assert.throws(() => new LRU({ max: 10, maxEntrySize: NaN }), TypeError)
  assert.throws(
    () => new LRU({ maxSize: 100, maxEntrySize: NaN }),
    TypeError,
  )
  // @ts-expect-error
  assert.throws(() => new LRU({ max: 10, maxSize: 'banana' }), TypeError)
  assert.throws(() => new LRU({ max: 10, maxSize: Infinity }), TypeError)
})

test('bad sizeCalculation', () => {
  assert.throws(() => {
    // @ts-expect-error
    new LRU({ max: 1, sizeCalculation: true })
  }, TypeError)
  assert.throws(() => {
    // @ts-expect-error
    new LRU({ max: 1, maxSize: 1, sizeCalculation: true })
  }, TypeError)
})

test('delete from middle, reuses that index', () => {
  const c = new LRU({ max: 5 })
  for (let i = 0; i < 5; i++) {
    c.set(i, i)
  }
  c.delete(2)
  c.set(5, 5)
  assert.deepEqual(expose(c).valList, [0, 1, 5, 3, 4])
})

test('peek does not disturb order', () => {
  const c = new LRU({ max: 5 })
  for (let i = 0; i < 5; i++) {
    c.set(i, i)
  }
  assert.equal(c.peek(2), 2)
  assert.deepEqual([...c.values()], [4, 3, 2, 1, 0])
})

test('re-use key before initial fill completed', () => {
  const statuses: LRU.Status<number, {}>[] = []
  const s = (): LRU.Status<number, {}> => {
    const status: LRU.Status<number, {}> = {}
    statuses.push(status)
    return status
  }

  const c = new LRU<number, {}>({ max: 5 })
  c.set(0, 0, { status: s() })
  c.set(1, 1, { status: s() })
  c.set(2, 2, { status: s() })
  c.set(1, 2, { status: s() })
  c.set(3, 3, { status: s() })
  assert.deepEqual(
    [...c.entries()],
    [
      [3, 3],
      [1, 2],
      [2, 2],
      [0, 0],
    ],
  )
  assert.snapshot(statuses.map(cleanStatus))
})

test('peek tests', async () => {
  const clock = fixedClock()
  const c = new LRU<number, number>({
    max: 10,
    ttl: 100,
    async fetchMethod(k) {
      await new Promise<void>(res => setTimeout(res, 10))
      return k * 1000
    },
  })
  c.set(1, 10)
  await clock.tick(20)
  c.set(2, 20)
  await clock.tick(30)
  c.set(3, 30)
  await clock.tick(40)
  c.set(4, 40)
  await clock.tick(50)
  c.set(4, 50)
  const s1: LRU.Status<number, number> = {}
  assert.equal(c.peek(1, { status: s1 }), undefined)
  assert.equal(s1.peek, 'stale')

  const s2: LRU.Status<number, number> = {}
  assert.equal(c.peek(999, { status: s2 }), undefined)
  assert.equal(s2.peek, 'miss')

  const s3: LRU.Status<number, number> = {}
  assert.equal(c.peek(1, { allowStale: true, status: s3 }), 10)
  assert.equal(s3.peek, 'hit')

  const s4: LRU.Status<number, number> = {}
  const p = c.fetch(5, { status: s4 })

  const s5: LRU.Status<number, number> = {}
  assert.equal(c.peek(5, { status: s5 }), undefined)
  assert.equal(s5.peek, 'miss')

  await clock.tick(20)
  assert.equal(await p, 5000)
  await clock.tick(200)
  const p2 = c.fetch(5)
  assert.equal(c.peek(5, { status: s5 }), undefined)
  assert.equal(s5.peek, 'stale')
  assert.equal(c.peek(5, { status: s5, allowStale: true }), 5000)
  assert.equal(s5.peek, 'hit')
  await clock.tick(100)
  assert.equal(await p2, 5000)
})

test('max above 2**16 uses a larger index type', () => {
  const max = 2 ** 16 + 1
  const c = new LRU<number, number>({ max })
  for (let i = 0; i <= max; i++) {
    c.set(i, i)
  }
  assert.equal(c.size, max)
  assert.equal(c.has(0), false)
  assert.equal(c.get(1), 1)
  assert.equal(c.get(max), max)
})

test('a numeric option that is not a number is rejected', () => {
  const fetchMethod = async () => 1
  for (const value of [NaN, null, '', false, true, '5', {}, []]) {
    const name = Number.isNaN(value) ? 'NaN' : JSON.stringify(value)
    const options: Record<string, unknown>[] = [
      { max: value, ttl: 10 },
      { max: 10, ttl: value },
      { max: 10, maxSize: value },
      { max: 10, maxEntrySize: value },
      { maxSize: 10, maxEntrySize: value },
      { max: 10, backgroundFetchSize: value },
      { max: 10, fetchMethod, staleFetchTimeout: value },
    ]
    for (const o of options) {
      const option = Object.keys(o).find(k => Object.is(o[k], value))
      assert.throws(
        () =>
          new LRU(o as unknown as LRU.Options<number, number, unknown>),
        TypeError,
        `${option}: ${name}`,
      )
    }
  }
  // undefined means that the option is not set
  const c = new LRU({
    max: 10,
    ttl: undefined,
    maxSize: undefined,
    maxEntrySize: undefined,
    backgroundFetchSize: undefined,
    staleFetchTimeout: undefined,
    fetchMethod,
  })
  assert.equal(c.ttl, 0)
  assert.equal(c.maxSize, 0)
  assert.equal(c.maxEntrySize, 0)
  assert.equal(c.backgroundFetchSize, 1)
  assert.equal(c.staleFetchTimeout, 0)
})
