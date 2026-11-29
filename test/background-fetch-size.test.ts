import {
  assert,
  beforeEach,
  fakeClock,
  type FakeClock,
  test,
} from 'ubqtest'
import { LRUCache } from '../dist/esm/node/index.js'

let clock: FakeClock
beforeEach(() => {
  clock = fakeClock()
})

test('background fetch size tests', async () => {
  const res: Record<number, (n: number) => void> = {}
  const c = new LRUCache<number, number>({
    maxSize: 10,
    sizeCalculation: () => 5,
    allowStale: true,
    ttl: 10,
    // never returns on purpose
    fetchMethod: k =>
      new Promise<number>(r => {
        res[k] = r
      }),
  })
  assert.equal(c.calculatedSize, 0)
  const p1 = c.fetch(1).catch(er => er)
  assert.equal(c.calculatedSize, 1)
  c.set(1, 1)
  assert.match(await p1, new Error('replaced'))
  assert.equal(c.calculatedSize, 5)
  await clock.tick(100)
  assert.equal(c.getRemainingTTL(1), -90)
  // verify correct behavior of a fetch that shadows a stale value
  const p = c.fetch(1)
  assert.equal(c.calculatedSize, 5)
  const p2 = c.fetch(2)
  assert.equal(c.calculatedSize, 6)
  const p3 = c.fetch(3)
  assert.equal(c.calculatedSize, 7)
  res[1]?.(1)
  await p
  // no change, that one had a stale value
  assert.equal(c.calculatedSize, 7)
  res[2]?.(2)
  await p2
  assert.equal(c.calculatedSize, 10)
  await assert.rejects(p3, { message: 'evicted' })
})

test('backgroundFetchSize must be a nonnegative integer', () => {
  for (const backgroundFetchSize of [-1, 1.5, NaN, Infinity, '2']) {
    assert.throws(
      () =>
        new LRUCache({
          max: 1,
          backgroundFetchSize: backgroundFetchSize as number,
        }),
      { message: 'backgroundFetchSize must be a nonnegative integer' },
    )
  }
  assert.equal(
    new LRUCache({ max: 1, backgroundFetchSize: 0 }).backgroundFetchSize,
    0,
  )
})
