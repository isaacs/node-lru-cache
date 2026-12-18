import { assert, test } from 'ubqtest'
import { LRUCache } from '../dist/esm/node/index.js'

for (const refreshing of [false, true]) {
  for (const suppression of ['call', 'default', 'override']) {
    for (const ignoreFetchAbort of [false, true]) {
      test(
        'replace ' +
          (refreshing ? 'refresh' : 'miss') +
          ', suppression=' +
          suppression +
          ', ignoreAbort=' +
          ignoreFetchAbort,
        async () => {
          let finish!: (value: number) => void
          let signal!: AbortSignal
          const disposed: unknown[] = []
          const after: unknown[] = []
          const cache = new LRUCache<string, number>({
            max: 1,
            noDisposeOnSet: suppression !== 'call',
            dispose: (...event) => disposed.push(event),
            disposeAfter: (...event) => after.push(event),
            fetchMethod: (_key, _previous, options) => {
              signal = options.signal
              return new Promise<number>(resolve => {
                finish = resolve
              })
            },
          })
          if (refreshing) cache.set('key', 0)
          const pending = cache.fetch('key', {
            forceRefresh: refreshing,
            ignoreFetchAbort,
          })
          const result = pending.then(
            value => ({ value }),
            error => ({ error }),
          )
          try {
            const options =
              suppression === 'default'
                ? {}
                : { noDisposeOnSet: suppression === 'call' }
            cache.set('key', 99, options)
            assert.equal(
              signal.aborted,
              true,
              'replacement cancels the provider',
            )
            assert.equal(cache.get('key'), 99, 'replacement is stored')
            const expected =
              refreshing && suppression === 'override'
                ? [[0, 'key', 'set']]
                : []
            assert.deepEqual(
              disposed,
              expected,
              'only disposal hooks are suppressed',
            )
            assert.deepEqual(
              after,
              expected,
              'after-hooks honor the same override',
            )
            finish(10)
            if (ignoreFetchAbort) {
              assert.deepEqual(
                await result,
                { value: 10 },
                'explicit abort opt-out remains',
              )
            } else {
              assert.match(
                await result,
                { error: { message: 'replaced' } },
                'waiting caller rejects the obsolete fetch',
              )
            }
            assert.equal(
              cache.get('key'),
              99,
              'late result cannot overwrite replacement',
            )
            assert.equal(
              cache.size,
              1,
              'replacement remains the sole entry',
            )
          } finally {
            finish(10)
            await result
          }
        },
      )
    }
  }
}

test('settling a fetch does not cancel its own provider', async () => {
  const signals: AbortSignal[] = []
  let value = 0
  const cache = new LRUCache<string, number>({
    max: 1,
    noDisposeOnSet: true,
    fetchMethod: async (_key, _previous, { signal }) => {
      signals.push(signal)
      return value++
    },
  })
  assert.equal(await cache.fetch('key'), 0)
  assert.equal(await cache.fetch('key', { forceRefresh: true }), 1)
  assert.deepEqual(
    signals.map(signal => signal.aborted),
    [false, false],
    'normal completion is not a replacement',
  )
  assert.equal(cache.get('key'), 1)
})
