import { getEventListeners } from 'node:events'
import { assert, test } from 'ubqtest'
import { LRUCache } from '../dist/esm/node/index.js'

const listeners = (signal: AbortSignal) =>
  getEventListeners(signal, 'abort').length

test('no abort listeners left on their signal', async () => {
  const ac = new AbortController()
  const { signal } = ac
  const c = new LRUCache<number, string>({
    max: 3,
    fetchMethod: async n => {
      if (n % 3 === 2) throw new Error('fetch failed')
      return String(n)
    },
  })
  assert.equal(listeners(signal), 0)

  const pending = [c.fetch(0, { signal }), c.fetch(1, { signal })]
  assert.equal(listeners(signal), 2, 'listening while fetches are pending')
  assert.deepEqual(await Promise.all(pending), ['0', '1'])
  assert.equal(listeners(signal), 0, 'removed when the fetches resolve')

  await assert.rejects(c.fetch(2, { signal }), { message: 'fetch failed' })
  assert.equal(listeners(signal), 0, 'removed when a fetch rejects')

  for (let i = 3; i < 500; i++) {
    await c.fetch(i, { signal }).catch(() => {})
  }
  assert.equal(listeners(signal), 0, 'no accumulation over many fetches')
  assert.equal(signal.aborted, false)
})

test('sync fetchMethod, and fetchMethod that throws', async () => {
  const { signal } = new AbortController()
  const sync = new LRUCache<number, string>({
    max: 3,
    fetchMethod: n => String(n),
  })
  assert.equal(await sync.fetch(1, { signal }), '1')
  assert.equal(listeners(signal), 0)

  const throws = new LRUCache<number, string>({
    max: 3,
    fetchMethod: () => {
      throw new Error('sync throw')
    },
  })
  await assert.rejects(throws.fetch(1, { signal }), {
    message: 'sync throw',
  })
  assert.equal(listeners(signal), 0)
})

test('aborting their signal mid-fetch still aborts the fetch', async () => {
  const reason = new Error('stop it')
  let seen: AbortSignal | undefined
  const c = new LRUCache<number, string>({
    max: 3,
    fetchMethod: (_k, _v, { signal }) => {
      seen = signal
      return new Promise((_res, rej) =>
        signal.addEventListener('abort', () => rej(signal.reason)),
      )
    },
  })
  const ac = new AbortController()
  const p = c.fetch(1, { signal: ac.signal })
  assert.equal(listeners(ac.signal), 1)
  assert.equal(seen?.aborted, false)
  ac.abort(reason)
  assert.equal(seen?.aborted, true, 'abort passed to the fetchMethod')
  assert.equal(seen?.reason, reason)
  await assert.rejects(p, { message: reason.message })
  assert.equal(listeners(ac.signal), 0)
  assert.equal(c.has(1), false)
})

test('abort mid-fetch with allowStaleOnFetchAbort', async () => {
  let n = 0
  const c = new LRUCache<number, string>({
    max: 3,
    ttl: 10,
    allowStale: true,
    allowStaleOnFetchAbort: true,
    fetchMethod: (_k, _v, { signal }) =>
      new Promise((res, rej) => {
        const i = ++n
        const timer = setTimeout(() => res('fetched ' + i), 20)
        signal.addEventListener('abort', () => {
          clearTimeout(timer)
          rej(signal.reason)
        })
      }),
  })
  c.set(1, 'stale')
  await new Promise(r => setTimeout(r, 15))
  const ac = new AbortController()
  const p = c.fetch(1, { signal: ac.signal })
  assert.equal(listeners(ac.signal), 1)
  ac.abort(new Error('stop it'))
  assert.equal(await p, 'stale')
  assert.equal(listeners(ac.signal), 0)
})

test('their signal is already aborted', async () => {
  const reason = new Error('already aborted')
  const ac = new AbortController()
  ac.abort(reason)
  const seen: boolean[] = []
  const status: LRUCache.Status<number, string> = {}
  const c = new LRUCache<number, string>({
    max: 3,
    fetchMethod: async (_k, _v, { signal }) => {
      seen.push(signal.aborted)
      return 'value'
    },
  })
  await assert.rejects(c.fetch(1, { signal: ac.signal, status }), {
    message: reason.message,
  })
  assert.deepEqual(
    seen,
    [true],
    'fetchMethod is called with an aborted signal',
  )
  assert.equal(status.fetchAborted, true)
  assert.equal(status.fetchError, reason)
  assert.equal(c.has(1), false, 'nothing cached')
  assert.equal(listeners(ac.signal), 0)

  // same as it would be if they aborted right after calling fetch()
  const ac2 = new AbortController()
  const p = c.fetch(2, { signal: ac2.signal })
  ac2.abort(reason)
  await assert.rejects(p, { message: reason.message })
  assert.equal(c.has(2), false)

  // abort is ignored when asked to, like any other abort
  const ignore = new LRUCache<number, string>({
    max: 3,
    ignoreFetchAbort: true,
    fetchMethod: async () => 'value',
  })
  assert.equal(await ignore.fetch(1, { signal: ac.signal }), 'value')
  assert.equal(ignore.get(1), 'value')
})

const skip = typeof gc !== 'function' && 'run with --expose-gc'
test(
  'fetched values are not kept alive by their signal',
  { skip },
  async () => {
    const { signal } = new AbortController()
    const c = new LRUCache<number, object>({
      max: 1,
      fetchMethod: async () => ({}),
    })
    const refs: WeakRef<object>[] = []
    for (let i = 0; i < 50; i++) {
      refs.push(new WeakRef((await c.fetch(i, { signal })) as object))
    }
    // WeakRef targets are kept until the end of the job that made them
    await new Promise(r => setTimeout(r, 10))
    gc!()
    await new Promise(r => setTimeout(r, 10))
    gc!()
    // the cache holds the most recent one
    const alive = refs.filter(r => r.deref() !== undefined).length
    assert.equal(alive, 1, 'only the value in the cache is still alive')
    assert.equal(c.size, 1)
  },
)
