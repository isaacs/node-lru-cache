import { assert, test } from 'ubqtest'
import { LRUCache as LRU } from '../dist/esm/node/index.js'

import { cleanStatus } from './fixtures/status.js'
import { expose } from './fixtures/expose.js'

const checkSize = (c: LRU<any, any>) => {
  const e = expose(c)
  const sizes = e.sizes
  if (!sizes) throw new Error('no sizes??')
  const { calculatedSize, maxSize } = c
  const sum = [...sizes].reduce((a, b) => a + b, 0)
  if (sum !== calculatedSize) {
    console.error({ sum, calculatedSize, sizes }, c, e)
    throw new Error('calculatedSize does not equal sum of sizes')
  }
  if (calculatedSize > maxSize) {
    throw new Error('max size exceeded')
  }
}

test('store strings, size = length', () => {
  const c = new LRU<any, string>({
    max: 100,
    maxSize: 100,
    sizeCalculation: n => n.length,
  })

  checkSize(c)
  c.set(5, 'x'.repeat(5))
  checkSize(c)
  c.set(10, 'x'.repeat(10))
  checkSize(c)
  c.set(20, 'x'.repeat(20))
  checkSize(c)
  assert.equal(c.calculatedSize, 35)
  c.delete(20)
  checkSize(c)
  assert.equal(c.calculatedSize, 15)
  c.delete(5)
  checkSize(c)
  assert.equal(c.calculatedSize, 10)
  c.clear()
  checkSize(c)
  assert.equal(c.calculatedSize, 0)

  const s = 'x'.repeat(10)
  for (let i = 0; i < 5; i++) {
    c.set(i, s)
    checkSize(c)
  }
  assert.equal(c.calculatedSize, 50)

  // the big item goes in, but triggers a prune
  // we don't preemptively prune until we *cross* the max
  c.set('big', 'x'.repeat(100))
  checkSize(c)
  assert.equal(c.calculatedSize, 100)
  // override the size on set
  c.set('big', 'y'.repeat(100), { sizeCalculation: () => 10 })
  checkSize(c)
  assert.equal(c.size, 1)
  checkSize(c)
  assert.equal(c.calculatedSize, 10)
  checkSize(c)
  c.delete('big')
  checkSize(c)
  assert.equal(c.size, 0)
  assert.equal(c.calculatedSize, 0)

  c.set('repeated', 'i'.repeat(10))
  checkSize(c)
  c.set('repeated', 'j'.repeat(10))
  checkSize(c)
  c.set('repeated', 'i'.repeat(10))
  checkSize(c)
  c.set('repeated', 'j'.repeat(10))
  checkSize(c)
  c.set('repeated', 'i'.repeat(10))
  checkSize(c)
  c.set('repeated', 'j'.repeat(10))
  checkSize(c)
  c.set('repeated', 'i'.repeat(10))
  checkSize(c)
  c.set('repeated', 'j'.repeat(10))
  checkSize(c)
  assert.equal(c.size, 1)
  assert.equal(c.calculatedSize, 10)
  assert.equal(c.get('repeated'), 'j'.repeat(10))
  assert.snapshot(c.dump(), 'dump')
})

test('bad size calculation fn throws on set()', () => {
  const c = new LRU({
    max: 5,
    maxSize: 5,
    // @ts-expect-error
    sizeCalculation: () => {
      return 'asdf'
    },
  })
  assert.throws(() => c.set(1, '1'.repeat(100)), {
    message: 'sizeCalculation return invalid (expect positive integer)',
  })
  assert.throws(() => {
    // @ts-expect-error
    c.set(1, '1', { size: 'asdf', sizeCalculation: null })
  }, /invalid size value \(must be positive integer\)/)
  assert.throws(
    () => {
      // @ts-expect-error
      c.set(1, '1', { sizeCalculation: 'asdf' })
    },
    { message: 'sizeCalculation must be a function' },
  )
})

