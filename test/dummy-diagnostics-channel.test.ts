import { assert, mockImport, test } from 'ubqtest'
import actualDC from 'node:diagnostics_channel'

test('diagnostics channel loads polyfills then fills in', async () => {
  // The module can get the channels before or after mockImport()
  // resolves, so record when it gets them.
  let loaded = false
  const dc = await mockImport(
    () => import('../src/diagnostics-channel-esm.mjs'),
    [
      [
        () => import('node:diagnostics_channel'),
        {
          channel: (name: string | symbol) => {
            loaded = true
            return actualDC.channel(name)
          },
        },
      ],
    ],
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
  assert.equal(dc.metrics.hasSubscribers, loaded)
  assert.equal(dc.tracing.hasSubscribers, loaded)
  assert.equal(actualDC.channel('lru-cache:metrics').hasSubscribers, true)
  assert.equal(tc.hasSubscribers, true)
  await new Promise<void>(res => setTimeout(res))
  assert.equal(loaded, true)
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

test('the variants with no node:diagnostics_channel have no subs', async () => {
  for (const dc of [
    await import('../src/diagnostics-channel-browser.js'),
    await import('../src/diagnostics-channel-react-native.js'),
  ]) {
    assert.equal(dc.metrics.hasSubscribers, false)
    assert.equal(dc.tracing.hasSubscribers, false)
  }
})
