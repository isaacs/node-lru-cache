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
