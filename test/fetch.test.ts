import {
  any,
  assert,
  beforeEach,
  cleanup,
  describe,
  type FakeClock,
  test,
} from 'ubqtest'
import { fixedClock } from './fixtures/clock.ts'
import type { BackgroundFetch } from '../dist/esm/node/index.js'
import { LRUCache } from '../dist/esm/node/index.js'
import { expose } from './fixtures/expose.ts'
import { cleanStatus } from './fixtures/status.ts'

cleanup(() => {})

const fn: LRUCache.Fetcher<any, any> = async (_, v) =>
  new Promise(res =>
    queueMicrotask(() => res(v === undefined ? 0 : v + 1)),
  )

let clock: FakeClock
beforeEach(() => {
  clock = fixedClock()
})

let LRU = LRUCache

const c = new LRU<string, number>({
  fetchMethod: fn,
  max: 5,
  ttl: 5,
})

const getStatusObj = (): LRUCache.Status<string, number> => ({})

test('asynchronous fetching', async () => {
  const s1 = getStatusObj()
  const v1 = await c.fetch('key', { status: s1 })
  assert.equal(v1, 0, 'first fetch, no stale data, wait for initial value')
  assert.snapshot(cleanStatus(s1), 'status 1')
  const s2 = getStatusObj()
  const v2 = await c.fetch('key', { status: s2 })
  assert.equal(v2, 0, 'got same cached value')
  assert.snapshot(cleanStatus(s2), 'status 2')

  await clock.tick(10)

  const s3 = getStatusObj()
  const v3 = await c.fetch('key', { allowStale: true, status: s3 })
  assert.equal(v3, 0, 'fetch while stale, allowStale, get stale data')
  assert.snapshot(cleanStatus(s3), 'status 3')
  const s31 = getStatusObj()
  assert.equal(
    await c.fetch('key', { allowStale: true, status: s31 }),
    0,
    'get stale data again while re-fetching because stale previously',
  )
  assert.snapshot(cleanStatus(s31), 'status 3.1')
  const s4 = getStatusObj()
  const v4 = await c.fetch('key', { status: s4 })
  assert.equal(v4, 1, 'no allow stale, wait until fresh data available')
  assert.snapshot(cleanStatus(s4), 'status 4')
  const s5 = getStatusObj()
  const v5 = await c.fetch('key', { status: s5 })
  assert.equal(v5, 1, 'fetch while not stale, just get from cache')
  assert.snapshot(cleanStatus(s5), 'status 5')

  await clock.tick(10)

  const v6 = await c.fetch('key', { allowStale: true })
  assert.equal(
    v6,
    1,
    'fetch while stale, starts new fetch, return stale data',
  )
  const e = expose(c)
  const v = e.valList[0]

  // should not have any promises or cycles in the dump
  const dump = c.dump()
  for (const [_, entry] of dump) {
    assert.equal(typeof entry.value, 'number')
  }
  assert.snapshot(JSON.stringify(dump), 'safe to stringify dump')

  assert.equal(e.isBackgroundFetch(v), true)
  assert.equal<unknown>(e.backgroundFetch('key', 0, {}, undefined), v)
  await v
  const v7 = await c.fetch('key', {
    allowStale: true,
    updateAgeOnGet: true,
  })
  assert.equal(v7, 2, 'fetch completed, so get new data')

  await clock.tick(100)

  const v8 = await c.fetch('key', { allowStale: true })
  const v9 = c.get('key', { allowStale: true })
  assert.equal(v8, 2, 'fetch returned stale while fetching')
  assert.equal(v9, 2, 'get() returned stale while fetching')

  const v10 = c.fetch('key2')
  const v11 = c.get('key2')
  assert.equal(v11, undefined, 'get while fetching but not yet returned')
  assert.equal(await v10, 0, 'eventually 0 is returned')
  const v12 = c.get('key2')
  assert.equal(v12, 0, 'get cached value after fetch')

  const v13 = c.fetch('key3')
  c.delete('key3')
  await assert.rejects(v13, Error, 'rejects, because it was deleted')
  assert.equal(c.has('key3'), false, 'not inserted into cache')

  c.fetch('key4')
  clock.set(clock.now + 100)
  const v15 = await c.fetch('key4', { allowStale: true })
  assert.equal(
    v15,
    0,
    'there was no stale data, even though we were ok with that',
  )

  c.set('key5', 0)
  await clock.tick(100)
  const v16 = await c.fetch('key5')
  assert.equal(v16, 1, 'waited for new data, data in cache was stale')

  c.fetch('key4')
  await Promise.resolve().then(() => {})
  clock.set(clock.now + 100)
  const v18 = c.get('key4')
  assert.equal(
    v18,
    undefined,
    'get while fetching, but did not want stale data',
  )

  const p6 = c.fetch('key6')
  await Promise.resolve().then(() => {})
  clock.set(clock.now + 100)
  const v20 = c.get('key6', { allowStale: true })
  assert.equal(
    v20,
    undefined,
    'get while fetching, but no stale data to return',
  )
  assert.equal(await p6, 0)
  await clock.tick(100)
  const p7 = c.fetch('key6')
  const status: LRUCache.Status<string, number> = {}
  const v21 = c.get('key6', { allowStale: true, status })
  assert.equal(v21, 0, 'allowStale, got stale data while fetching')
  assert.equal(
    status.returnedStale,
    true,
    'status reflects stale data returned',
  )
  await clock.tick(100)
  assert.equal(await p7, 1, 'eventually updated')
})