test('delete while empty, or missing key, is no-op', () => {
  const c = new LRU({ max: 5, maxSize: 10, sizeCalculation: () => 2 })
  checkSize(c)
  c.set(1, 1)
  checkSize(c)
  assert.equal(c.size, 1)
  assert.equal(c.calculatedSize, 2)
  c.clear()
  checkSize(c)
  assert.equal(c.size, 0)
  assert.equal(c.calculatedSize, 0)
  c.delete(1)
  checkSize(c)
  assert.equal(c.size, 0)
  assert.equal(c.calculatedSize, 0)

  c.set(1, 1)
  checkSize(c)
  c.set(1, 1)
  checkSize(c)
  c.set(1, 1)
  checkSize(c)
  assert.equal(c.size, 1)
  assert.equal(c.calculatedSize, 2)
  c.delete(99)
  checkSize(c)
  assert.equal(c.size, 1)
  assert.equal(c.calculatedSize, 2)
  c.delete(1)
  checkSize(c)
  assert.equal(c.size, 0)
  assert.equal(c.calculatedSize, 0)
  c.delete(1)
  checkSize(c)
  assert.equal(c.size, 0)
  assert.equal(c.calculatedSize, 0)
})

test('large item falls out of cache, sizes are kept correct', () => {
  const statuses: LRU.Status<number, number>[] = []
  const s = (): LRU.Status<number, number> => {
    const status: LRU.Status<number, number> = {}
    statuses.push(status)
    return status
  }

  const c = new LRU<number, number>({
    maxSize: 10,
    sizeCalculation: () => 100,
  })
  const sizes = expose(c).sizes

  checkSize(c)
  assert.equal(c.size, 0)
  assert.equal(c.calculatedSize, 0)
  assert.deepEqual([...(sizes ?? [])], [])

  c.set(2, 2, { size: 2, status: s() })
  checkSize(c)
  assert.equal(c.size, 1)
  assert.equal(c.calculatedSize, 2)
  assert.deepEqual([...(sizes ?? [])], [2])

  c.delete(2)
  checkSize(c)
  assert.equal(c.size, 0)
  assert.equal(c.calculatedSize, 0)
  assert.deepEqual([...(sizes ?? [])], [0])

  c.set(1, 1, { status: s() })
  checkSize(c)
  assert.equal(c.size, 0)
  assert.equal(c.calculatedSize, 0)
  assert.deepEqual([...(sizes ?? [])], [0])

  c.set(3, 3, { size: 3, status: s() })
  checkSize(c)
  assert.equal(c.size, 1)
  assert.equal(c.calculatedSize, 3)
  assert.deepEqual([...(sizes ?? [])], [3])

  c.set(4, 4, { status: s() })
  checkSize(c)
  assert.equal(c.size, 1)
  assert.equal(c.calculatedSize, 3)
  assert.deepEqual([...(sizes ?? [])], [3])

  assert.snapshot(statuses.map(cleanStatus), 'status updates')
})

test('large item falls out of cache because maxEntrySize', () => {
  const statuses: LRU.Status<number, number>[] = []
  const s = (): LRU.Status<number, number> => {
    const status: LRU.Status<number, number> = {}
    statuses.push(status)
    return status
  }

  const c = new LRU<number, number>({
    maxSize: 1000,
    maxEntrySize: 10,
    sizeCalculation: () => 100,
  })
  const sizes = expose(c).sizes

  checkSize(c)
  assert.equal(c.size, 0)
  assert.equal(c.calculatedSize, 0)
  assert.deepEqual([...(sizes ?? [])], [])

  c.set(2, 2, { size: 2, status: s() })
  checkSize(c)
  assert.equal(c.size, 1)
  assert.equal(c.calculatedSize, 2)
  assert.deepEqual([...(sizes ?? [])], [2])

  c.delete(2)
  checkSize(c)
  assert.equal(c.size, 0)
  assert.equal(c.calculatedSize, 0)
  assert.deepEqual([...(sizes ?? [])], [0])

  c.set(1, 1, { status: s() })
  checkSize(c)
  assert.equal(c.size, 0)
  assert.equal(c.calculatedSize, 0)
  assert.deepEqual([...(sizes ?? [])], [0])

  c.set(3, 3, { size: 3, status: s() })
  checkSize(c)
  assert.equal(c.size, 1)
  assert.equal(c.calculatedSize, 3)
  assert.deepEqual([...(sizes ?? [])], [3])

  c.set(4, 4, { status: s() })
  checkSize(c)
  assert.equal(c.size, 1)
  assert.equal(c.calculatedSize, 3)
  assert.deepEqual([...(sizes ?? [])], [3])

  assert.snapshot(statuses.map(cleanStatus), 'status updates')
})

