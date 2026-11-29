import { assert, test } from 'ubqtest'
import { LRUCache as LRU } from '../dist/esm/node/index.js'
import { expose } from './fixtures/expose.js'

const c = new LRU({ max: 5 })
const exp = expose(c)

test('list integrity', () => {
  const e = (index: number) => ({
    index,
    prev: exp.prev[index],
    _:
      index === exp.tail ? 'T'
      : index === exp.head ? 'H'
      : '' + index,
    next: exp.next[index],
    head: exp.head,
    tail: exp.tail,
  })
  const snap = () => {
    const a: ReturnType<typeof e>[] = []
    for (let i = 0; i < 5; i++) {
      a.push(e(i))
    }
    return a
  }
  const integrity = (msg: string) => {
    for (let i = 0; i < c.max; i++) {
      if (i !== exp.head) {
        assert.equal(
          exp.next[exp.prev[i] as number],
          i,
          `${msg}: n[p[i]] === i`,
        )
      }
      if (i !== exp.tail) {
        assert.equal(
          exp.prev[exp.next[i] as number],
          i,
          `${msg}: p[n[i]] === i`,
        )
      }
    }
  }

  for (let i = 0; i < 5; i++) {
    c.set(i, i)
  }

  assert.snapshot(snap(), 'list after initial fill')
  integrity('after initial fill')
  exp.moveToTail(2)
  assert.snapshot(snap(), 'list after moveToTail 2')
  integrity('after moveToTail 2')
  exp.moveToTail(4)
  assert.snapshot(snap(), 'list after moveToTail 4')
  integrity('after moveToTail 4')
})
