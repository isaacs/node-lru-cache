import { assert, mockImport, stub, test } from 'ubqtest'

test('perf is performance by default', async () => {
  const { defaultPerf } = await mockImport(
    () => import('../src/perf.js'),
    [],
  )
  assert.equal(defaultPerf, performance)
})

test('perf is Date if no performance global', async () => {
  stub(globalThis, 'performance', undefined)
  // the empty mock of the module gives a new instance of it
  const { defaultPerf } = await mockImport(
    () => import('../src/perf.js'),
    [[() => import('../src/perf.js'), {}]],
  )
  assert.equal(defaultPerf, Date)
})
