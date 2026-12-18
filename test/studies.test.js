import test from 'node:test'
import assert from 'node:assert/strict'
import { BufferGeometry, Float32BufferAttribute } from 'three'
import { assetCatalog, compareStudy, createTree, rules, studyReference } from '../src/index.js'
import { collections } from '../editor/catalog.js'
import { studyMatch } from '../src/studies/matches.js'
import { surfaceBounds, stemDiameter } from '../src/studies/measure.js'
import { fieldHeights, context } from '../src/studies/sources.js'
import { observations } from '../src/studies/observations.js'
import { windUniforms } from '../src/wind.js'
import { eucalypts } from '../src/plants/australian-trees.js'

test('each asset belongs to one evidence collection, with no orphan or fabricated references', () => {
  const names = new Set(assetCatalog.map((a) => a.name))
  for (const key of [...Object.keys(fieldHeights), ...Object.keys(context)])
    assert.ok(names.has(key), key)
  const taxa = new Set(assetCatalog.map((a) => a.botanicalName))
  for (const name in observations) assert.ok(taxa.has(name), name)
  const groups = [collections.studyTaxa, collections.studyContext, collections.studyGaps]
  for (const a of assetCatalog) {
    const r = studyReference(a.name)
    assert.equal(studyMatch(a.name), r.match)
    const group = r.match === 'none' ? 2 : r.match === 'taxon' ? 0 : 1
    assert.equal(groups.filter((g) => Object.hasOwn(g, a.name)).length, 1)
    assert.ok(Object.hasOwn(groups[group], a.name))
    assert.equal(!!Object.keys(r.sources).length, r.match !== 'none')
    for (const [, url] of Object.values(r.sources)) assert.equal(new URL(url).protocol, 'https:')
    if (r.tallo) {
      if (eucalypts[a.name]) assert.ok(Number.isFinite(r.tallo.heightM) && r.tallo.heightM > 0)
      else assert.equal(r.tallo.heightM, a.height)
      for (const s of [r.tallo.height, r.tallo.diameter, r.tallo.crown].filter(Boolean)) {
        const [q1, m, q3] = s.quartiles
        assert.ok(q1 > 0 && q1 <= m && m <= q3 && s.n >= s.sites && s.sites >= 1)
      }
    }
  }
  assert.throws(() => studyReference('missing'), RangeError)
  assert.throws(() => compareStudy({ species: 'missing' }), RangeError)
})
test('independent units, duplicate sources and unsupported habitat dimensions stay distinct', () => {
  assert.equal(studyReference('Mountain Ash Eucalypt').tallo.heightM, 30)
  assert.ok(rules({ species: 'Mountain Ash Eucalypt' }).height >= 60)
  const r = studyReference('English Oak')
  assert.equal(r.wood.trunk, 0.57)
  assert.equal(r.habitat.salinity, 0)
  assert.equal(r.habitat.temperature, undefined)
  assert.deepEqual(r.aus.lengthMM.range, [50, 120])
  r.aus.lengthMM.range[0] = 0
  r.sources.tallo[1] = ''
  assert.equal(studyReference('English Oak').aus.lengthMM.range[0], 50)
  assert.ok(studyReference('English Oak').sources.tallo[1])
  assert.deepEqual(studyReference('Maize').field.range, [2, 2])
  assert.equal(studyReference('Chickpea').field, undefined)
  assert.equal(studyReference('Blue Mussel Bed').match, 'context')
  assert.equal(studyReference('Sandstone Cliff Face').match, 'none')
})
test('trunk cross sections ignore centre translation and duplicate seams, then interpolate at 1.3 m', () => {
  const g = new BufferGeometry(),
    points = []
  for (const [h, r] of [
    [0, 0.5],
    [2, 0.25],
  ])
    for (let j = 0; j <= 4; j++) {
      const a = (j * Math.PI) / 2
      points.push(3 * h + r * Math.cos(a), h, r * Math.sin(a))
    }
  g.setAttribute('position', new Float32BufferAttribute(points, 3))
  g.lodGrids = [1, 4, 0]
  assert.ok(Math.abs(stemDiameter(g) - 0.675) < 1e-6)
  assert.equal(stemDiameter(g, 2.01), null)
  assert.equal(stemDiameter(new BufferGeometry()), null)
})
test('comparison measures the current mesh against its same-seed preset without proposing edits', () => {
  const input = Object.freeze({ species: 'English Oak', resolution: 128, seed: 0, radius: 0.19 })
  const r = compareStudy(input)
  assert.equal(r.edited, true)
  assert.deepEqual(r.recipe, rules(input))
  assert.equal(r.preset.seed, 0)
  assert.equal(r.preset.resolution, 128)
  assert.deepEqual(r.preset, rules({ species: input.species, seed: 0, resolution: 128 }))
  assert.ok(r.current.diameter < r.baseline.diameter)
  const tree = createTree(input)
  assert.equal(tree.stats.triangles, r.current.triangles)
  assert.equal(tree.bounds.max.y, r.current.height)
  tree.dispose()
  const original = compareStudy(r.preset)
  assert.equal(original.edited, false)
  assert.deepEqual(original.current, original.baseline)
  assert.equal(original.current.diameter, r.baseline.diameter)
  assert.ok(!('changes' in r))
})
test('field references preserve custom growth, native foliage, and card layouts', () => {
  const g = compareStudy({ species: 'English Oak', growth: { age: 8 } })
  assert.equal(g.recipe.growth.age, 8)
  assert.equal(g.preset.growth, undefined)
  assert.ok(g.metrics.every((m) => m.reason))
  for (const species of ['Maize', 'Western Sword Fern']) {
    assert.ok(compareStudy({ species }).metrics[0].reason.includes('card'))
    const r = compareStudy({ species, detail: 'closeup' })
    assert.equal(r.metrics[0].reason, '')
    assert.equal(r.edited, false)
  }
  assert.equal(compareStudy({ species: 'Sydney Red Gum' }).recipe.arrangement, 'native')
  assert.equal(compareStudy({ species: 'Sandstone Cliff Face' }).metrics.length, 0)
})
test('flutter frequency is optional, bounded, and independent of the time scale', () => {
  const w = windUniforms()
  w.update(5, 1, { flutterHz: 6, speed: 2 })
  assert.equal(w.clock.value, 10)
  assert.equal(w.flutterHz.value, 6)
  for (const flutterHz of [-0.01, 12.1, Infinity, NaN])
    assert.throws(() => w.update(1, 1, { flutterHz }))
  assert.equal(w.flutterHz.value, 6)
  w.update(3)
  assert.equal(w.flutterHz.value, 0)
})

test('refined foliage bounds exclude hidden LOD anchors, as the GLB exporter does', () => {
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 2, 0, 1, 0, 1, 12, 9, 14], 3))
  g.setIndex([0, 1, 2])
  g.userData.refinedCards = 1
  assert.deepEqual(surfaceBounds(g).max.toArray(), [1, 2, 1])
  assert.equal(g.attributes.position.count, 4)
})