test('fetchMethod must be a function', async () => {
  // @ts-expect-error
  assert.throws(() => new LRU({ fetchMethod: true, max: 2 }), Error)
})

test('fetch without fetch method', async () => {
  const c = new LRU({ max: 3 })
  c.set(0, 0)
  c.set(1, 1)
  const status: LRUCache.Status<any, any> = {}
  assert.deepEqual(
    await Promise.all([c.fetch(0, { status }), c.fetch(1)]),
    [0, 1],
  )
  assert.snapshot(cleanStatus(status), 'status update')
})

test('fetch options, signal', async () => {
  const statuses: LRUCache.Status<string, number>[] = []
  const s = (): LRUCache.Status<string, number> => {
    const status: LRUCache.Status<string, number> = {}
    statuses.push(status)
    return status
  }

  let aborted = false
  const disposed: any[] = []
  const disposedAfter: any[] = []
  const c = new LRU<any, any>({
    max: 3,
    ttl: 100,
    fetchMethod: async (k, oldVal, { signal, options }) => {
      assert(options.status, 'received status object')
      // do something async
      await new Promise<void>(res => queueMicrotask(res))
      if (signal.aborted) {
        aborted = true
        return
      }
      if (k === 2) {
        options.ttl = 25
      }
      return (oldVal || 0) + 1
    },
    dispose: (v, k, reason) => {
      disposed.push([v, k, reason])
    },
    disposeAfter: (v, k, reason) => {
      disposedAfter.push([v, k, reason])
    },
  })

  const v1 = c.fetch(2, { status: s() })
  const testp1 = assert.rejects(v1, Error, 'aborted by clearing the cache')
  c.delete(2)
  await testp1
  await new Promise<void>(res => queueMicrotask(res))
  assert.equal(aborted, true)
  assert.deepEqual(disposed, [], 'no disposals for aborted promises')
  assert.deepEqual(disposedAfter, [], 'no disposals for aborted promises')

  aborted = false
  const v2 = c.fetch(2, { status: s() })
  const testp2 = assert.rejects(v2, Error, 'rejected, replaced')
  c.set(2, 2)
  await testp2
  await new Promise<void>(res => queueMicrotask(res))
  assert.equal(aborted, true)
  assert.deepEqual(disposed, [], 'no disposals for aborted promises')
  assert.deepEqual(disposedAfter, [], 'no disposals for aborted promises')
  c.delete(2)
  disposed.length = 0
  disposedAfter.length = 0

  aborted = false
  const v3 = c.fetch(2, { status: s() })
  const testp3 = assert.rejects(v3, Error, 'rejected, aborted by evict')
  c.set(3, 3, { status: s() })
  c.set(4, 4, { status: s() })
  c.set(5, 5, { status: s() })
  await testp3
  await new Promise<void>(res => queueMicrotask(res))
  assert.equal(aborted, true)
  assert.deepEqual(disposed, [], 'no disposals for aborted promises')
  assert.deepEqual(disposedAfter, [], 'no disposals for aborted promises')

  aborted = false
  await c.fetch(6, { ttl: 1000, status: s() })
  assert.equal(
    c.getRemainingTTL(6),
    1000,
    'overridden ttl in fetch() opts',
  )
  await c.fetch(2, { ttl: 1, status: s() })
  assert.equal(c.getRemainingTTL(2), 25, 'overridden ttl in fetchMethod')
  assert.snapshot(statuses.map(cleanStatus), 'status updates')
})

test('fetchMethod throws', async () => {
  const statuses: LRUCache.Status<string, number>[] = []
  const s = (): LRUCache.Status<string, number> => {
    const status: LRUCache.Status<string, number> = {}
    statuses.push(status)
    return status
  }

  // make sure that even if there's no one to sit around and wait for it,
  // the background fetch throwing doesn't blow anything up.
  const cache = new LRU<string, number>({
    max: 10,
    ttl: 10,
    allowStale: true,
    fetchMethod: async () => {
      throw new Error('fetch failure')
    },
  })
  // seed the cache, and make the values stale.
  // this simulates the case where the fetch() DID work,
  // and replaced the promise with the resolution, but
  // then they got stale.
  cache.set('a', 1, { status: s() })
  cache.set('b', 2, { status: s() })
  await clock.tick(20)
  await Promise.resolve().then(() => {})
  const a = await Promise.all([
    cache.fetch('a', { status: s() }),
    cache.fetch('a', { status: s() }),
    cache.fetch('a', { status: s() }),
  ])
  assert.deepEqual(a, [1, 1, 1])
  // clock advances, promise rejects
  await clock.tick(20)
  await Promise.resolve().then(() => {})
  assert.equal(
    cache.get('a', { status: s() }),
    undefined,
    'removed from cache',
  )
  const b = await Promise.all([
    cache.fetch('b', { status: s() }),
    cache.fetch('b', { status: s() }),
    cache.fetch('b', { status: s() }),
  ])
  assert.deepEqual(b, [2, 2, 2])
  await clock.tick(20)
  await Promise.resolve().then(() => {})
  assert.equal(
    cache.get('b', { status: s() }),
    undefined,
    'removed from cache',
  )
  const ap = cache.fetch('a', { status: s() })
  const testap = assert.rejects(ap, Error, 'aborted by replace')
  cache.set('a', 99, { status: s() })
  await testap
  assert.equal(
    cache.get('a', { status: s() }),
    99,
    'did not delete new value',
  )
  await assert.rejects(cache.fetch('b', { status: s() }), {
    message: 'fetch failure',
  })
  assert.snapshot(statuses.map(cleanStatus), 'status updates')
})

