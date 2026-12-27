import test from 'node:test'
import assert from 'node:assert/strict'
import { parseLaunchOptions } from '../editor/launch-options.js'

const dependencies = {
  details: ['full', 'closeup'],
  planeLayouts: { grid: {}, card: {} },
  shaderPresets: { bark: {}, canopy: {} },
}
const parse = (query) => parseLaunchOptions(new URLSearchParams(query), dependencies)

test('shared launch links retain supported recipe and workspace parameters', () => {
  assert.deepEqual(
    parse(
      'view=mesh&species=Oak&collection=global&profile=game&planes=grid&seed=42&shader=bark&detail=closeup',
    ),
    {
      view: 'mesh',
      focus: null,
      species: 'Oak',
      collection: 'global',
      profile: 'game',
      planes: 'grid',
      seed: 42,
      shader: 'bark',
      detail: 'closeup',
    },
  )
})

test('unsupported query values are ignored instead of becoming recipe state', () => {
  const result = parse('profile=ultra&planes=unknown&seed=12x&shader=missing&detail=unknown')
  assert.equal(result.profile, undefined)
  assert.equal(result.planes, undefined)
  assert.equal(result.seed, undefined)
  assert.equal(result.shader, undefined)
  assert.equal(result.detail, undefined)
})

test('seeds preserve existing bounds and forest links leave the tree seed unchanged', () => {
  assert.equal(parse('seed=000007').seed, 7)
  assert.equal(parse('seed=1234567').seed, undefined)
  assert.equal(parse('view=forest&seed=314').seed, undefined)
})
