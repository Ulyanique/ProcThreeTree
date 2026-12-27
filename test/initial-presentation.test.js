import test from 'node:test'
import assert from 'node:assert/strict'
import { initialPresentation } from '../editor/initial-presentation.js'

const kinds = { oak: 'tree', poppy: 'flower', fern: 'fern', stone: 'rock' }
const dependencies = {
  assetKind: kinds,
  rules: (recipe) => ({ ...recipe }),
  organShape: (recipe) => recipe.shape,
  floweringShape: (shape) => shape === 'blossoms',
  fruitShape: (shape) => shape === 'fruit',
  supportsSurfaceRoots: (species) => species === 'oak',
}
const resolve = (overrides = {}) =>
  initialPresentation({
    launch: { view: 'mesh', focus: null, ...overrides.launch },
    recipe: { species: 'oak', habit: 'tree', shape: 'plain', detail: 'standard', ...overrides.recipe },
    profile: overrides.profile ?? 'full',
    surfaceRoots: overrides.surfaceRoots,
    ...dependencies,
  })

test('path, LOD and focus deep links select a compatible editor panel', () => {
  const path = resolve({ launch: { view: 'path' } })
  assert.equal(path.tab, 'scene')

  const lod = resolve({ launch: { view: 'lod' } })
  assert.equal(lod.tab, 'imp')

  const bloom = resolve({ launch: { focus: 'flower' }, recipe: { species: 'poppy' } })
  assert.equal(bloom.plantFocus, 'bloom')
  assert.equal(bloom.recipe.detail, 'closeup')
})

test('full-detail plant focus requires the matching kind and profile', () => {
  const leaf = resolve({ launch: { focus: 'foliage' } })
  assert.equal(leaf.plantFocus, 'leaf')
  assert.equal(leaf.recipe.detail, 'closeup')

  const fruit = resolve({ launch: { focus: 'fruit' }, recipe: { shape: 'fruit' } })
  assert.equal(fruit.plantFocus, 'organ')

  const game = resolve({ launch: { focus: 'foliage' }, profile: 'game' })
  assert.equal(game.plantFocus, false)
  assert.equal(game.recipe.detail, 'standard')

  const rock = resolve({ launch: { focus: 'foliage' }, recipe: { species: 'stone' } })
  assert.equal(rock.plantFocus, false)
})

test('bark links use material inspection unless the recipe is a card or asset', () => {
  const bark = resolve({ launch: { view: 'join' } })
  assert.equal(bark.tab, 'mat')
  assert.equal(bark.barkView, 'join')
  assert.equal(bark.recipe.detail, 'closeup')
  assert.equal(bark.recipe.barkResolution, 1024)

  const card = resolve({ launch: { view: 'bark' }, recipe: { planes: 'grid' } })
  assert.equal(card.tab, 'shape')
  assert.equal(card.barkView, false)
})

test('root links validate support and keep the existing fallback value', () => {
  const root = resolve({ launch: { view: 'roots' }, surfaceRoots: '0.4' })
  assert.equal(root.barkView, 'roots')
  assert.equal(root.recipe.surfaceRoots, 0.4)

  const fallback = resolve({ launch: { view: 'roots' }, surfaceRoots: 'invalid' })
  assert.equal(fallback.recipe.surfaceRoots, 0.8)

  const unsupported = resolve({ launch: { view: 'roots' }, recipe: { species: 'stone' } })
  assert.equal(unsupported.barkView, false)
  assert.equal(unsupported.recipe.surfaceRoots, undefined)
})

test('initial presentation does not mutate the base recipe', () => {
  const recipe = { species: 'oak', detail: 'normal', habit: 'tree' }
  const result = resolve({ launch: { focus: 'foliage' }, recipe })
  assert.equal(recipe.detail, 'normal')
  assert.equal(result.recipe.detail, 'closeup')
})