test('fetchMethod throws, noDeleteOnFetchRejection option', async () => {
  // make sure that even if there's no one to sit around and wait for it,
  // the background fetch throwing doesn't blow anything up.
  let fetchFail = true
  const cache = new LRU<string, number>({
    max: 10,
    ttl: 10,
    allowStale: true,
    noDeleteOnFetchRejection: true,
    fetchMethod: async () => {
      if (fetchFail) {
        throw new Error('fetch failure')
      } else {
        return 1
      }
    },
  })

  // seed the cache, and make the values stale.
  // this simulates the case where the fetch() DID work,
  // and replaced the promise with the resolution, but
  // then they got stale.
  cache.set('a', 1)
  cache.set('b', 2)
  await clock.tick(20)
  await Promise.resolve().then(() => {})
  const a = await Promise.all([
    cache.fetch('a'),
    cache.fetch('a'),
    cache.fetch('a'),
  ])
  assert.deepEqual(a, [1, 1, 1])
  // clock advances, promise rejects
  await clock.tick(20)
  await Promise.resolve().then(() => {})
  const e = expose<string, number, unknown>(cache)
  assert.equal(e.keyMap.get('a'), 0)
  assert.equal(e.valList[0], 1, 'promise replaced with stale value')
  const b = await Promise.all([
    cache.fetch('b'),
    cache.fetch('b'),
    cache.fetch('b'),
  ])
  assert.deepEqual(b, [2, 2, 2])
  await clock.tick(20)
  await Promise.resolve().then(() => {})
  assert.equal(e.keyMap.get('b'), 1)
  assert.equal(e.valList[1], 2, 'promise replaced with stale value')
  cache.delete('a')
  cache.delete('b')

  // even though we don't noDeleteOnFetchRejection,
  // if there's no stale, we still remove the *promise*.
  const ap = cache.fetch('a')
  const testap = assert.rejects(ap, Error, 'aborted by replace')
  cache.set('a', 99)
  await testap
  assert.equal(cache.get('a'), 99, 'did not delete, was replaced')
  await assert.rejects(cache.fetch('b'), { message: 'fetch failure' })
  assert.equal(e.keyMap.get('b'), undefined, 'not in cache')
  assert.equal(e.valList[1], undefined, 'not in cache')
})

test('fetch context', async () => {
  const cache = new LRU<string, [string, any], string>({
    max: 10,
    ttl: 10,
    allowStale: true,
    noDeleteOnFetchRejection: true,
    fetchMethod: async (k, _, { context, options }) => {
      //@ts-expect-error
      assert.equal(options.context, undefined)
      assert.equal(context, expectContext)
      return [k, context]
    },
  })

  let expectContext = 'overridden'
  assert.deepEqual(await cache.fetch('y', { context: 'overridden' }), [
    'y',
    'overridden',
  ])
  expectContext = 'first context'
  assert.deepEqual(await cache.fetch('x', { context: 'first context' }), [
    'x',
    'first context',
  ])
  // if still in cache, doesn't call fetchMethod again
  assert.deepEqual(await cache.fetch('x', { context: 'ignored' }), [
    'x',
    'first context',
  ])
})

test('forceRefresh', async () => {
  const statuses: LRUCache.Status<any, any, any>[] = []
  const s = (): LRUCache.Status<any, any, any> => {
    const status: LRUCache.Status<any, any, any> = {}
    statuses.push(status)
    return status
  }

  const cache = new LRU<number, number, boolean>({
    max: 10,
    allowStale: true,
    ttl: 100,
    fetchMethod: async (k, _, { options }) => {
      assert.equal(
        // @ts-expect-error - not in the type
        options.forceRefresh,
        undefined,
        'do not expose forceRefresh',
      )
      return new Promise<number>(res => queueMicrotask(() => res(k)))
    },
  })

  // put in some values that don't match what fetchMethod returns
  cache.set(1, 100)
  cache.set(2, 200)
  assert.equal(await cache.fetch(1, { context: true }), 100)
  // still there, because we're allowing stale, and it's not stale
  const status: LRUCache.Status<any, any, any> = {}
  assert.equal(
    await cache.fetch(2, {
      forceRefresh: true,
      allowStale: false,
      status,
      context: false,
    }),
    2,
  )
  assert.equal(status.fetch, 'refresh', 'status reflects forced refresh')
  await clock.tick(100)
  assert.equal(
    await cache.fetch(1, { forceRefresh: true, context: false }),
    100,
  )
  assert.equal(
    await cache.fetch(2, {
      forceRefresh: true,
      status: s(),
      context: false,
    }),
    2,
  )
  assert.equal(cache.peek(1), 100)
  // if we don't allow stale though, then that means that we wait
  // for the background fetch to complete, so we get the updated value.
  assert.equal(
    await cache.fetch(1, {
      allowStale: false,
      context: false,
      status: s(),
    }),
    1,
  )

  cache.set(1, 100)
  assert.equal(
    await cache.fetch(1, { allowStale: false, context: false }),
    100,
  )
  assert.equal(
    await cache.fetch(1, {
      forceRefresh: true,
      allowStale: false,
      status: s(),
      context: true,
    }),
    1,
  )

  assert.snapshot(statuses.map(cleanStatus), 'status updates')
})

