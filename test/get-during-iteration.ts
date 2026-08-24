import t from 'tap'
import { LRUCache } from '../src/index.js'

// get() during iteration moves the entry to the most recently used
// position. Each key must still be visited exactly once.

const c = new LRUCache<number, number>({ max: 5 })
for (let i = 0; i < 5; i++) c.set(i, i)

const visited: number[] = []
t.doesNotThrow(() => {
  for (const k of c.keys()) {
    visited.push(k)
    c.get(k)
    if (visited.length > 10) throw new Error('infinite loop')
  }
}, 'iteration terminates')

t.same(
  visited.sort((a, b) => a - b),
  [0, 1, 2, 3, 4],
)

t.test('delete during iteration does not revisit a key', t => {
  const r = new LRUCache<number, number>({ max: 2 })
  r.set(0, 0).set(1, 1)
  const rvisited: number[] = []
  for (const key of r.rkeys()) {
    rvisited.push(key)
    if (key === 1) r.delete(key)
  }
  t.same(rvisited, [0, 1])
  t.same([...r.keys()], [0])

  const f = new LRUCache<number, number>({ max: 2 })
  f.set(0, 0).set(1, 1)
  f.delete(0)
  f.set(2, 2)
  const fvisited: number[] = []
  for (const key of f.keys()) {
    fvisited.push(key)
    if (key === 1) f.delete(key)
  }
  t.same(fvisited, [2, 1])
  t.same([...f.keys()], [2])
  t.end()
})
