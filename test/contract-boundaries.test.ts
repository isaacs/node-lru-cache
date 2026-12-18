import { assert, test } from 'ubqtest'
import { LRUCache } from '../dist/esm/node/index.js'

// https://github.com/isaacs/node-lru-cache/issues/427

test('a replacement larger than maxEntrySize deletes only that key', () => {
  const c = new LRUCache<string, string>({
    max: 3,
    maxSize: 5,
    maxEntrySize: 2,
  })
  c.set('a', 'old', { size: 1 })
  c.set('b', 'peer', { size: 2 })
  c.set('a', 'oversize', { size: 3 })
  assert.equal(c.has('a'), false, 'the old value is deleted')
  assert.deepEqual([...c], [['b', 'peer']], 'the other key remains')
  assert.equal(c.calculatedSize, 2)
  c.set('a', 'reused', { size: 2 })
  assert.equal(c.calculatedSize, 4, 'size tracking is still correct')
})

test('has() does not update recency, set() of the same value does', () => {
  const c = new LRUCache<string, number>({ max: 2 })
  c.set('a', 1).set('b', 2)
  c.has('a')
  c.set('c', 3)
  assert.deepEqual(
    [...c],
    [
      ['c', 3],
      ['b', 2],
    ],
    'has() does not update recency',
  )
  c.clear()
  c.set('a', 1).set('b', 2).set('a', 1).set('c', 3)
  assert.deepEqual(
    [...c],
    [
      ['c', 3],
      ['a', 1],
    ],
    'set() of the same value updates recency',
  )
})