test('allowStaleOnFetchRejection', async () => {
  let fetchFail = false
  const c = new LRU<number, number>({
    ttl: 10,
    max: 10,
    allowStaleOnFetchRejection: true,
    fetchMethod: async k => {
      if (fetchFail) throw new Error('fetch rejection')
      return k
    },
  })
  assert.equal(await c.fetch(1), 1)
  await clock.tick(11)
  fetchFail = true
  const status: LRUCache.Status<number, number> = {}
  assert.equal(await c.fetch(1, { status }), 1)
  assert.equal(
    status.returnedStale,
    true,
    'status reflects returned stale value',
  )
  assert.equal(await c.fetch(1), 1)
  // if we override it, no go
  await assert.rejects(
    c.fetch(1, { allowStaleOnFetchRejection: false }),
    Error,
  )
  // that also deletes from the cache
  assert.equal(c.get(1), undefined)
})

test('placeholder promise is not removed when resolving', async () => {
  const resolves: Record<number, (v: number) => void> = {}
  const c = new LRU<number, number>({
    maxSize: 10,
    sizeCalculation(v) {
      return v
    },
    fetchMethod: k => {
      return new Promise(resolve => (resolves[k] = resolve))
    },
  })
  const p3 = c.fetch(3)
  const p4 = c.fetch(4)
  const p5 = c.fetch(5)

  resolves[4]?.(4)
  await p4

  assert.match<unknown>([...c], [[4, 4]])
  resolves[5]?.(5)
  await p5
  assert.match<unknown>(
    [...c],
    [
      [5, 5],
      [4, 4],
    ],
  )

  resolves[3]?.(3)
  await p3
  assert.deepEqual(
    [...c],
    [
      [3, 3],
      [5, 5],
    ],
  )

  assert.equal(c.size, 2)
  assert.equal([...c].length, 2)
})

test('send a signal', async () => {
  const statuses: LRUCache.Status<number, number>[] = []
  const s = (): LRUCache.Status<number, number> => {
    const status: LRUCache.Status<number, number> = {}
    statuses.push(status)
    return status
  }

  let aborted: Error | undefined = undefined
  let resolved: boolean = false
  const c = new LRU<number, number>({
    max: 10,
    fetchMethod: async (k, _, { signal, options }) => {
      assert(options.status, 'has a status object')
      signal.addEventListener('abort', () => {
        aborted = signal.reason
      })
      return new Promise(res =>
        setTimeout(() => {
          resolved = true
          res(k)
        }, 100),
      )
    },
  })
  const ac = new AbortController()
  const p = c.fetch(1, { signal: ac.signal, status: s() })
  const er = new Error('custom abort signal')
  const testp = assert.rejects(p, { message: er.message })
  ac.abort(er)
  await testp
  assert.equal(
    resolved,
    false,
    'should have aborted before fetchMethod resolved',
  )
  assert.equal<unknown>(aborted, er)
  assert.equal(ac.signal.reason, er)
  assert.equal(c.get(1, { status: s() }), undefined)
  assert.snapshot(statuses.map(cleanStatus), 'status updates')
  // run the timer of the fetchMethod, which the abort does not clear
  await clock.runAll()
})

test('verify inflight works as expected', async () => {
  const statuses: LRUCache.Status<any, any>[] = []
  const s = (): LRUCache.Status<any, any> => {
    const status: LRUCache.Status<any, any> = {}
    statuses.push(status)
    return status
  }
  let called = 0
  const c = new LRUCache({
    max: 5,
    fetchMethod: async () => {
      called++
      await new Promise<void>(res => queueMicrotask(res))
      return {}
    },
  })
  const e = expose(c)
  c.fetch(1)
  const promises: Promise<any>[] = [
    c.fetch(1, { status: s() }),
    c.fetch(1),
    c.fetch(1, { status: s() }),
    c.fetch(1),
  ]
  assert.match(e.valList, [
    any.instanceOf(Promise),
    undefined,
    undefined,
    undefined,
    undefined,
  ])
  assert.equal(
    e.isBackgroundFetch(e.valList[0]),
    true,
    'is background fetch',
  )
  assert.equal(c.get(1, { status: s() }), undefined, 'get while fetching')
  const a = await Promise.all(promises)
  for (let i = 1; i < a.length; i++) {
    assert.equal(a[i], a[0], `index ${i} equal to first returned value`)
  }
  assert.equal(called, 1, 'called one time')
  assert.snapshot(statuses.map(cleanStatus), 'status updates')
})

