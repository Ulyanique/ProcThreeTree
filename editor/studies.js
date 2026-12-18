import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { studyMatch } from '../src/studies/matches.js'
import { createTree } from '../src/tree.js'
import { lights, frame } from './studio.js'
import { snapshot } from './compare.js'
import { svg } from './icons.js'
import { download } from './export.js'
import './studies.css'

const label = {
  taxon: 'Exact taxon',
  managed: 'Managed height',
  size: 'Size class',
  context: 'Context only',
  none: 'No match',
}
const number = new Intl.NumberFormat('en', { maximumSignificantDigits: 3 })
const length = (x) =>
  x == null
    ? '—'
    : x < 0.1
      ? number.format(x * 1000) + ' mm'
      : x < 1
        ? number.format(x * 100) + ' cm'
        : number.format(x) + ' m'
function interval([low, high]) {
  if (high == null) return '≥ ' + length(low)
  if (low === high) return length(low)
  const [factor, unit] = low < 0.1 ? [1000, ' mm'] : low < 1 ? [100, ' cm'] : [1, ' m']
  return number.format(low * factor) + '–' + number.format(high * factor) + unit
}
function add(parent, tag, text, cls) {
  const el = document.createElement(tag)
  el.textContent = text
  if (cls) el.className = cls
  parent.append(el)
  return el
}
export function studyButton(name, open) {
  const button = document.createElement('button')
  button.id = 'fieldReview'
  button.innerHTML = svg('TableProperties') + 'Field references'
  add(button, 'span', label[studyMatch(name)])
  button.onclick = open
  return button
}

