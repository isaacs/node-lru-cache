import { assert, stub, test } from 'ubqtest'
import { LRUCache } from '../dist/esm/node/index.js'

// https://github.com/isaacs/node-lru-cache/issues/427
// The cache keeps the clock value for ttlResolution ms. If the purge timer
// fires while the kept value shows an age equal to the ttl, then the item
// is not stale yet, and the time that remains is 0. The cache must set one
// more timer, or the item is never purged.
test('ttlAutopurge sets a timer again when it fires at age equal to ttl', () => {
  let now = 1
  const pending = new Map<object, { due: number; fn: () => void }>()
  stub(globalThis, 'setTimeout', ((fn: () => void, ms: number) => {
    const handle = { unref() {} }
    pending.set(handle, { due: now + Math.max(1, ms), fn })
    return handle
  }) as unknown as typeof setTimeout)
  stub(globalThis, 'clearTimeout', ((handle: object) => {
    pending.delete(handle)
  }) as unknown as typeof clearTimeout)

  // run each timer that is due at or before the target, in order
  const advance = (target: number) => {
    for (let count = 0; count < 200; count++) {
      const next = [...pending]
        .filter(([, task]) => task.due <= target)
        .sort((a, b) => a[1].due - b[1].due)[0]
      if (!next) break
      pending.delete(next[0])
      now = next[1].due
      next[1].fn()
    }
    now = target
  }

  const disposed: unknown[][] = []
  const c = new LRUCache<string, string>({
    max: 1,
    ttl: 1,
    ttlAutopurge: true,
    perf: { now: () => now },
    dispose: (...event) => disposed.push(event),
  })
  c.set('key', 'value')
  advance(2)
  // this reads the clock at age 1, and the cache keeps that value
  assert.equal(c.peek('key'), 'value', 'not stale at age equal to ttl')
  assert.equal(c.size, 1)
  assert.deepEqual(disposed, [])

  advance(100)
  assert.equal(c.size, 0, 'purged with no get() or has() call')
  assert.deepEqual(disposed, [['value', 'key', 'expire']])
  assert.equal(pending.size, 0, 'no timer remains')
})