test('abort, but then keep on fetching anyway', async () => {
  let aborted: Error | undefined = undefined
  let resolved: boolean = false
  let returnUndefined: boolean = false
  const cache = new LRU<number, number, boolean>({
    max: 10,
    ignoreFetchAbort: true,
    fetchMethod: async (k, _, { signal, options }) => {
      assert.equal(options.ignoreFetchAbort, true, 'aborts ignored')
      signal.addEventListener('abort', () => {
        aborted = signal.reason
      })
      return new Promise(res =>
        setTimeout(() => {
          resolved = true
          if (returnUndefined) res()
          else res(k)
        }, 100),
      )
    },
  })
  const ac = new AbortController()
  const status: LRUCache.Status<any, any, any> = {}
  const p = cache.fetch(1, { signal: ac.signal, status, context: true })
  const er = new Error('ignored abort signal')
  ac.abort(er)
  await clock.tick(100)
  assert.equal(await p, 1)
  assert.equal(
    status.fetchAbortIgnored,
    true,
    'status reflects ignored abort',
  )
  assert.equal(status.fetchError, er)
  assert.equal(status.fetchUpdated, true)

  assert.equal(resolved, true, 'aborted, but resolved anyway')
  assert.equal<unknown>(aborted, er)
  assert.equal(ac.signal.reason, er)
  assert.equal(cache.get(1), 1)

  const p2 = cache.forceFetch(2, { context: true })
  assert.equal(cache.get(2), undefined)
  cache.delete(2)
  assert.equal(cache.get(2), undefined)
  await clock.tick(100)
  assert.equal(await p2, 2)
  assert.equal(cache.get(2), undefined)

  // if aborted for cause, we don't save the fetched value
  const p3 = cache.fetch(3, { context: true })
  assert.equal(cache.get(3), undefined)
  cache.set(3, 33)
  assert.equal(cache.get(3), 33)
  await clock.tick(100)
  assert.equal(await p3, 3)
  assert.equal(cache.get(3), 33)

  const e = expose(cache)
  returnUndefined = true
  const before = e.valList.slice()
  const p4 = cache.fetch(4, { context: true })
  await clock.tick(100)
  assert.equal(await p4, undefined)
  const p5 = cache.forceFetch(4, { context: true })
  const r5 = assert.rejects(p5, { message: 'fetch() returned undefined' })
  await clock.tick(100)
  await r5
  assert.deepEqual(
    e.valList,
    before,
    'did not update values with undefined',
  )
})

test('allowStaleOnFetchAbort', async () => {
  const c = new LRUCache<number, number, undefined>({
    ttl: 10,
    max: 10,
    allowStaleOnFetchAbort: true,
    fetchMethod: async (k, _, { signal }) => {
      return new Promise(res => {
        const t = setTimeout(() => res(k), 100)
        signal.addEventListener('abort', () => {
          clearTimeout(t)
          res()
        })
      })
    },
  })
  c.set(1, 10)
  await clock.tick(100)
  const ac = new AbortController()
  const p = c.fetch(1, { signal: ac.signal })
  ac.abort(new Error('gimme the stale value'))
  assert.equal(await p, 10)
  assert.equal(
    c.get(1, { allowStale: true, noDeleteOnStaleGet: true }),
    10,
  )
  const p2 = c.fetch(1)
  c.set(1, 100)
  assert.equal(await p2, 10)
  assert.equal(c.get(1), 100)
})

test('background update on timeout, return stale', async () => {
  let returnUndefined = false
  const c = new LRUCache<number, number, void>({
    ttl: 10,
    max: 10,
    ignoreFetchAbort: true,
    allowStaleOnFetchAbort: true,
    fetchMethod: async k => {
      return new Promise(res => {
        setTimeout(() => {
          res(returnUndefined ? undefined : k)
        }, 100)
      })
    },
  })
  const e = expose(c)
  c.set(1, 10)
  await clock.tick(100)
  const ac = new AbortController()
  const p = c.fetch(1, { signal: ac.signal })
  await new Promise<void>(res => queueMicrotask(res))
  assert.match(e.valList[0], { __staleWhileFetching: 10 })
  ac.abort(new Error('gimme the stale value'))
  assert.equal(await p, 10)
  assert.equal(c.get(1, { allowStale: true }), 10)
  await clock.tick(200)
  await new Promise<void>(res => queueMicrotask(res)).then(() => {})
  assert.equal(e.valList[0], 1, 'got updated value later')

  c.set(1, 99)
  await clock.tick(100)
  returnUndefined = true
  const ac2 = new AbortController()
  const p2 = c.fetch(1, { signal: ac2.signal })
  await new Promise<void>(res => queueMicrotask(res))
  assert.match(e.valList[0], { __staleWhileFetching: 99 })
  ac2.abort(new Error('gimme stale 99'))
  assert.equal(await p2, 99)
  assert.match(e.valList[0], { __staleWhileFetching: 99 })
  assert.equal(c.get(1, { allowStale: true }), 99)
  assert.match(e.valList[0], { __staleWhileFetching: 99 })
  await clock.tick(200)
  await new Promise<void>(res => queueMicrotask(res))
  assert.equal(e.valList[0], 99)
})

test('fetch context required if set in ctor type', async () => {
  const c = new LRUCache<string, string, { a: number }>({
    max: 5,
    fetchMethod: async (k, _, { context }) => {
      if (k === 'y') assert.equal<unknown>(context, undefined)
      else if (k === 'z') assert.deepEqual<unknown>(context, { x: 1 })
      else assert.deepEqual<unknown>(context, { a: 1 })
      return k
    },
  })
  c.fetch('x', { context: { a: 1 } })
  //@ts-expect-error
  c.fetch('y')
  //@ts-expect-error
  c.fetch('z', { context: { x: 1 } })

  const c2 = new LRUCache<string, string, void>({
    max: 5,
    fetchMethod: async (k, _, { context }) => {
      if (k === 'y') assert.equal<unknown>(context, undefined)
      else if (k === 'z') assert.deepEqual<unknown>(context, { x: 1 })
      else assert.deepEqual<unknown>(context, { a: 1 })
      return k
    },
  })
  //@ts-expect-error
  c2.fetch('x', { context: { a: 1 } })
  c2.fetch('y')
  c2.fetch('y', { allowStale: true })
  //@ts-expect-error
  c2.fetch('z', { context: { x: 1 } })
})

