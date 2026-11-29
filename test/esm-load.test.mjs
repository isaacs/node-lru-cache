import { assert, test } from 'ubqtest'
import { LRUCache } from '../dist/esm/node/index.js'
test('load from ESM and evict', () => {
  const c = new LRUCache({ max: 2 })
  assert(c instanceof LRUCache)
  c.set(1, 1)
  c.set(2, 2)
  c.set(3, 3)
  assert.equal(c.get(1), undefined)
  assert.equal(c.get(2), 2)
  assert.equal(c.get(3), 3)
})
