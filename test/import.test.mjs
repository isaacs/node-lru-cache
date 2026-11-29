import { assert, test } from 'ubqtest'
test('import', async () => {
  const imp = await import('../dist/esm/node/index.js')
  assert.equal(Object.getPrototypeOf(imp), null, 'import returns null obj')
  assert.equal(
    typeof imp.LRUCache,
    'function',
    'LRUCache export is function',
  )
  assert.equal(
    imp.LRUCache.toString().split(/\r?\n/)[0].trim(),
    'class LRUCache {',
  )
})
