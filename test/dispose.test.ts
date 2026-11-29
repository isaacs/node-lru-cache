import { assert, test } from 'ubqtest'
import { fixedClock } from './fixtures/clock.js'
import { LRUCache as LRU } from '../dist/esm/node/index.js'
import { LRUCache } from '../src/index.js'

test('disposal', () => {
  const disposed: any[] = []
  const c = new LRU({
    max: 5,
    dispose: (k, v, r) => disposed.push([k, v, r]),
  })
  for (let i = 0; i < 9; i++) {
    c.set(i, i)
  }
  assert.deepEqual(disposed, [
    [0, 0, 'evict'],
    [1, 1, 'evict'],
    [2, 2, 'evict'],
    [3, 3, 'evict'],
  ])
  assert.equal(c.size, 5)

  c.set(9, 9)
  assert.deepEqual(disposed, [
    [0, 0, 'evict'],
    [1, 1, 'evict'],
    [2, 2, 'evict'],
    [3, 3, 'evict'],
    [4, 4, 'evict'],
  ])

  disposed.length = 0
  c.set('asdf', 'foo')
  c.set('asdf', 'asdf')
  assert.deepEqual(disposed, [
    [5, 5, 'evict'],
    ['foo', 'asdf', 'set'],
  ])

  disposed.length = 0
  for (let i = 0; i < 5; i++) {
    c.set(i, i)
  }
  assert.deepEqual(disposed, [
    [6, 6, 'evict'],
    [7, 7, 'evict'],
    [8, 8, 'evict'],
    [9, 9, 'evict'],
    ['asdf', 'asdf', 'evict'],
  ])

  // dispose both old and current
  disposed.length = 0
  c.set('asdf', 'foo')
  c.delete('asdf')
  assert.deepEqual(disposed, [
    [0, 0, 'evict'],
    ['foo', 'asdf', 'delete'],
  ])

  // delete non-existing key, no disposal
  disposed.length = 0
  c.delete('asdf')
  assert.deepEqual(disposed, [])

  // delete via clear()
  disposed.length = 0
  c.clear()
  assert.deepEqual(disposed, [
    [1, 1, 'delete'],
    [2, 2, 'delete'],
    [3, 3, 'delete'],
    [4, 4, 'delete'],
  ])

  disposed.length = 0
  c.set(3, 3)
  assert.equal(c.get(3), 3)
  c.delete(3)
  assert.deepEqual(disposed, [[3, 3, 'delete']])

  // disposed because of being overwritten
  c.clear()
  disposed.length = 0
  for (let i = 0; i < 5; i++) {
    c.set(i, i)
  }
  c.set(2, 'two')
  assert.deepEqual(disposed, [[2, 2, 'set']])
  for (let i = 0; i < 5; i++) {
    assert.equal(c.get(i), i === 2 ? 'two' : i)
  }
  assert.deepEqual(disposed, [[2, 2, 'set']])

  c.noDisposeOnSet = true
  c.clear()
  disposed.length = 0
  for (let i = 0; i < 5; i++) {
    c.set(i, i)
  }
  c.set(2, 'two')
  for (let i = 0; i < 5; i++) {
    assert.equal(c.get(i), i === 2 ? 'two' : i)
  }
  assert.deepEqual(disposed, [])
})

test('noDisposeOnSet with delete()', () => {
  const disposed: [any, any][] = []
  const dispose = (v: any, k: any) => disposed.push([v, k])

  const c = new LRU({ max: 5, dispose, noDisposeOnSet: true })
  for (let i = 0; i < 5; i++) {
    c.set(i, i)
  }
  for (let i = 0; i < 4; i++) {
    c.set(i, `new ${i}`)
  }
  assert.deepEqual(disposed, [])
  c.delete(0)
  c.delete(4)
  assert.deepEqual(disposed, [
    ['new 0', 0],
    [4, 4],
  ])
  disposed.length = 0

  const d = new LRU({ max: 5, dispose })
  for (let i = 0; i < 5; i++) {
    d.set(i, i)
  }
  for (let i = 0; i < 4; i++) {
    d.set(i, `new ${i}`)
  }
  assert.deepEqual(disposed, [
    [0, 0],
    [1, 1],
    [2, 2],
    [3, 3],
  ])
  d.delete(0)
  d.delete(4)
  assert.deepEqual(disposed, [
    [0, 0],
    [1, 1],
    [2, 2],
    [3, 3],
    ['new 0', 0],
    [4, 4],
  ])
})

test('disposeAfter', () => {
  const c = new LRU({
    max: 5,
    disposeAfter: (v, k) => {
      if (k === 2) {
        // increment it every time it gets disposed, but only one time
        c.set(k, (v as number) + 1, { noDisposeOnSet: true })
      }
    },
  })

  for (let i = 0; i < 100; i++) {
    c.set(i, i)
  }
  assert.deepEqual(
    [...c.entries()],
    [
      [99, 99],
      [98, 98],
      [2, 21],
      [97, 97],
      [96, 96],
    ],
  )
  c.delete(2)
  assert.deepEqual(
    [...c.entries()],
    [
      [2, 22],
      [99, 99],
      [98, 98],
      [97, 97],
      [96, 96],
    ],
  )
  for (let i = 96; i < 100; i++) {
    c.set(i, i + 1)
  }
  assert.deepEqual(
    [...c.entries()],
    [
      [99, 100],
      [98, 99],
      [97, 98],
      [96, 97],
      [2, 22],
    ],
  )
  c.clear()
  assert.deepEqual([...c.entries()], [[2, 23]])
})

test('expiration reflected in dispose reason', async () => {
  const clock = fixedClock()
  await clock.tick(1)
  const disposes: [number, number, LRUCache.DisposeReason][] = []
  const c = new LRUCache<number, number>({
    ttl: 100,
    max: 5,
    dispose: (v, k, r) => disposes.push([k, v, r]),
  })
  c.set(1, 1)
  c.set(2, 2, { ttl: 10 })
  c.set(3, 3)
  c.set(4, 4)
  c.set(5, 5)
  assert.deepEqual(disposes, [])
  c.set(6, 6)
  assert.deepEqual(disposes, [[1, 1, 'evict']])
  c.delete(6)
  c.delete(5)
  c.delete(4)
  // test when it's the last one, and when it's not, because we
  // delete with cache.clear() when it's the only entry.
  assert.deepEqual(disposes, [
    [1, 1, 'evict'],
    [6, 6, 'delete'],
    [5, 5, 'delete'],
    [4, 4, 'delete'],
  ])
  await clock.tick(20)
  assert.equal(c.get(2), undefined)
  assert.deepEqual(disposes, [
    [1, 1, 'evict'],
    [6, 6, 'delete'],
    [5, 5, 'delete'],
    [4, 4, 'delete'],
    [2, 2, 'expire'],
  ])
  await clock.tick(200)
  assert.equal(c.get(3), undefined)
  assert.deepEqual(disposes, [
    [1, 1, 'evict'],
    [6, 6, 'delete'],
    [5, 5, 'delete'],
    [4, 4, 'delete'],
    [2, 2, 'expire'],
    [3, 3, 'expire'],
  ])
})
