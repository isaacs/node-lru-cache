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
