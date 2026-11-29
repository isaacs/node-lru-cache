import { assert, test } from 'ubqtest'
import { LRUCache as LRU } from '../dist/esm/node/index.js'
import { expose } from './fixtures/expose.js'

const max = 10000
const cache = new LRU<string, string[]>({ max })

import crypto from 'crypto'
// this test does a lot of work, and CI machines can be slow
test(
  'keys and values stay at the correct index under load',
  { timeout: 60_000 },
  () => {
    const getVal = (): [string, string, string, string] => [
      crypto.randomBytes(12).toString('hex'),
      crypto.randomBytes(12).toString('hex'),
      crypto.randomBytes(12).toString('hex'),
      crypto.randomBytes(12).toString('hex'),
    ]

    const seeds: [string, [string, string, string, string]][] = Array.from(
      {
        length: max * 3,
      },
    )
    // fill up the cache to start
    for (let i = 0; i < max * 3; i++) {
      const v = getVal()
      seeds[i] = [v.join(':'), v]
    }
    const verifyCache = () => {
      // walk down the internal list ensuring that every key is the key to that
      // index in the keyMap, and the value matches.
      const e = expose(cache)
      for (const [k, i] of e.keyMap.entries()) {
        const v = e.valList[i] as string[]
        const key = e.keyList[i]
        if (k !== key) {
          assert.equal<unknown>(k, key, 'key at proper index')
        }
        if (v.join(':') !== k) {
          assert.equal(k, v.join(':'), 'proper value at index')
        }
      }
    }

    let cycles = 0
    const cycleLength = Math.floor(max / 100)
    while (cycles < max * 5) {
      const r = Math.floor(Math.random() * seeds.length)
      const seed = seeds[r]
      if (!seed) throw new Error('impossible')
      const v = cache.get(seed[0])
      if (v === undefined) {
        cache.set(seed[0], seed[1])
      } else {
        assert.equal(v.join(':'), seed[0], 'correct get ' + cycles)
      }
      if (++cycles % cycleLength === 0) {
        verifyCache()
      }
    }
  },
)