function describe(root, report) {
  const { reference: r, current: before, baseline: after, metrics, edited: changed } = report
  const table = add(root, 'table', '')
  const head = table.createTHead().insertRow()
  for (const title of ['Mesh', 'Current', ...(changed ? ['Preset'] : []), 'Reference'])
    add(head, 'th', title)
  const body = table.createTBody()
  function row(name, a, b, ref = '—') {
    const line = body.insertRow()
    for (const value of [name, a, ...(changed ? [b] : []), ref]) line.insertCell().textContent = value
  }
  if (!metrics.some((m) => m.metric === 'height'))
    row('Height', length(before.height), length(after.height))
  row('Width', length(before.width), length(after.width))
  for (const m of metrics) {
    const format = m.metric === 'blade' ? (x) => number.format(x * 1000) + ' mm' : length
    row(m.label, format(m.current), m.preset == null ? '—' : format(m.preset), interval(m.range))
    if (m.reason) {
      const td = body.insertRow().insertCell()
      td.colSpan = head.cells.length
      td.textContent = m.reason
      td.className = 'studyMuted'
    }
  }
  row('Triangles', before.triangles.toLocaleString('en'), after.triangles.toLocaleString('en'))
  const p = (text) => add(root, 'p', text)
  if (r.match === 'none')
    p('No matching reference in this edition. Only model dimensions are available.')
  if (changed)
    p(
      'The preset uses the same seed and mesh detail without your edits. Both views share the same camera and scale.',
    )
  else p('Your model matches the preset. Edit the shape or material to compare them side by side.')
  if (r.tallo) {
    const stats = r.tallo
    add(root, 'h3', 'Tree measurements')
    p(
      'The middle 50% of field ratios are shown at the current mesh height. The diameter uses the stem at 1.3 m. Crown radius uses the two horizontal foliage spans.',
    )
    for (const [key, name] of [
      ['diameter', 'Trunk'],
      ['crown', 'Crown'],
    ]) {
      const sample = stats[key]
      if (sample)
        p(
          name +
            ' · ' +
            sample.n.toLocaleString('en') +
            ' records at ' +
            sample.sites +
            ' sites, trees ' +
            interval([stats.heightM * 0.75, stats.heightM * 1.25]) +
            ' tall.',
        )
    }
    if (!stats.diameter && !stats.crown)
      p(
        'No usable proportions in the height band. The middle half of ' +
          stats.height.n +
          ' sampled heights is ' +
          interval([stats.height.quartiles[0], stats.height.quartiles[2]]) +
          '.',
      )
  }
  if (r.aus) {
    const a = r.aus
    add(root, 'h3', 'Adult plant traits')
    if (a.maxM)
      p(
        'Median of reported vegetative maxima · ' +
          length(a.maxM.value) +
          ' across ' +
          a.maxM.refs.length +
          ' dataset(s).',
      )
    if (a.lengthMM)
      p(
        'Leaf length · ' +
          a.lengthMM.range.join('–') +
          ' mm' +
          (a.widthMM ? '  /  width ' + a.widthMM.range.join('–') + ' mm' : ''),
      )
    for (const [k, name] of [
      ['phyllotaxis', 'Arrangement'],
      ['margin', 'Margin'],
      ['shape', 'Shape'],
      ['compoundness', 'Leaf type'],
    ]) {
      if (a[k]) p(name + ' · ' + a[k].values.map((v) => v.replaceAll('_', ' ')).join(' / '))
    }
    if (metrics.some((m) => m.metric === 'blade'))
      p(
        'The sampled chord runs straight from card base to tip. Curvature, petioles and transparent margins can affect the comparison.',
      )
  }
  if (r.wood) {
    const w = r.wood
    add(root, 'h3', 'Wood density')
    p(
      'Species ' +
        w.mean +
        ' · trunk ' +
        w.trunk +
        ' · branches ' +
        w.branch +
        ' g/cm³. Model estimates from ' +
        w.n +
        ' records in ' +
        w.sources +
        ' source(s).',
    )
    p('Oven-dry mass per fresh volume. Bark appearance, stiffness and wind response stay independent.')
  }
  if (r.habitat) {
    add(root, 'h3', 'European habitat indicators')
    const scales = {
      light: '1–9',
      temperature: '1–12',
      moisture: '1–12',
      reaction: '1–9',
      nutrients: '1–9',
      salinity: '0–9',
    }
    p(
      Object.entries(r.habitat)
        .map(([k, v]) => k[0].toUpperCase() + k.slice(1) + ' ' + v + ' (' + scales[k] + ')')
        .join(' · '),
    )
    p(
      'Higher values indicate brighter, warmer, wetter, more alkaline, nutrient-rich or saline sites respectively. The ranks summarise European habitats. They do not set growth sliders.',
    )
  }
  if (r.field)
    p(
      r.field.label +
        ' · mean maximum height in the FAO field scenario. Cultivar and management can change this value.',
    )
  if (r.garden) p('Garden height is a horticultural range. A patch can contain several individuals.')
  if (r.grassMeanM)
    p(
      'Species mean from the grass trait table. Flowering stems and transparent card margins can extend above the leaves.',
    )
  if (r.stone)
    p(
      'Approximate size from the middle bounding-box dimension, ' +
        length(before.midAxis) +
        '. Wentworth pebbles span 4–64 mm, cobbles 64–256 mm and boulders start at 256 mm.',
    )
  if (r.note) p(r.note)
  if (Object.keys(r.sources).length) add(root, 'h3', 'Sources')
  for (const [key, [title, url]] of Object.entries(r.sources)) {
    const a = add(root, 'a', title + ' ↗')
    a.href = url
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    if (['tallo', 'aus', 'wood', 'habitat'].includes(key))
      add(root, 'small', 'CC BY 4.0 · Selected and summarised')
  }
}

