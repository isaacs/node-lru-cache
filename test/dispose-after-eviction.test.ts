import { assert, test } from 'ubqtest'
import { LRUCache } from '../dist/esm/node/index.js'

for (const mode of ['call', 'default', 'override'] as const) {
  const suppressed = mode !== 'override'
  const options = mode === 'default' ? {} : { noDisposeOnSet: suppressed }

  for (const bound of ['count', 'size'] as const) {
    test('eviction after-hooks: ' + mode + ', ' + bound, () => {
      const before: unknown[][] = []
      const after: unknown[][] = []
      const cache = new LRUCache<string, number>({
        ...(bound === 'count' ?
          { max: 1 }
        : { maxSize: 1, sizeCalculation: () => 1 }),
        noDisposeOnSet: mode !== 'call',
        dispose: (...event) => before.push(event),
        disposeAfter: (...event) => {
          after.push(event)
          if (event[2] === 'evict') {
            assert.equal(cache.has(event[1]), false, 'evicted key is gone')
            assert.equal(cache.peek('b'), 2, 'replacement is accessible')
          }
        },
      })
      cache.set('a', 1)
      cache.set('b', 2, options)
      const expected: unknown[][] = [[1, 'a', 'evict']]
      assert.deepEqual(before, expected)
      assert.deepEqual(
        after,
        expected,
        'eviction cleanup runs before set returns',
      )

      cache.set('b', 3, options)
      if (!suppressed) expected.push([2, 'b', 'set'])
      assert.deepEqual(
        before,
        expected,
        'replacement suppression is preserved',
      )
      assert.deepEqual(after, expected, 'no eviction callback is deferred')

      cache.clear()
      expected.push([3, 'b', 'delete'])
      assert.deepEqual(
        before,
        expected,
        'deletion still disposes the stored value',
      )
      assert.deepEqual(
        after,
        expected,
        'each removed value is disposed once',
      )
      cache.clear()
      assert.deepEqual(after, expected, 'empty clear adds no callbacks')
    })
  }

  test('size-growth eviction after-hooks: ' + mode, () => {
    const before: unknown[][] = []
    const after: unknown[][] = []
    const cache = new LRUCache<string, number>({
      maxSize: 3,
      sizeCalculation: value => value,
      noDisposeOnSet: mode !== 'call',
      dispose: (...event) => before.push(event),
      disposeAfter: (...event) => after.push(event),
    })
    cache.set('a', 1)
    cache.set('b', 2)
    cache.set('b', 3, options)
    const expected = [
      ...(!suppressed ? [[2, 'b', 'set']] : []),
      [1, 'a', 'evict'],
    ]
    assert.deepEqual(before, expected)
    assert.deepEqual(
      after,
      expected,
      'growth evictions clean up immediately',
    )
    assert.equal(cache.calculatedSize, 3)
    assert.deepEqual([...cache], [['b', 3]])
    cache.clear()
    assert.deepEqual(after, [...expected, [3, 'b', 'delete']])
  })
}

test('eviction with only disposeAfter configured', () => {
  const after: unknown[][] = []
  const cache = new LRUCache<string, number>({
    max: 1,
    noDisposeOnSet: true,
    disposeAfter: (...event) => after.push(event),
  })
  cache.set('a', 1)
  cache.set('b', 2)
  assert.deepEqual(after, [[1, 'a', 'evict']])
  cache.clear()
  assert.deepEqual(after, [
    [1, 'a', 'evict'],
    [2, 'b', 'delete'],
  ])
})
