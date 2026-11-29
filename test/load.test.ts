import { assert, test } from 'ubqtest'
import { LRUCache as LRU } from '../dist/esm/node/index.js'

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