function view(host, tree, report) {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(Math.min(2, devicePixelRatio))
  host.append(renderer.domElement)
  const camera = new T.PerspectiveCamera(29, 1, 0.001, 1000)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enablePan = false
  const models = [],
    scenes = []
  function put(model) {
    const scene = new T.Scene()
    lights(scene)
    scene.add(model)
    scenes.push(scene)
    models.push(model)
  }
  let fitView
  const resize = new ResizeObserver(() => fitView?.())
  function dispose() {
    resize.disconnect()
    controls.dispose()
    models.forEach((m) => m.dispose())
    renderer.dispose()
    renderer.forceContextLoss()
  }
  try {
    // Keep the editor's model intact. The pristine preset may have different maps.
    put(snapshot(tree))
    if (report.edited) put(createTree(report.preset))
    const all = { bounds: new T.Box3(), children: [], recipe: tree.recipe }
    for (const model of models) {
      all.bounds.union(model.bounds)
      all.children.push(...model.children)
    }
    function draw() {
      const width = host.clientWidth / models.length,
        height = host.clientHeight
      if (!height || !width) return
      renderer.setScissorTest(true)
      for (const [i, scene] of scenes.entries()) {
        renderer.setViewport(width * i, 0, width, height)
        renderer.setScissor(width * i, 0, width, height)
        renderer.render(scene, camera)
      }
    }
    function reset() {
      const w = host.clientWidth,
        h = host.clientHeight
      if (!w || !h) return
      renderer.setSize(w, h, false)
      controls.target.copy(frame(all, camera, w / models.length / h))
      const d = camera.position.distanceTo(controls.target)
      controls.minDistance = d * 0.03
      controls.maxDistance = d * 4
      controls.update()
      draw()
    }
    fitView = reset
    controls.addEventListener('change', draw)
    resize.observe(host)
    reset()
    return { dispose, reset }
  } catch (e) {
    dispose()
    throw e
  }
}

export function reviewStudy(tree, notify) {
  const dialog = document.createElement('dialog')
  dialog.id = 'studyReview'
  dialog.setAttribute('aria-labelledby', 'studyTitle')
  dialog.innerHTML = `<div class="studyHeader"><div><small>Field references</small><h2 id="studyTitle"></h2></div>
 <button aria-label="Close field references">${svg('X')}</button></div>
 <div class="studyBody"><div class="studyViewport"><div class="studyHost"></div>
 <span>Current</span><span hidden>Preset</span><button title="Reset camera" aria-label="Reset study camera">${svg('Maximize')}</button></div>
 <div class="studyFacts"></div></div>
 <div class="studyFoot"><button class="studySave">${svg('Download')} JSON</button>
 <span></span><button class="studyCancel primary">Close</button></div>`
  const get = (s) => dialog.querySelector(s)
  const close = () => dialog.close()
  get('.studySave').disabled = true
  get('#studyTitle').textContent = tree.name
  get('.studyHeader button').onclick = get('.studyCancel').onclick = close
  get('.studyFoot span').textContent = 'Measuring…'
  let viewer
  document.body.append(dialog)
  dialog.onclose = () => {
    viewer?.dispose()
    dialog.remove()
  }
  dialog.showModal()
  const initial = JSON.stringify(tree.recipe)
  requestAnimationFrame(() =>
    requestAnimationFrame(async () => {
      if (!dialog.open) return
      try {
        if (initial !== JSON.stringify(tree.recipe))
          throw Error('Model changed. Reopen field references.')
        const { compareStudy } = await import('../src/studies/index.js')
        if (!dialog.open) return
        const r = compareStudy(tree.recipe)
        const changed = r.edited
        get('.studyViewport').classList.toggle('paired', changed)
        get('.studyViewport span:nth-of-type(2)').hidden = !changed
        const facts = get('.studyFacts')
        add(facts, 'strong', r.reference.botanicalName)
        add(
          facts,
          'small',
          label[r.reference.match] + ' · Seed ' + r.recipe.seed + ' · ' + r.recipe.detail,
        )
        describe(facts, r)
        viewer = view(get('.studyHost'), tree, r)
        get('.studyViewport button').onclick = viewer.reset
        get('.studyFoot span').textContent = changed ? 'Same seed, light and scale' : 'Preset dimensions'
        get('.studySave').disabled = false
        get('.studySave').onclick = () =>
          download(JSON.stringify(r, null, 2), 'study-' + tree.name.replaceAll(' ', '-') + '.json')
      } catch (e) {
        close()
        notify('Could not compare. ' + e.message)
      }
    }),
  )
}
