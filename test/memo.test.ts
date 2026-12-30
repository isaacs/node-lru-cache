import { assert, test } from 'ubqtest'
import { fixedClock } from './fixtures/clock.ts'
import { LRUCache } from '../src/index.js'

test('memoMethod validation', () => {
  assert.throws(
    () =>
      new LRUCache<number, number>({
        max: 1,
        //@ts-expect-error
        memoMethod: true,
      }),
    Error,
  )
  assert.throws(() => new LRUCache({ max: 1 }).memo(3), Error)
})

test('no funny business', () => {
  const memoCalls: number[] = []
  const c = new LRUCache<number, number>({
    max: 5,
    memoMethod: k => {
      memoCalls.push(k)
      return k ** k
    },
  })
  assert.equal(c.get(2), undefined)
  const four = c.memo(2)
  const fur = c.memo(2)
  assert.equal(four, 4)
  assert.equal(fur, 4)
  assert.equal(c.get(2), 4)
  assert.deepEqual(memoCalls, [2], 'only called once')
})

test('with context', () => {
  const memoCalls: [number, number | undefined, boolean][] = []
  // if there's a value already, and context is set, assign a shorter TTL
  const memoMethod = (
    k: number,
    v: number | undefined,
    {
      context,
      options,
    }: LRUCache.MemoizerOptions<number, number, boolean>,
  ) => {
    memoCalls.push([k, v, context])
    assert.equal(typeof context, 'boolean')
    if (context) {
      return k
    } else {
      assert.equal(options.noDeleteOnStaleGet, true)
      return k ** k
    }
  }

  const c = new LRUCache<number, number, boolean>({
    memoMethod,
    max: 5,
  })
  assert.equal(c.memo(1, { context: true }), 1)
  assert.equal(c.memo(1, { context: true }), 1)
  assert.equal(c.memo(1, { context: false }), 1)
  assert.equal(c.memo(2, { context: false, noDeleteOnStaleGet: true }), 4)
  assert.equal(c.memo(2, { context: true }), 4)
  assert.equal(c.memo(2, { context: false }), 4)
  assert.deepEqual(memoCalls, [
    [1, undefined, true],
    [2, undefined, false],
  ])
})

test('memo forceRefresh', () => {
  const clock = fixedClock()
  const c = new LRUCache<string, number, undefined | number>({
    memoMethod: (k, _, options) => parseInt(k, options.context ?? 10),
    ttl: 100,
    max: 10,
  })
  assert.equal(c.memo('10'), 10)
  assert.equal(c.memo('10', { context: 8 }), 10)
  assert.equal(c.memo('10', { context: 8, forceRefresh: true }), 8)
})

test('status is for the memo, not for the get inside it', () => {
  const c = new LRUCache<number, number>({
    max: 5,
    memoMethod: k => k * 2,
  })
  const miss: LRUCache.Status<number, number> = {}
  assert.equal(c.memo(1, { status: miss }), 2)
  assert.equal(miss.op, 'memo')
  assert.equal(miss.memo, 'miss')
  assert.equal(miss.get, undefined)

  const hit: LRUCache.Status<number, number> = {}
  assert.equal(c.memo(1, { status: hit }), 2)
  assert.equal(hit.op, 'memo')
  assert.equal(hit.memo, 'hit')
  assert.equal(hit.value, 2)
  assert.equal(hit.get, undefined)
})
