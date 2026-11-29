// https://github.com/isaacs/node-lru-cache/issues/389
import { assert, test } from 'ubqtest'
import { fixedClock } from './fixtures/clock.js'

test('aborted fetches still update the cache when they resolve', async () => {
  const clock = fixedClock()

  const { LRUCache } = await import('../src/index.js')

  const c = new LRUCache<number, number, void>({
    ttl: 1000,
    max: 10,
    ignoreFetchAbort: true,
    allowStaleOnFetchAbort: true,
    fetchMethod: async k => {
      return new Promise(res => {
        setTimeout(() => {
          res(k)
        }, 100 * k)
      })
    },
  })

  const ac = new AbortController()

  const p2 = c.fetch(2, { signal: ac.signal })
  const p1 = c.fetch(1, { signal: ac.signal })

  await clock.tick(50)
  await new Promise<void>(res => queueMicrotask(res))

  ac.abort(new Error('gimme the stale value'))

  assert.equal(await p1, undefined)
  assert.equal(await p2, undefined)

  assert.equal(
    c.get(1, { allowStale: true }),
    undefined,
    'get expect undef 1',
  )
  assert.equal(
    c.get(2, { allowStale: true }),
    undefined,
    'get expect undef 2',
  )

  await clock.tick(100)
  await new Promise<void>(res => queueMicrotask(res)).then(() => {})

  assert.equal(c.get(1), 1, 'get expect 1')
  assert.equal(c.get(2), undefined, 'get 2 expect undef')

  await clock.tick(100)
  await new Promise<void>(res => queueMicrotask(res)).then(() => {})

  assert.equal(c.get(1), 1, 'get expect 1')
  assert.equal(c.get(2), 2, 'get expect 2')
})
