// even if you ship as ESM, node programs will try to require() it,
// which breaks when TLA is in use.
import { createRequire } from 'node:module'
import { assert, test } from 'ubqtest'
const require = createRequire(import.meta.url)

test('require() of the ESM build works', () => {
  const { LRUCache } = require('../dist/esm/node/index.js')
  assert.equal(typeof LRUCache, 'function')
})
