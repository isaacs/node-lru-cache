// https://github.com/isaacs/node-lru-cache/issues/278
import { assert, test } from 'ubqtest'
import { LRUCache as LRU } from '../dist/esm/node/index.js'
test('delete each key during reverse iteration', () => {
  const lru = new LRU<string, string>({
    maxSize: 2,
    sizeCalculation: () => 1,
  })
  lru.set('x', 'x')
  lru.set('y', 'y')
  for (const key of lru.rkeys()) {
    lru.delete(key)
  }
  assert.equal(lru.size, 0)
})
