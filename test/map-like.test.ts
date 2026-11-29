import { assert, beforeEach, cleanup, type FakeClock, test } from 'ubqtest'
import { fixedClock } from './fixtures/clock.js'
let clock: FakeClock
beforeEach(() => {
  clock = fixedClock()
})

import { LRUCache as LRU } from '../dist/esm/node/index.js'
import { expose } from './fixtures/expose.js'

const entriesFromForeach = <K extends {}, V extends {}>(
  c: LRU<K, V>,
): [k: K, v: V][] => {
  const e: [k: K, v: V][] = []
  c.forEach((v, k) => e.push([k, v]))
  return e
}
const entriesFromRForeach = <K extends {}, V extends {}>(
  c: LRU<K, V>,
): [k: K, v: V][] => {
  const e: [k: K, v: V][] = []
  c.rforEach((v, k) => e.push([k, v]))
  return e
}

test('bunch of iteration things', async () => {
  const resolves: Record<number, (s: string) => void> = {}

  const c = new LRU<number, string>({
    max: 5,
    maxSize: 5,
    sizeCalculation: () => 1,
    fetchMethod: k => new Promise(resolve => (resolves[k] = resolve)),
  })

  assert.snapshot([...c.keys()], 'empty, keys')
  assert.snapshot([...c.values()], 'empty, values')
  assert.snapshot([...c.entries()], 'empty, entries')
  assert.snapshot(entriesFromForeach(c), 'empty, foreach')
  assert.snapshot([...c.rkeys()], 'empty, rkeys')
  assert.snapshot([...c.rvalues()], 'empty, rvalues')
  assert.snapshot([...c.rentries()], 'empty, rentries')
  assert.snapshot(entriesFromRForeach(c), 'empty, rforeach')
  assert.snapshot(c.dump(), 'empty, dump')

  const p99 = c.fetch(99)
  const testp99 = assert.rejects(p99, Error, 'aborted by eviction')
  const p123 = c.fetch(123)

  assert.snapshot([...c.keys()], 'pending fetch, keys')
  assert.snapshot([...c.values()], 'pending fetch, values')
  assert.snapshot([...c.entries()], 'pending fetch, entries')
  assert.snapshot(entriesFromForeach(c), 'pending fetch, foreach')
  assert.snapshot([...c.rkeys()], 'pending fetch, rkeys')
  assert.snapshot([...c.rvalues()], 'pending fetch, rvalues')
  assert.snapshot([...c.rentries()], 'pending fetch, rentries')
  assert.snapshot(entriesFromRForeach(c), 'pending fetch, rforeach')
  assert.snapshot(c.dump(), 'pending fetch, dump')

  for (let i = 0; i < 3; i++) {
    c.set(i, String(i))
  }

  resolves[123]?.('123')
  assert.equal(await p123, '123')
  assert.snapshot([...c.keys()], 'fetch 123 resolved, keys')
  assert.snapshot([...c.values()], 'fetch 123 resolved, values')
  assert.snapshot([...c.entries()], 'fetch 123 resolved, entries')
  assert.snapshot(entriesFromForeach(c), 'fetch 123 resolved, foreach')
  assert.snapshot([...c.rkeys()], 'fetch 123 resolved, rkeys')
  assert.snapshot([...c.rvalues()], 'fetch 123 resolved, rvalues')
  assert.snapshot([...c.rentries()], 'fetch 123 resolved, rentries')
  assert.snapshot(entriesFromRForeach(c), 'fetch 123 resolved, rforeach')
  assert.snapshot(c.dump(), 'fetch 123 resolved, dump')

  for (let i = 3; i < 8; i++) {
    c.set(i, String(i))
  }

  assert.snapshot([...c.keys()], 'keys')
  assert.snapshot([...c.values()], 'values')
  assert.snapshot([...c.entries()], 'entries')
  assert.snapshot([...c.rkeys()], 'rkeys')
  assert.snapshot([...c.rvalues()], 'rvalues')
  assert.snapshot([...c.rentries()], 'rentries')
  assert.snapshot(c.dump(), 'dump')

  c.set(4, 'new value 4')
  assert.snapshot([...c.keys()], 'keys, new value 4')
  assert.snapshot([...c.values()], 'values, new value 4')
  assert.snapshot([...c.entries()], 'entries, new value 4')
  assert.snapshot([...c.rkeys()], 'rkeys, new value 4')
  assert.snapshot([...c.rvalues()], 'rvalues, new value 4')
  assert.snapshot([...c.rentries()], 'rentries, new value 4')
  assert.snapshot(c.dump(), 'dump, new value 4')

  resolves[99]?.('99')
  await testp99
  assert.snapshot([...c.keys()], 'keys, resolved fetch 99 too late')
  assert.snapshot([...c.values()], 'values, resolved fetch 99 too late')
  assert.snapshot([...c.entries()], 'entries, resolved fetch 99 too late')
  assert.snapshot([...c.rkeys()], 'rkeys, resolved fetch 99 too late')
  assert.snapshot([...c.rvalues()], 'rvalues, resolved fetch 99 too late')
  assert.snapshot(
    [...c.rentries()],
    'rentries, resolved fetch 99 too late',
  )
  assert.snapshot(c.dump(), 'dump, resolved fetch 99 too late')

  // pretend an entry is stale for some reason
  c.set(7, 'stale', { ttl: 1, size: 1 })
  const e = expose(c)
  const idx = e.keyMap.get(7)
  if (!e.starts) throw new Error('no starts??')
  e.starts[idx as number] = performance.now() - 10000
  const seen: number[] = []
  for (const i of e.indexes()) {
    seen[i] = seen[i] || 0
    seen[i]++
    if ((seen[i] as number) > 2) {
      throw new Error('cycle on ' + i)
    }
  }
  seen.length = 0
  for (const i of e.rindexes()) {
    seen[i] = seen[i] || 0
    seen[i]++
    if ((seen[i] as number) > 2) {
      throw new Error('cycle on ' + i)
    }
  }
  assert.snapshot([...c.keys()], 'keys, 7 stale')
  assert.snapshot([...c.values()], 'values, 7 stale')
  assert.snapshot([...c.entries()], 'entries, 7 stale')
  assert.snapshot([...c.rkeys()], 'rkeys, 7 stale')
  assert.snapshot([...c.rvalues()], 'rvalues, 7 stale')
  assert.snapshot([...c.rentries()], 'rentries, 7 stale')
  assert.snapshot(c.dump(), 'dump, 7 stale')

  const feArr: any[] = []
  c.forEach((value, key) => feArr.push([value, key]))
  assert.snapshot(feArr, 'forEach, no thisp')
  const rfeArr: any[] = []
  c.rforEach((value, key) => rfeArr.push([value, key]))
  assert.snapshot(rfeArr, 'rforEach, no thisp')
  const feArrThisp: any[] = []
  const thisp = { a: 1 }
  c.forEach(function (this: typeof thisp, value, key) {
    feArrThisp.push([value, key, this])
  }, thisp)
  assert.snapshot(feArrThisp, 'forEach, with thisp')
  const rfeArrThisp: any[] = []
  const rthisp = { r: 1 }
  c.rforEach(function (this: typeof thisp, value, key) {
    rfeArrThisp.push([value, key, this])
  }, rthisp)
  assert.snapshot(rfeArrThisp, 'forEach, with thisp')

  // when cache is empty, these should do nothing
  const empty = new LRU({ max: 10 })
  empty.forEach(() => {
    throw new Error('fail empty forEach')
  })
  empty.rforEach(() => {
    throw new Error('fail empty rforEach')
  })
})
