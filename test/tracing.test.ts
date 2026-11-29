import { afterEach, assert } from 'ubqtest'
import { tracingChannel, subscribe } from 'node:diagnostics_channel'
import type { LRUCache } from '../dist/esm/node/index.js'
import { noStack } from './fixtures/status.js'

// Run the tests of the other files with subscribers on the metrics and
// tracing channels, and compare the messages of each test with a
// snapshot.

type Status = LRUCache.Status<unknown, unknown>
const metrics: Status[] = []

subscribe(
  'lru-cache:metrics',
  (message: unknown, name: string | symbol) => {
    assert.equal(name, 'lru-cache:metrics')
    metrics.push(message as Status)
  },
)
const traces = new Map<Status, string[]>()

const trace = (name: string) => (message: unknown) => {
  const status = message as Status
  const ts: string[] = traces.get(status) ?? []
  ts.push(name)
  traces.set(status, ts)
}

tracingChannel('lru-cache').subscribe({
  start: trace('start'),
  asyncStart: trace('asyncStart'),
  asyncEnd: trace('asyncEnd'),
  error: trace('error'),
  end: trace('end'),
})

// The cache object has many fields that are not part of the message.
const clean = (status: Status) =>
  noStack(
    status.cache ? { ...status, cache: String(status.cache) } : status,
  )

afterEach(() => {
  const m = metrics.map(clean)
  const t = [...traces].map(([status, names]) => [clean(status), names])
  // clear first, so that a failure here does not change the next test
  metrics.length = 0
  traces.clear()
  assert.snapshot(m, 'metrics')
  assert.snapshot(t, 'traces')
})

await import('./basic.test.js')
await import('./dispose.test.js')
await import('./fetch.test.js')
await import('./lost-background-fetch.test.js')
await import('./memo.test.js')
await import('./reverse-iterate-delete-all.test.js')
await import('./size-calculation.test.js')
await import('./ttl.test.js')
await import('./unbounded-warning.test.js')
