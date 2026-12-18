import { assert, test } from 'ubqtest'
import { LRUCache } from '../src/index.js'

// get() during iteration moves the entry to the most recently used
// position. Each key must still be visited exactly once.

test('get during iteration visits each key one time', () => {
  const c = new LRUCache<number, number>({ max: 5 })
  for (let i = 0; i < 5; i++) c.set(i, i)

  const visited: number[] = []
  for (const k of c.keys()) {
    visited.push(k)
    c.get(k)
    if (visited.length > 10) throw new Error('infinite loop')
  }

  assert.deepEqual(
    visited.sort((a, b) => a - b),
    [0, 1, 2, 3, 4],
  )

  const d = new LRUCache<number, number>({ max: 5 })
  for (let i = 0; i < 5; i++) d.set(i, i)
  const seen: number[] = []
  d.forEach((_, k) => {
    seen.push(k)
    d.get(k)
    if (seen.length > 10) throw new Error('infinite loop')
  })
  assert.deepEqual(
    seen.sort((a, b) => a - b),
    [0, 1, 2, 3, 4],
    'forEach with get',
  )
})

test('get or set during reverse iteration visits each key one time', () => {
  const walks: [
    string,
    (c: LRUCache<number, number>, k: number) => void,
  ][] = [
    ['get', (c, k) => c.get(k)],
    ['set', (c, k) => c.set(k, k + 10)],
  ]
  for (const [name, touch] of walks) {
    const c = new LRUCache<number, number>({ max: 5 })
    for (let i = 0; i < 5; i++) c.set(i, i)
    const visited: number[] = []
    for (const k of c.rkeys()) {
      visited.push(k)
      touch(c, k)
      if (visited.length > 10) throw new Error('infinite loop')
    }
    assert.deepEqual(visited, [0, 1, 2, 3, 4], `rkeys with ${name}`)

    const d = new LRUCache<number, number>({ max: 5 })
    for (let i = 0; i < 5; i++) d.set(i, i)
    const seen: number[] = []
    d.rforEach((_, k) => {
      seen.push(k)
      touch(d, k)
    })
    assert.deepEqual(seen, [0, 1, 2, 3, 4], `rforEach with ${name}`)
  }
})

test('deleting the next key during reverse iteration skips only that key', () => {
  const c = new LRUCache<number, number>({ max: 5 })
  for (let i = 0; i < 5; i++) c.set(i, i)
  const visited: number[] = []
  for (const k of c.rkeys()) {
    visited.push(k)
    if (k === 1) c.delete(2)
  }
  assert.deepEqual(visited, [0, 1, 3, 4])
})

test('delete during iteration does not revisit a key', () => {
  const r = new LRUCache<number, number>({ max: 2 })
  r.set(0, 0).set(1, 1)
  const rvisited: number[] = []
  for (const key of r.rkeys()) {
    rvisited.push(key)
    if (key === 1) r.delete(key)
  }
  assert.deepEqual(rvisited, [0, 1])
  assert.deepEqual([...r.keys()], [0])

  const f = new LRUCache<number, number>({ max: 2 })
  f.set(0, 0).set(1, 1)
  f.delete(0)
  f.set(2, 2)
  const fvisited: number[] = []
  for (const key of f.keys()) {
    fvisited.push(key)
    if (key === 1) f.delete(key)
  }
  assert.deepEqual(fvisited, [2, 1])
  assert.deepEqual([...f.keys()], [2])
})

test('replacing the next key during reverse iteration skips only that key', () => {
  const c = new LRUCache<number, number>({ max: 5 })
  for (let i = 0; i < 5; i++) c.set(i, i)
  const visited: number[] = []
  for (const k of c.rkeys()) {
    visited.push(k)
    if (k === 1) {
      c.delete(2)
      c.set(99, 99)
    }
  }
  assert.deepEqual(visited, [0, 1, 3, 4, 99])
})

test('get and delete of the next key during reverse iteration', () => {
  const c = new LRUCache<number, number>({ max: 5 })
  for (let i = 0; i < 5; i++) c.set(i, i)
  const visited: number[] = []
  for (const k of c.rkeys()) {
    visited.push(k)
    c.get(k)
    if (k === 1) c.delete(2)
  }
  assert.deepEqual(visited, [0, 1, 3, 4])
})

test('deleting each later key during reverse iteration ends the walk', () => {
  const c = new LRUCache<number, number>({ max: 5 })
  for (let i = 0; i < 5; i++) c.set(i, i)
  const visited: number[] = []
  for (const k of c.rkeys()) {
    visited.push(k)
    if (k === 1) for (const d of [2, 3, 4]) c.delete(d)
  }
  assert.deepEqual(visited, [0, 1])
})