test('has false for pending fetch without stale val', async () => {
  const c = new LRUCache<number, number>({
    max: 10,
    fetchMethod: async (key: number) =>
      new Promise<number>(r => setTimeout(() => r(key), 10)),
  })
  const e = expose(c)
  {
    const p = c.fetch(1)
    const index = e.keyMap.get(1) as number
    assert.notEqual<unknown>(index, undefined)
    const bf = e.valList[index] as BackgroundFetch<number>
    assert(bf instanceof Promise)
    assert.equal(bf.hasOwnProperty('__staleWhileFetching'), true)
    assert.equal(c.has(1), false)
    await clock.tick(10)
    const res = await p
    assert.equal(res, 1)
    assert.equal(c.has(1), true)
  }

  {
    // background fetch that DOES have a __staleWhileFetching value
    const p = c.fetch(1, { forceRefresh: true })
    const index = e.keyMap.get(1) as number
    assert.notEqual<unknown>(index, undefined)
    const bf = e.valList[index] as BackgroundFetch<number>
    assert(bf instanceof Promise)
    assert.equal(bf.__staleWhileFetching, 1)
    assert.equal(c.has(1), true)
    await clock.tick(10)
    const res = await p
    assert.equal(res, 1)
    assert.equal(c.has(1), true)
  }
})

test('properly dispose when using fetch', async () => {
  const disposes: [number, number, string][] = []
  const disposeAfters: [number, number, string][] = []
  let i = 0
  const c = new LRUCache<number, number>({
    max: 3,
    ttl: 10,
    dispose: (key, val, reason) => disposes.push([key, val, reason]),
    disposeAfter: (key, val, reason) =>
      disposeAfters.push([key, val, reason]),
    fetchMethod: async () => Promise.resolve(i++),
  })
  assert.equal(await c.fetch(1), 0)
  await clock.tick(20)
  assert.equal(await c.fetch(1), 1)
  assert.deepEqual(disposes, [[0, 1, 'set']])
  assert.deepEqual(disposeAfters, [[0, 1, 'set']])
})

test('allowStaleOnFetchAbort and ignoreFetchAbort', async () => {
  const c = new LRUCache<number, number, void>({
    ttl: 10,
    max: 10,
    ignoreFetchAbort: true,
    allowStaleOnFetchAbort: true,
    fetchMethod: async k => {
      return new Promise(res => {
        setTimeout(() => {
          res(k)
        }, 100)
      })
    },
  })
  const ac = new AbortController()
  const p = c.fetch(1, { signal: ac.signal })
  await new Promise<void>(res => queueMicrotask(res))
  ac.abort(new Error('gimme the stale value'))
  assert.equal(await p, undefined)
  assert.equal(c.get(1, { allowStale: true }), undefined)
  await clock.tick(100)
  await new Promise<void>(res => queueMicrotask(res)).then(() => {})
  assert.equal(c.get(1), 1)
})

// this is allowed by the types? maybe shouldn't be?
test('a fetch method that does not return a promise', async () => {
  const c = new LRUCache<number, number>({
    ttl: 10,
    max: 10,
    fetchMethod: k => k,
  })
  const x = await c.fetch(123)
  assert.equal(x, 123)
})

test('dispose() stale value if fetch is evicted', async () => {
  const disposed: [number, number, LRUCache.DisposeReason][] = []
  const disposedAfter: [number, number, LRUCache.DisposeReason][] = []
  const c = new LRUCache<number, number>({
    ttl: 10,
    max: 3,
    dispose(v, k, r) {
      disposed.push([v, k, r])
    },
    disposeAfter(v, k, r) {
      disposedAfter.push([v, k, r])
    },
    fetchMethod: async k => {
      await new Promise<void>(res => queueMicrotask(res)).then(() => {})
      return k
    },
  })
  c.set(1, 10)
  await clock.tick(11)
  await new Promise<void>(res => queueMicrotask(res)).then(() => {})

  const p = c.fetch(1)
  await new Promise<void>(res => queueMicrotask(res)).then(() => {})
  c.set(2, 20)
  c.set(3, 30)
  c.set(4, 40)
  await assert.rejects(p, { message: 'evicted' })
  assert.deepEqual(disposed, disposedAfter)
  assert.deepEqual(disposed, [[10, 1, 'evict']])
})

test('refetch after aborted fetch rejects later', async () => {
  let calls = 0
  let fail = true
  const c = new LRUCache<number, number, void>({
    ttl: 10,
    max: 10,
    ignoreFetchAbort: true,
    allowStaleOnFetchAbort: true,
    allowStaleOnFetchRejection: true,
    fetchMethod: async k => {
      calls++
      return new Promise((res, rej) => {
        setTimeout(() => (fail ? rej(new Error('fail')) : res(k)), 100)
      })
    },
  })
  const e = expose(c)
  c.set(1, 10)
  await clock.tick(100)
  const ac = new AbortController()
  const p = c.fetch(1, { signal: ac.signal })
  await new Promise<void>(res => queueMicrotask(res))
  ac.abort(new Error('gimme the stale value'))
  assert.equal(await p, 10)
  await clock.tick(200)
  for (let i = 0; i < 5; i++) await Promise.resolve()
  assert.equal(e.valList[0], 10, 'pending promise replaced by stale value')
  fail = false
  const p2 = c.fetch(1)
  await clock.tick(100)
  assert.equal(await p2, 1, 'fetchMethod called again')
  assert.equal(calls, 2)
})