test('maxEntrySize, no maxSize', async () => {
  const c = new LRU<number, string>({
    max: 10,
    maxEntrySize: 10,
    sizeCalculation: s => s.length,
    fetchMethod: async n => 'x'.repeat(n),
  })
  assert.equal(await c.fetch(2), 'xx')
  assert.equal(c.size, 1)
  assert.equal(await c.fetch(3), 'xxx')
  assert.equal(c.size, 2)
  assert.equal(await c.fetch(11), 'x'.repeat(11))
  assert.equal(c.size, 2)
  assert.equal(c.has(11), false)
})

test('re-setting the same value recalculates its size', () => {
  const c = new LRU<string, number[]>({
    maxSize: 100,
    sizeCalculation: v => v.length,
  })
  const a = [1, 2, 3]
  c.set('a', a)
  checkSize(c)
  assert.equal(c.calculatedSize, 3)

  // grow the same object in place, then set it again
  a.push(...Array.from({ length: 47 }, () => 0))
  const status: LRU.Status<string, number[]> = {}
  c.set('a', a, { status })
  checkSize(c)
  assert.equal(c.calculatedSize, 50)
  assert.equal(status.set, 'update')
  assert.equal(status.entrySize, 50)
  assert.equal(status.totalCalculatedSize, 50)

  // 50 + 60 > 100, so the (now least recently used) a is evicted
  c.set(
    'b',
    Array.from({ length: 60 }, () => 0),
  )
  checkSize(c)
  assert.deepEqual([...c.keys()], ['b'])
  assert.equal(c.calculatedSize, 60)

  // and it can shrink as well
  const b = c.get('b') as number[]
  b.length = 5
  c.set('b', b)
  checkSize(c)
  assert.equal(c.calculatedSize, 5)
})

test('re-setting the same value with a new explicit size', () => {
  const c = new LRU<string, object>({ maxSize: 10 })
  const v = {}
  c.set('a', v, { size: 2 })
  c.set('b', {}, { size: 5 })
  checkSize(c)
  assert.equal(c.calculatedSize, 7)

  c.set('a', v, { size: 9 })
  checkSize(c)
  assert.equal(c.calculatedSize, 9, 'new size replaces old size')
  assert.deepEqual([...c.keys()], ['a'], 'b was evicted to make room')

  c.set('a', v, { size: 1 })
  checkSize(c)
  assert.equal(c.calculatedSize, 1)

  // too big for the cache: the entry is removed, as with any other set
  c.set('a', v, { size: 11 })
  checkSize(c)
  assert.equal(c.size, 0)
  assert.equal(c.calculatedSize, 0)
})

test('re-setting the same value does not dispose it', () => {
  const disposed: unknown[] = []
  const c = new LRU<string, number[]>({
    maxSize: 100,
    sizeCalculation: v => v.length,
    dispose: (v, k, reason) => disposed.push([k, reason]),
  })
  const a = [1]
  c.set('a', a)
  a.push(2, 3)
  c.set('a', a)
  checkSize(c)
  assert.equal(c.calculatedSize, 3)
  assert.deepEqual(disposed, [])
})
