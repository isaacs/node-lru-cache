import { assert, test } from 'ubqtest'
import { fixedClock } from './fixtures/clock.js'
import { LRUCache as LRU } from '../dist/esm/node/index.js'

test('onInsert', () => {
  const inserted: any[] = []
  const c = new LRU({
    max: 5,
    onInsert: (v, k, r) => inserted.push([v, k, r]),
  })

  for (let i = 0; i < 5; i++) {
    c.set(i, i)
  }
  assert.deepEqual(inserted, [
    [0, 0, 'add'],
    [1, 1, 'add'],
    [2, 2, 'add'],
    [3, 3, 'add'],
    [4, 4, 'add'],
  ])
})

test('onInsert with replace', () => {
  const inserted: any[] = []
  const c = new LRU({
    max: 5,
    onInsert: (v, k, r) => inserted.push([v, k, r]),
  })

  c.set(1, 1)
  c.set(2, 2)
  c.set(1, 'one')

  assert.deepEqual(inserted, [
    [1, 1, 'add'],
    [2, 2, 'add'],
    ['one', 1, 'replace'],
  ])
})

test('onInsert with value === undefined', () => {
  const inserted: any[] = []
  const c = new LRU({
    max: 5,
    onInsert: (v, k, r) => inserted.push([v, k, r]),
  })

  c.set(1, 1)
  c.set(1, undefined)
  c.set(2, undefined)
  assert.deepEqual(inserted, [[1, 1, 'add']])
})

test('onInsert with update (same value)', () => {
  const inserted: any[] = []
  const c = new LRU({
    max: 5,
    onInsert: (v, k, r) => inserted.push([v, k, r]),
  })

  c.set(1, 1)
  c.set(1, 1) // update with the same value

  assert.deepEqual(inserted, [
    [1, 1, 'add'],
    [1, 1, 'update'],
  ])
})

test('no onInsert for background fetch promises', async () => {
  const clock = fixedClock()
  const inserted: [string, string, LRU.InsertReason][] = []
  const c = new LRU<string, string>({
    max: 5,
    onInsert: (v, k, r) => inserted.push([v, k, r]),
    fetchMethod: async x => x,
    ttl: 10,
  })
  c.set('y', 'Y')
  assert.deepEqual(inserted, [['Y', 'y', 'add']])
  c.set('z', 'Z')
  assert.deepEqual(inserted, [
    ['Y', 'y', 'add'],
    ['Z', 'z', 'add'],
  ])
  const x = await c.fetch('x')
  const y = await c.fetch('y')
  await clock.tick(50)
  const z = await c.fetch('z')
  assert.equal(x, 'x')
  assert.equal(y, 'Y')
  assert.equal(z, 'z')
  assert.deepEqual<unknown>(
    new Set(inserted),
    new Set([
      ['Y', 'y', 'add'],
      ['Z', 'z', 'add'],
      ['x', 'x', 'add'],
      ['z', 'z', 'replace'],
    ]),
  )
})
