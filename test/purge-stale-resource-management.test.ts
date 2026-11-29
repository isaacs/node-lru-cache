if (typeof performance === 'undefined') {
  Object.assign(global, {
    performance: (await import('perf_hooks')).performance,
  })
}

import { assert, test } from 'ubqtest'

// verify that a large number of ttlAutopurge timeouts won't
// result in a resource exhaustion problem due to timers being
// created.

let timeouts = 0
const origST = global.setTimeout
const newST = function (
  this: any,
  ...args: Parameters<typeof setTimeout>
) {
  ++timeouts
  return origST.apply(this, args)
}
let clears = 0
const origCT = global.clearTimeout
const newCT = function (
  this: any,
  ...args: Parameters<typeof clearTimeout>
) {
  ++clears
  return origCT.apply(this, args)
}

//@ts-ignore
global.setTimeout = newST
//@ts-ignore
global.clearTimeout = newCT

const { LRUCache: LRU } = await import('../dist/esm/node/index.js')

test('a cache that overwrites a hot key many times', async () => {
  const cache = new LRU<string, number>({
    ttl: 10,
    ttlAutopurge: true,
  })

  const N = 10 //_000
  for (let i = 0; i < N; i++) {
    cache.set('hot-key', i)
  }
  assert.equal(timeouts, N)
  assert.equal(clears, N - 1)

  timeouts = 0
  clears = 0
  cache.set('hot-key', 99, { ttl: 0 })
  const clearsAfterSetTTL0 = clears
  const timeoutsAfterSetTTL0 = timeouts

  assert.equal(timeoutsAfterSetTTL0, 0)
  assert.equal(clearsAfterSetTTL0, 1)

  timeouts = 0
  clears = 0
  cache.set('hot-key', 100)
  const clearsAfterSetTTLDef = clears
  const timeoutsAfterSetTTLDef = timeouts
  assert.equal(clearsAfterSetTTLDef, 0)
  assert.equal(timeoutsAfterSetTTLDef, 1)

  timeouts = 0
  clears = 0
  cache.delete('hot-key')
  const clearsAfterDelete = clears
  const timeoutsAfterDelete = timeouts
  assert.equal(clearsAfterDelete, 1)
  assert.equal(timeoutsAfterDelete, 0)
})

test('evicting an item means no need for autopurge', async () => {
  const cache = new LRU<string, number>({
    ttl: 10,
    max: 5,
    ttlAutopurge: true,
  })

  timeouts = 0
  clears = 0
  cache.set('a', 1)
  const clearsAfterSet = clears
  const timeoutsAfterSet = timeouts
  assert.equal(clearsAfterSet, 0)
  assert.equal(timeoutsAfterSet, 1)

  timeouts = 0
  clears = 0
  cache.set('b', 1, { ttl: 0 })
  cache.set('c', 1, { ttl: 0 })
  cache.set('d', 1, { ttl: 0 })
  cache.set('e', 1, { ttl: 0 })
  cache.set('f', 1, { ttl: 0 })

  const clearsAfterEvict = clears
  const timeoutsAfterEvict = timeouts
  assert.equal(clearsAfterEvict, 1)
  assert.equal(timeoutsAfterEvict, 0)
})

test('clearing list clears autopurge timers', async () => {
  const cache = new LRU<string, number>({
    ttl: 10,
    max: 5,
    ttlAutopurge: true,
  })

  timeouts = 0
  clears = 0
  cache.set('a', 1)
  cache.set('b', 1)
  cache.set('c', 1)
  cache.set('d', 1)
  const clearsAfterSet = clears
  const timeoutsAfterSet = timeouts
  assert.equal(clearsAfterSet, 0)
  assert.equal(timeoutsAfterSet, 4)

  timeouts = 0
  clears = 0
  cache.clear()

  const clearsAfterClear = clears
  const timeoutsAfterClear = timeouts
  assert.equal(clearsAfterClear, 4)
  assert.equal(timeoutsAfterClear, 0)
})