test('aborted fetch rejects later, no stale value kept', async () => {
  const c = new LRUCache<number, number, void>({
    ttl: 10,
    max: 10,
    ignoreFetchAbort: true,
    allowStaleOnFetchAbort: true,
    fetchMethod: async () =>
      new Promise((_, rej) => {
        setTimeout(() => rej(new Error('fail')), 100)
      }),
  })
  c.set(1, 10)
  await clock.tick(100)
  const ac = new AbortController()
  const p = c.fetch(1, { signal: ac.signal })
  await new Promise<void>(res => queueMicrotask(res))
  ac.abort(new Error('gimme the stale value'))
  assert.equal(await p, 10)
  await clock.tick(200)
  for (let i = 0; i < 5; i++) await Promise.resolve()
  assert.equal(c.has(1), false, 'deleted after the late rejection')
})

test('aborted fetch rejects later, after the entry is replaced', async () => {
  const c = new LRUCache<number, number, void>({
    ttl: 10,
    max: 10,
    ignoreFetchAbort: true,
    allowStaleOnFetchAbort: true,
    fetchMethod: async () =>
      new Promise((_, rej) => {
        setTimeout(() => rej(new Error('fail')), 100)
      }),
  })
  c.set(1, 10)
  await clock.tick(100)
  const ac = new AbortController()
  const p = c.fetch(1, { signal: ac.signal })
  await new Promise<void>(res => queueMicrotask(res))
  ac.abort(new Error('gimme the stale value'))
  assert.equal(await p, 10)
  c.set(1, 20)
  await clock.tick(200)
  assert.equal(
    c.get(1, { allowStale: true }),
    20,
    'the late rejection does not change the new entry',
  )
})

// https://github.com/isaacs/node-lru-cache/issues/433
for (const option of [
  'allowStaleOnFetchRejection',
  'noDeleteOnFetchRejection',
] as const) {
  test(`ignored abort resolves to undefined with ${option}`, async () => {
    let calls = 0
    let finish!: (v: undefined) => void
    const c = new LRUCache<string, string>({
      max: 10,
      ignoreFetchAbort: true,
      [option]: true,
      fetchMethod: () =>
        ++calls === 1 ? new Promise(res => (finish = res)) : 'fresh',
    })
    const ac = new AbortController()
    const p = c.fetch('a', { signal: ac.signal }).catch(() => undefined)
    ac.abort(new Error('aborted'))
    finish(undefined)
    await p
    assert.equal(c.has('a'), false)
    assert.equal(c.size, 0)
    assert.deepEqual([...c.keys()], [])
    assert.equal(await c.fetch('a'), 'fresh')
    assert.equal(calls, 2)
  })
}

// https://github.com/isaacs/node-lru-cache/issues/434
test('fetchMethod returns undefined synchronously', async () => {
  const c = new LRUCache<string, string>({
    max: 10,
    fetchMethod: () => undefined,
  })
  assert.equal(await c.fetch('a'), undefined)
  assert.equal(c.size, 0)
  await assert.rejects(c.forceFetch('a'), {
    message: 'fetch() returned undefined',
  })
})

// https://github.com/isaacs/node-lru-cache/issues/436
for (const ignoreFetchAbort of [true, false]) {
  test(`pre-aborted sync fetch is cached, ignoreFetchAbort=${ignoreFetchAbort}`, async () => {
    let calls = 0
    const c = new LRUCache<string, string>({
      max: 5,
      ignoreFetchAbort,
      allowStaleOnFetchAbort: true,
      fetchMethod: () => {
        calls++
        return 'ok'
      },
    })
    assert.equal(
      await c.fetch('x', { signal: AbortSignal.abort() }),
      undefined,
    )
    assert.equal(c.get('x'), 'ok', 'the late value is in the cache')
    assert.equal(await c.fetch('x'), 'ok')
    assert.equal(calls, 1)
    assert.equal(await c.fetch('x', { forceRefresh: true }), 'ok')
    assert.equal(calls, 2)
  })
}

// https://github.com/isaacs/node-lru-cache/issues/427
test('a stored Promise with its own hasOwnProperty value', async () => {
  const value = Object.defineProperty(
    Promise.resolve('data'),
    'hasOwnProperty',
    { value: undefined },
  )
  let fetches = 0
  const c = new LRUCache<string, Promise<string>>({
    max: 1,
    fetchMethod: () => {
      fetches++
      return Promise.resolve(Promise.resolve('unused'))
    },
  })
  assert.equal(c.set('k', value), c)
  assert.equal(c.get('k'), value)
  assert.equal(fetches, 0)
})

