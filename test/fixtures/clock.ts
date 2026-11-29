import { cleanup, fakeClock, stub, type FakeClock } from 'ubqtest'

let active: FakeClock | undefined

// A fake clock where performance.now() is the time of the clock. The
// status objects in snapshots then have the same times in each run.
// A second call in the same test returns the same clock, because
// test/tracing.test.ts runs the hooks of many test files in each test.
export const fixedClock = (now = 1) => {
  if (active) return active
  const clock = (active = fakeClock({ now }))
  stub(performance, 'now', () => clock.now)
  cleanup(() => (active = undefined))
  return clock
}
