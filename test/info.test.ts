import { any, assert, test } from 'ubqtest'
import { LRUCache } from '../dist/esm/node/index.js'

test('just kv', () => {
  const c = new LRUCache<number, number>({ max: 2 })
  c.set(1, 10)
  c.set(2, 20)
  c.set(3, 30)
  assert.equal(c.info(1), undefined)
  assert.deepEqual(c.info(2), { value: 20 })
  assert.deepEqual(c.info(3), { value: 30 })
})

test('other info', () => {
  const c = new LRUCache<number, number>({
    max: 2,
    ttl: 1000,
    maxSize: 10000,
  })
  c.set(1, 10, { size: 100 })
  c.set(2, 20, { size: 200 })
  c.set(3, 30, { size: 300 })
  assert.equal(c.info(1), undefined)
  assert.match(c.info(2), {
    value: 20,
    size: 200,
    ttl: any.number,
    start: any.number,
  })
  assert.match(c.info(3), {
    value: 30,
    size: 300,
    ttl: any.number,
    start: any.number,
  })
})

test('info during a pending fetch', async () => {
  let finish!: (v: number) => void
  const c = new LRUCache<number, number>({
    max: 2,
    fetchMethod: () => new Promise<number>(res => (finish = res)),
  })
  const miss = c.fetch(1)
  assert.equal(c.info(1), undefined, 'no value yet')
  finish(10)
  assert.equal(await miss, 10)
  assert.deepEqual(c.info(1), { value: 10 })
  const refresh = c.fetch(1, { forceRefresh: true })
  assert.deepEqual(c.info(1), { value: 10 }, 'previous value')
  finish(11)
  assert.equal(await refresh, 11)
  assert.deepEqual(c.info(1), { value: 11 })
})
