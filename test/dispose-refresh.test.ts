import { assert, test } from 'ubqtest'
import { LRUCache } from '../src/index.ts'

type Value = number | boolean | string | { resource: string }
type Event = [Value, string, LRUCache.DisposeReason]

const values: Value[] = [0, false, '', NaN, { resource: 'open' }]
const modes = ['dispose', 'after', 'both'] as const
const removals = ['delete last', 'delete with peer', 'clear'] as const

for (const mode of modes) {
  for (const removal of removals) {
    for (const value of values) {
      test(`${mode}: ${removal}, previous ${String(value)}`, async () => {
        const disposed: Event[] = []
        const after: Event[] = []
        let finish!: (value: Value) => void
        let signal!: AbortSignal
        const cache = new LRUCache<string, Value>({
          max: 2,
          noDisposeOnSet: true,
          dispose:
            mode === 'after'
              ? undefined
              : (v, k, r) => disposed.push([v, k, r]),
          disposeAfter:
            mode === 'dispose'
              ? undefined
              : (v, k, r) => after.push([v, k, r]),
          fetchMethod: (_key, _previous, options) => {
            signal = options.signal
            return new Promise(resolve => (finish = resolve))
          },
        })
        cache.set('key', value)
        if (removal === 'delete with peer') cache.set('peer', 'retained')
        const work = cache
          .fetch('key', { forceRefresh: true })
          .catch(e => e)
        if (removal === 'clear') cache.clear()
        else assert.equal(cache.delete('key'), true)
        const expected: Event[] = [[value, 'key', 'delete']]
        assert.deepEqual(disposed, mode === 'after' ? [] : expected)
        assert.deepEqual(after, mode === 'dispose' ? [] : expected)
        assert.equal(signal.aborted, true)
        assert.equal(cache.size, removal === 'delete with peer' ? 1 : 0)
        assert.equal(cache.peek('key'), undefined)
        if (removal === 'delete with peer') {
          assert.equal(cache.peek('peer'), 'retained')
        }
        // A late provider result must neither restore the entry nor dispose
        // the previous value a second time.
        finish('late')
        assert((await work) instanceof Error)
        assert.equal(cache.peek('key'), undefined)
        assert.deepEqual(disposed, mode === 'after' ? [] : expected)
        assert.deepEqual(after, mode === 'dispose' ? [] : expected)
      })
    }
  }
}

for (const removal of removals) {
  test(`${removal}: a pending miss has no user value to dispose`, async () => {
    const disposed: Event[] = []
    const after: Event[] = []
    let finish!: (value: Value) => void
    const cache = new LRUCache<string, Value>({
      max: 2,
      dispose: (v, k, r) => disposed.push([v, k, r]),
      disposeAfter: (v, k, r) => after.push([v, k, r]),
      fetchMethod: () => new Promise(resolve => (finish = resolve)),
    })
    if (removal === 'delete with peer') cache.set('peer', 'retained')
    const work = cache.fetch('key').catch(e => e)
    if (removal === 'clear') cache.clear()
    else cache.delete('key')
    assert.deepEqual(disposed, [])
    assert.deepEqual(after, [])
    finish('late')
    assert((await work) instanceof Error)
    assert.deepEqual(disposed, [])
    assert.deepEqual(after, [])
  })
}

for (const policy of ['delete', 'keep', 'stale'] as const) {
  test(`rejected refresh: ${policy}`, async () => {
    const disposed: Event[] = []
    const after: Event[] = []
    let reject!: (error: Error) => void
    const cache = new LRUCache<string, Value>({
      max: 2,
      dispose: (v, k, r) => disposed.push([v, k, r]),
      disposeAfter: (v, k, r) => after.push([v, k, r]),
      fetchMethod: () => new Promise((_resolve, rej) => (reject = rej)),
    })
    cache.set('key', 0).set('peer', 'retained')
    const work = cache
      .fetch('key', {
        forceRefresh: true,
        noDeleteOnFetchRejection: policy === 'keep',
        allowStaleOnFetchRejection: policy === 'stale',
      })
      .catch(e => e)
    const error = new Error('provider failed')
    reject(error)
    assert.equal(await work, policy === 'stale' ? 0 : error)
    assert.equal(cache.peek('key'), policy === 'delete' ? undefined : 0)
    const expected: Event[] =
      policy === 'delete' ? [[0, 'key', 'fetch']] : []
    assert.deepEqual(disposed, expected)
    assert.deepEqual(after, expected)
    assert.equal(cache.peek('peer'), 'retained')
  })
}

test('expiry of a refreshing value disposes it with the expiry reason', async () => {
  const disposed: Event[] = []
  const after: Event[] = []
  let finish!: (value: Value) => void
  let now = 1
  const cache = new LRUCache<string, Value>({
    max: 1,
    ttl: 1,
    ttlResolution: 0,
    perf: { now: () => now },
    dispose: (v, k, r) => disposed.push([v, k, r]),
    disposeAfter: (v, k, r) => after.push([v, k, r]),
    fetchMethod: () => new Promise(resolve => (finish = resolve)),
  })
  cache.set('key', false)
  const work = cache.fetch('key', { forceRefresh: true }).catch(e => e)
  now = 3
  assert.equal(cache.purgeStale(), true)
  assert.deepEqual(disposed, [[false, 'key', 'expire']])
  assert.deepEqual(after, [[false, 'key', 'expire']])
  // the refresh keeps running, and the old value is gone
  assert.equal(cache.size, 1)
  assert.equal(cache.peek('key', { allowStale: true }), undefined)
  finish('late')
  assert.equal(await work, 'late')
  assert.equal(cache.peek('key'), 'late')
})
