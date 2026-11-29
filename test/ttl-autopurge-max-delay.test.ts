import {
  assert,
  beforeEach,
  fakeClock,
  type FakeClock,
  stub,
  test,
} from 'ubqtest'
import { LRUCache } from '../dist/esm/node/index.js'

// setTimeout delays over 2^31-1 ms overflow, and node fires them after
// 1ms. The autopurge timer would then find that the item is not stale yet,
// and set another timer for the (still huge) remaining time, and so on.
const maxDelay = 2 ** 31 - 1
const day = 24 * 60 * 60 * 1000

const delays: number[] = []
let clock: FakeClock
beforeEach(() => {
  clock = fakeClock()
  const st = globalThis.setTimeout
  stub(globalThis, 'setTimeout', ((fn: () => void, ms: number) => {
    delays.push(ms)
    return st(fn, ms)
  }) as typeof setTimeout)
})

test('ttl over 2^31-1 is capped, and set again for what remains', async () => {
  const ttl = 30 * day
  const c = new LRUCache<string, number>({
    ttl,
    ttlAutopurge: true,
    ttlResolution: 0,
  })
  delays.length = 0
  c.set('a', 1)
  assert.deepEqual(delays, [maxDelay], 'delay capped at 2^31-1')

  // fires at the cap, but the item isn't stale, so wait for the rest
  await clock.tick(maxDelay)
  assert.equal(c.size, 1, 'not purged before the ttl')
  assert.equal(delays.length, 2, 'one more timer for the remaining time')
  assert(delays.every(d => d <= maxDelay))
  assert(delays[1]! <= ttl - maxDelay + 1, 'only waits for what remains')

  await clock.tick(ttl - maxDelay - 100)
  assert.equal(c.size, 1, 'still not stale')
  await clock.tick(102)
  assert.equal(c.size, 0, 'purged just after the ttl')
  assert.equal(c.has('a'), false)
  assert(delays.every(d => d <= maxDelay))
  assert.equal(delays.length, 2, 'timers are not set in a loop')
})

test('ttl of exactly 2^31-1 is capped', async () => {
  const c = new LRUCache<string, number>({
    ttl: maxDelay,
    ttlAutopurge: true,
    ttlResolution: 0,
  })
  delays.length = 0
  c.set('a', 1)
  assert.deepEqual(delays, [maxDelay])
  // the timer fires exactly at the ttl, when the item is not stale yet
  await clock.tick(maxDelay)
  assert.equal(c.size, 1)
  await clock.tick(2)
  assert.equal(c.size, 0, 'purged 1ms later')
  assert(delays.every(d => d <= maxDelay))
  assert.equal(delays.length, 2)
})

test('ttl that fits is not changed', async () => {
  const c = new LRUCache<string, number>({
    ttl: day,
    ttlAutopurge: true,
    ttlResolution: 0,
  })
  delays.length = 0
  c.set('a', 1)
  assert.deepEqual(delays, [day + 1])
  await clock.tick(day + 1)
  assert.equal(c.size, 0)
})
