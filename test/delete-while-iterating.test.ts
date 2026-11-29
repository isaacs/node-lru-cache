import { assert, beforeEach, test } from 'ubqtest'
import { LRUCache as LRU } from '../dist/esm/node/index.js'

let c: LRU<number, number>
beforeEach(() => {
  c = new LRU<number, number>({ max: 5 })
  c.set(0, 0)
  c.set(1, 1)
  c.set(2, 2)
  c.set(3, 3)
  c.set(4, 4)
})

test('delete evens', () => {
  assert.deepEqual([...c.keys()], [4, 3, 2, 1, 0])

  for (const k of c.keys()) {
    if (k % 2 === 0) {
      c.delete(k)
    }
  }

  assert.deepEqual([...c.keys()], [3, 1])
})

test('delete odds', () => {
  assert.deepEqual([...c.keys()], [4, 3, 2, 1, 0])

  for (const k of c.keys()) {
    if (k % 2 === 1) {
      c.delete(k)
    }
  }

  assert.deepEqual([...c.keys()], [4, 2, 0])
})

test('rdelete evens', () => {
  assert.deepEqual([...c.keys()], [4, 3, 2, 1, 0])

  for (const k of c.rkeys()) {
    if (k % 2 === 0) {
      c.delete(k)
    }
  }

  assert.deepEqual([...c.keys()], [3, 1])
})

test('rdelete odds', () => {
  assert.deepEqual([...c.keys()], [4, 3, 2, 1, 0])

  for (const k of c.rkeys()) {
    if (k % 2 === 1) {
      c.delete(k)
    }
  }

  assert.deepEqual([...c.keys()], [4, 2, 0])
})

test('delete two of them', () => {
  assert.deepEqual([...c.keys()], [4, 3, 2, 1, 0])
  for (const k of c.keys()) {
    if (k === 3) {
      c.delete(3)
      c.delete(4)
    } else if (k === 1) {
      c.delete(1)
      c.delete(0)
    }
  }
  assert.deepEqual([...c.keys()], [2])
})

test('rdelete two of them', () => {
  assert.deepEqual([...c.keys()], [4, 3, 2, 1, 0])
  for (const k of c.rkeys()) {
    if (k === 3) {
      c.delete(3)
      c.delete(4)
    } else if (k === 1) {
      c.delete(1)
      c.delete(0)
    }
  }
  assert.deepEqual([...c.keys()], [2])
})
