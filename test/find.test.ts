import { assert, test } from 'ubqtest'
import { LRUCache as LRU } from '../dist/esm/node/index.js'

test('find with stale values and a pending fetch', async () => {
  const resolves: Record<
    number,
    (v: { value: number } | Promise<{ value: number }>) => void
  > = {}
  const c = new LRU<number, { value: number }>({
    max: 5,
    ttl: 1,
    fetchMethod: k =>
      new Promise<{ value: number }>(res => (resolves[k] = res)),
    allowStale: true,
    noDeleteOnStaleGet: true,
  })

  for (let i = 0; i < 9; i++) {
    c.set(i, { value: i })
  }

  const p = c.fetch(8, { forceRefresh: true })

  assert.equal(
    c.find(o => o.value === 4),
    c.get(4),
  )

  assert.equal(
    c.find(o => o.value === 9),
    undefined,
  )

  assert.deepEqual(
    c.find(o => o.value === 8),
    { value: 8 },
  )

  resolves[8]?.({ value: 10 })

  await new Promise(setImmediate)
    .then(() => p)
    .then(() => {
      assert.deepEqual(
        c.find(o => o.value === 10),
        c.get(8),
      )
    })

  const p99 = c.fetch(99)
  assert.equal(
    c.find(o => o.value === 99),
    undefined,
  )
  resolves[99]?.({ value: 99 })
  assert.equal(
    c.find(o => o.value === 99),
    undefined,
  )
  await new Promise(setImmediate)
    .then(() => p99)
    .then(() => {
      assert.deepEqual(
        c.find(o => o.value === 99),
        { value: 99 },
      )
      assert.equal(
        c.find(o => o.value === 99),
        c.get(99),
      )
    })
})

test('find respects getOptions.allowStale override', () => {
  let now = 1000
  const perf = { now: () => now }

  // allowStale: false cache with { allowStale: true } override
  const c1 = new LRU<string, number>({
    max: 10,
    ttl: 100,
    ttlResolution: 0,
    perf,
  })
  c1.set('a', 42)
  now = 1200
  assert.equal(
    c1.find(v => v === 42),
    undefined,
  )
  assert.equal(
    c1.find(v => v === 42, { allowStale: true }),
    42,
  )

  // allowStale: true cache with { allowStale: false } override
  const c2 = new LRU<string, { group: string; id: number }>({
    max: 10,
    ttl: 100,
    allowStale: true,
    ttlResolution: 0,
    perf,
  })
  now = 1000
  c2.set('fresh', { group: 'g', id: 1 }, { ttl: 1000 })
  c2.set('stale', { group: 'g', id: 2 }, { ttl: 50 })
  now = 1100
  assert.deepEqual(
    c2.find(v => v.group === 'g', { allowStale: false }),
    { group: 'g', id: 1 },
  )
})

test('find returns the matched value when the callback evicts it', () => {
  const c = new LRU<string, number>({ max: 1 })
  c.set('matched', 1)

  const found = c.find((value, key, cache) => {
    assert.equal(key, 'matched')
    assert.equal(value, 1)
    cache.set('replacement', 2)
    return true
  })

  assert.equal(found, 1)
  assert.deepEqual([...c.entries()], [['replacement', 2]])
})

test('find returns the matched value when the callback overwrites it', () => {
  const c = new LRU<string, number>({ max: 2 })
  c.set('matched', 1)

  const found = c.find((value, key, cache) => {
    cache.set(key, 2)
    return value === 1
  })

  assert.equal(found, 1)
  assert.equal(c.peek('matched'), 2)
})

test('find refreshes a matching entry that the callback leaves in place', () => {
  let now = 100
  const c = new LRU<number, number>({
    max: 3,
    ttl: 100,
    ttlResolution: 0,
    perf: { now: () => now },
  })
  c.set(NaN, NaN).set(1, 1)
  now = 120

  const found = c.find(
    (value, _key, cache) => {
      if (!Number.isNaN(value)) return false
      cache.set(2, 2)
      return true
    },
    { updateAgeOnGet: true },
  )

  assert.equal(found, NaN)
  assert.equal(c.getRemainingTTL(NaN), 100)
  assert.deepEqual([...c.keys()], [NaN, 2, 1])
})

test('find returns stale value when callback purges it during a refresh', async () => {
  let now = 100
  let resolveFetch!: (value: number) => void
  const c = new LRU<string, number>({
    max: 1,
    ttl: 100,
    ttlResolution: 0,
    perf: { now: () => now },
    fetchMethod: () => new Promise(resolve => (resolveFetch = resolve)),
  })
  c.set('key', 1)
  now = 201
  const pending = c.fetch('key')

  const found = c.find(
    (value, _key, cache) => {
      assert.equal(cache.purgeStale(), true)
      return value === 1
    },
    { allowStale: true },
  )
  resolveFetch(2)
  assert.equal(await pending, 2)

  assert.equal(found, 1)
  assert.equal(c.peek('key'), 2)
})
