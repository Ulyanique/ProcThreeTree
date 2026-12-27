import test from 'node:test'
import assert from 'node:assert/strict'
import { createLazyPath } from '../editor/lazy-path.js'

function deferred() {
  let resolve, reject
  const promise = new Promise((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

test('lazy path stays inert until requested and shares one initialization', async () => {
  const gate = deferred()
  let imports = 0,
    constructions = 0
  const preview = () => {}
  const engine = {
    active: true,
    custom: true,
    running: false,
    settings: { samples: 4 },
    prepare(...args) {
      return [this.active, ...args]
    },
  }
  const lazy = createLazyPath({
    defaults: { samples: 128 },
    loadPreview() {
      imports++
      return gate.promise
    },
    createPreview(loaded) {
      constructions++
      assert.equal(loaded, preview)
      return engine
    },
  })

  assert.equal(imports, 0)
  assert.equal(lazy.path.active, false)
  assert.equal(lazy.path.prepare(), undefined)
  assert.equal(lazy.path.settings.samples, 128)

  lazy.path.settings.samples = 32
  const first = lazy.load()
  const second = lazy.load()
  assert.strictEqual(first, second)
  assert.equal(imports, 1)
  gate.resolve(preview)
  assert.strictEqual(await first, engine)
  assert.equal(constructions, 1)
  assert.equal(lazy.path.active, true)
  assert.equal(lazy.path.custom, true)
  assert.equal(lazy.path.running, false)
  assert.equal(lazy.path.prepare('tree')[0], true)
  assert.equal(lazy.path.settings, engine.settings)
  assert.equal(engine.settings.samples, 32)
})

test('a rejected lazy import can be retried', async () => {
  let attempts = 0
  const engine = { settings: {}, active: false }
  const lazy = createLazyPath({
    defaults: {},
    loadPreview() {
      attempts++
      return attempts === 1 ? Promise.reject(Error('offline')) : Promise.resolve(() => {})
    },
    createPreview: () => engine,
  })

  await assert.rejects(lazy.load(), /offline/)
  assert.strictEqual(await lazy.load(), engine)
  assert.equal(attempts, 2)
})
