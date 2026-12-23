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
