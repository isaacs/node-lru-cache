import { assert, test } from 'ubqtest'
import { LRUCache as LRU } from '../dist/esm/node/index.js'
import { fixedClock } from './fixtures/clock.ts'

test('load a dump into a second cache', () => {
  const c = new LRU<number, number>({ max: 5 })
  for (let i = 0; i < 9; i++) {
    c.set(i, i)
  }

  const d = new LRU(c)
  d.load(c.dump())

  assert.deepEqual(d, c)
})

test('loading TTL entries does not mutate the reusable dump', () => {
  const source = new LRU<string, string>({ max: 5, ttl: 60_000 })
  source.set('key', 'value')
  const entries = source.dump()
  const snapshot = structuredClone(entries)
  const first = new LRU<string, string>({ max: 5 })
  const second = new LRU<string, string>({ max: 5 })

  first.load(entries)
  assert.deepEqual(
    entries,
    snapshot,
    'preserves portable timestamps in the input',
  )
  second.load(entries)
  assert.equal(first.get('key'), 'value')
  assert.equal(second.get('key'), 'value')
  assert(second.getRemainingTTL('key') > 0)
})

test('loading an entry started at the Unix epoch preserves its age', async () => {
  const clock = fixedClock(0)
  const source = new LRU<string, string>({ max: 5, ttl: 10 })
  source.set('key', 'value')
  const entries = source.dump()
  assert.equal(entries[0]?.[1].start, 0)

  await clock.tick(4)
  const restored = new LRU<string, string>({
    max: 5,
    perf: { now: () => clock.now + 100 },
  })
  restored.load(entries)

  assert.equal(restored.getRemainingTTL('key'), 6)
  assert.equal(restored.get('key'), 'value')
  await clock.tick(7)
  assert.equal(restored.get('key'), undefined)
})

test('autopurge uses the remaining ttl after load', async () => {
  const clock = fixedClock()
  const source = new LRU<string, number>({ max: 2 })
  source.set('fresh', 1, { ttl: 1000 })
  source.set('old', 2, { ttl: 100 })
  const entries = source.dump()

  await clock.tick(90)
  const restored = new LRU<string, number>({
    max: 2,
    ttlAutopurge: true,
    ttlResolution: 0,
  })
  restored.load(entries)
  assert.equal(restored.getRemainingTTL('old'), 10)
  await clock.tick(10)
  assert.equal(restored.size, 2, 'still fresh at the ttl boundary')
  await clock.tick(1)
  assert.equal(restored.size, 1, 'purged without a read')
  restored.set('new', 3)
  assert.equal(restored.get('fresh'), 1, 'kept the live entry')
})

test('autopurge handles due and expired entries but skips ttl: 0', async () => {
  const clock = fixedClock(100)
  const c = new LRU<string, number>({
    max: 3,
    ttlAutopurge: true,
    ttlResolution: 0,
  })
  c.set('due', 1, { ttl: 100, start: 0 })
  c.set('expired', 2, { ttl: 50, start: 0 })
  c.set('permanent', 3, { ttl: 0, start: 0 })
  await clock.tick(1)
  assert.equal(c.size, 1)
  assert.equal(c.get('permanent'), 3)
})
