import { LRUCache } from 'lru-cache'
import { assert, beforeAll, test } from 'ubqtest'

const cache = new LRUCache({
  max: 10_000,
  ttl: 1_000,
  ttlAutopurge: true,
})

beforeAll(async () => {
  const tasks = []
  for (let i = 0; i < 10_000; i++) {
    tasks.push(
      new Promise<void>(resolve => {
        const delay = Math.floor(Math.random() * 500)
        setTimeout(() => {
          const key = `item-${i}`
          cache.set(key, {})
          resolve()
        }, delay)
      }),
    )
  }
  await Promise.all(tasks)
})

test('verify all get autopurged', () =>
  new Promise<void>(end => {
    setTimeout(() => {
      assert.deepEqual(
        {
          size: cache.size,
          dumpLength: cache.dump().length,
          keys: [...cache.keys()],
          values: [...cache.values()],
          entries: [...cache.entries()],
        },
        {
          size: 0,
          dumpLength: 0,
          keys: [],
          values: [],
          entries: [],
        },
      )
      end()
    }, 2000)
  }))
