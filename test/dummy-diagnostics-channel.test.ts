import { assert, mockImport, test } from 'ubqtest'
import actualDC from 'node:diagnostics_channel'

test('diagnostics channel loads polyfills then fills in', async () => {
  const dc = await mockImport(
    () => import('../src/diagnostics-channel-esm.mjs'),
    [[() => import('node:diagnostics_channel'), actualDC]],
  )
  actualDC.subscribe('lru-cache:metrics', () => {})
  const tc = actualDC.tracingChannel('lru-cache')
  tc.subscribe({
    start: () => {},
    asyncStart: () => {},
    asyncEnd: () => {},
    error: () => {},
    end: () => {},
  })

  // verify that the dummies were only used until being loaded
  assert.equal(dc.metrics.hasSubscribers, false)
  assert.equal(dc.tracing.hasSubscribers, false)
  assert.equal(actualDC.channel('lru-cache:metrics').hasSubscribers, true)
  assert.equal(tc.hasSubscribers, true)
  await new Promise<void>(res => setTimeout(res))
  assert.equal(dc.metrics.hasSubscribers, true)
  assert.equal(dc.tracing.hasSubscribers, true)
  assert.equal(actualDC.channel('lru-cache:metrics').hasSubscribers, true)
  assert.equal(tc.hasSubscribers, true)
})

test('dummy dc that just says no subs', async () => {
  const dc = await mockImport(
    () => import('../src/diagnostics-channel-esm.mjs'),
    [
      [
        () => import('node:diagnostics_channel'),
        {
          channel: () => {
            throw new Error('no metrics channel for you!')
          },
          tracingChannel: () => {
            throw new Error('no tracingChannel for you!')
          },
        },
      ],
    ],
  )
  assert.equal(dc.metrics.hasSubscribers, false)
  assert.equal(dc.tracing.hasSubscribers, false)
  // these still have subs from previous test though
  assert.equal(actualDC.channel('lru-cache:metrics').hasSubscribers, true)
  assert.equal(actualDC.tracingChannel('lru-cache').hasSubscribers, true)
  await new Promise<void>(res => setTimeout(res))
  // still dummies
  assert.equal(dc.metrics.hasSubscribers, false)
  assert.equal(dc.tracing.hasSubscribers, false)
})