describe('staleFetchTimeout', () => {
  // the fetchMethod settles after state.delay ms, with k * 100 + calls
  const setup = (
    opts: LRUCache.OptionsBase<number, number, unknown> = {},
  ) => {
    const state: {
      delay: number
      fail: boolean
      calls: number
      signal?: AbortSignal
    } = { delay: 100, fail: false, calls: 0 }
    const c = new LRUCache<number, number>({
      ttl: 1000,
      max: 10,
      staleFetchTimeout: 50,
      fetchMethod: async (k, _, { signal }) => {
        const n = ++state.calls
        state.signal = signal
        return new Promise<number>((res, rej) => {
          setTimeout(
            () => (state.fail ? rej(new Error('fail')) : res(k * 100 + n)),
            state.delay,
          )
        })
      },
      ...opts,
    })
    return { c, state }
  }
  // key 1 has the stale value 1
  const setupStale = async (
    opts?: LRUCache.OptionsBase<number, number, unknown>,
  ) => {
    const s = setup(opts)
    s.c.set(1, 1)
    await clock.tick(1100)
    return s
  }

  test('must be a positive integer', () => {
    assert.throws(
      () =>
        new LRUCache({
          max: 1,
          fetchMethod: async () => 1,
          staleFetchTimeout: 1.5,
        }),
      TypeError,
    )
    assert.throws(
      () =>
        new LRUCache({
          max: 1,
          fetchMethod: async () => 1,
          staleFetchTimeout: NaN,
        }),
      TypeError,
    )
  })

  test('no stale value: wait for the fetchMethod', async () => {
    const { c } = setup()
    let done = false
    const p = c.fetch(1).then(v => {
      done = true
      return v
    })
    await clock.tick(50)
    assert.equal(done, false)
    await clock.tick(50)
    assert.equal(await p, 101)
  })

  test('fetchMethod settles in time: fresh value', async () => {
    const { c, state } = await setupStale()
    state.delay = 10
    const s: LRUCache.Status<number, number> = {}
    const p = c.fetch(1, { status: s })
    await clock.tick(10)
    assert.equal(await p, 101)
    assert.equal(s.fetchTimedOut, undefined)
    assert.equal(s.returnedStale, undefined)
    await clock.tick(100)
    assert.equal(c.get(1), 101, 'not affected by the timer')
  })

  test('timeout: stale value, updated in the background', async () => {
    const { c, state } = await setupStale()
    const s: LRUCache.Status<number, number> = {}
    const p = c.fetch(1, { status: s })
    await clock.tick(50)
    assert.equal(await p, 1)
    assert.equal(s.fetchTimedOut, true)
    assert.equal(s.returnedStale, true)
    assert.equal(
      await c.fetch(1),
      1,
      'joins the pending fetch, stale at once',
    )
    assert.equal(state.calls, 1)
    await clock.tick(50)
    assert.equal(c.get(1), 101, 'updated when the fetchMethod resolved')
  })

  test('timeout, then rejection: refetch next time', async () => {
    const { c, state } = await setupStale()
    state.fail = true
    const p = c.fetch(1)
    await clock.tick(50)
    assert.equal(await p, 1)
    await clock.tick(50)
    assert.equal(c.has(1), false, 'deleted after the late rejection')
    state.fail = false
    const p2 = c.fetch(1)
    await clock.tick(100)
    assert.equal(await p2, 102, 'fetchMethod called again')
  })

  test('timeout, then rejection, noDeleteOnFetchRejection', async () => {
    const { c, state } = await setupStale({
      noDeleteOnFetchRejection: true,
    })
    state.fail = true
    const p = c.fetch(1)
    await clock.tick(50)
    assert.equal(await p, 1)
    await clock.tick(50)
    assert.equal(c.peek(1, { allowStale: true }), 1, 'kept stale value')
    state.fail = false
    state.delay = 10
    const p2 = c.fetch(1)
    await clock.tick(10)
    assert.equal(await p2, 102, 'fetchMethod called again')
  })

  test('timeout, then abort: fetch() not affected', async () => {
    const { c, state } = await setupStale()
    const ac = new AbortController()
    const p = c.fetch(1, { signal: ac.signal })
    await clock.tick(50)
    assert.equal(await p, 1)
    assert.equal(state.signal?.aborted, false)
    ac.abort(new Error('too late'))
    assert.equal(state.signal?.aborted, true, 'fetchMethod sees the abort')
    await clock.tick(50)
    assert.equal(c.get(1), 101)
  })

  test('abort before timeout', async () => {
    const { c } = await setupStale()
    const ac = new AbortController()
    const p = c.fetch(1, { signal: ac.signal })
    ac.abort(new Error('nope'))
    await assert.rejects(p, { message: 'nope' })
    await clock.tick(100)
  })

  test('ignored abort before timeout: the timeout still applies', async () => {
    const { c } = await setupStale({ ignoreFetchAbort: true })
    const ac = new AbortController()
    const p = c.fetch(1, { signal: ac.signal })
    ac.abort(new Error('ignored'))
    await clock.tick(50)
    assert.equal(await p, 1)
    await clock.tick(50)
    assert.equal(c.get(1), 101)
  })

  test('signal aborted before the fetch, allowStaleOnFetchAbort', async () => {
    const { c } = await setupStale({ allowStaleOnFetchAbort: true })
    const signal = AbortSignal.abort(new Error('already'))
    assert.equal(await c.fetch(1, { signal }), 1)
    await clock.tick(100)
    assert.equal(c.get(1), 101, 'updated when the fetchMethod resolved')
  })

  test('per-call option', async () => {
    const { c } = await setupStale()
    let done = false
    const p = c.fetch(1, { staleFetchTimeout: 0 }).then(v => {
      done = true
      return v
    })
    await clock.tick(50)
    assert.equal(done, false)
    await clock.tick(50)
    assert.equal(await p, 101, 'waited for the fetchMethod')
  })

  test('set in the fetchMethod', async () => {
    const c = new LRUCache<number, number>({
      ttl: 1000,
      max: 10,
      fetchMethod: async (_, __, { options }) => {
        options.staleFetchTimeout = 50
        return new Promise<number>(res => setTimeout(() => res(2), 100))
      },
    })
    c.set(1, 1)
    await clock.tick(1100)
    const p = c.fetch(1)
    await clock.tick(50)
    assert.equal(await p, 1)
    await clock.tick(50)
    assert.equal(c.get(1), 2)
  })
})
