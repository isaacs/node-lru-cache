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

test('info and status report TTL when start time is 0', () => {
  let now = 0
  const c = new LRUCache<number, number>({
    max: 2,
    ttl: 10,
    ttlResolution: 0,
    perf: { now: () => now },
  })
  const setStatus: LRUCache.Status<number, number> = {}
  c.set(1, 10, { status: setStatus })
  assert.equal(setStatus.ttl, 10)
  assert.equal(setStatus.start, 0)
  assert.equal(setStatus.remainingTTL, 10)

  now = 3
  const info = c.info(1)
  assert.match(info, {
    value: 10,
    ttl: 7,
    start: any.number,
  })

  const getStatus: LRUCache.Status<number, number> = {}
  assert.equal(c.get(1, { status: getStatus }), 10)
  assert.equal(getStatus.ttl, 10)
  assert.equal(getStatus.start, 0)
  assert.equal(getStatus.remainingTTL, 7)

  const hasStatus: LRUCache.Status<number, number> = {}
  assert.equal(c.has(1, { status: hasStatus }), true)
  assert.equal(hasStatus.ttl, 10)
  assert.equal(hasStatus.start, 0)
  assert.equal(hasStatus.remainingTTL, 7)
})
