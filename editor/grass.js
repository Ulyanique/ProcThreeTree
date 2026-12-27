import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { strToU8, zipSync } from 'fflate'
import { groundSettings, groundRanges, grassPresets, soils, generateGroundMaps } from '../src/ground.js'
import { grassReferences, sources } from '../src/studies/sources.js'
import { createGrassTile } from '../src/grass.js'
import { slider, choice, section } from './controls.js'
import { canvasFrom, download, png } from './export.js'
import { lights } from './studio.js'
import { createFrameLoop } from './frame-loop.js'
import { svg } from './icons.js'
import './grass.css'

const mapNames = { albedo: 'Colour', normal: 'Normal', orm: 'ORM', height: 'Height', mask: 'Cover' }
const asCanvas = (maps, key) => canvasFrom(maps[key === 'height' ? 'orm' : key].image, true, key)
async function tileGLB(tile, maps) {
  const group = new T.Group()
  group.name = tile.name
  group.userData = tile.userData
  for (const mesh of tile.children) {
    const copy = new T.Mesh(mesh.geometry, mesh.material.clone())
    copy.name = mesh.name
    if (copy.material.map) {
      for (const [key, slot] of [
        ['albedo', 'map'],
        ['normal', 'normalMap'],
        ['orm', 'roughnessMap'],
      ]) {
        const texture = new T.CanvasTexture(asCanvas(maps, key))
        texture.colorSpace = maps[key].colorSpace
        texture.wrapS = texture.wrapT = T.RepeatWrapping
        copy.material[slot] = texture
      }
      copy.material.aoMap = copy.material.roughnessMap
      copy.material.metalnessMap = copy.material.roughnessMap
    }
    group.add(copy)
  }
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js')
  return new Uint8Array(await new GLTFExporter().parseAsync(group, { binary: true }))
}
async function saveTile(p, tile, n, pack) {
  const maps = n === 256 ? tile.maps : generateGroundMaps(p, n)
  const name = 'treegen-' + p.preset + '-' + p.seed
  try {
    const model = await tileGLB(tile, maps)
    if (!pack) return download(model, name + '.glb')
    const files = {
      'tile.glb': model,
      'ground.json': strToU8(JSON.stringify(p, null, 2)),
      'README.txt':
        strToU8(`TreeGen Studio | ${p.size} m square. Repeat at ${p.size} m intervals on X and Z.
The ground is seamless. Neighbouring tufts can lean over the boundary.
Colour is sRGB. Use linear sampling for normal (+Y), height, ORM and mask.
ORM is occlusion, roughness and metallic. Mask is cover, dryness and vigour.
Blades use vertex colours. UV.y is root-to-tip weight and UV.x is tuft phase.
The GLB is static. Reload ground.json in Grass tiles to edit or preview wind.`),
    }
    for (const key of Object.keys(mapNames))
      files[key + '.png'] = new Uint8Array(await (await png(asCanvas(maps, key))).arrayBuffer())
    download(zipSync(files, { level: 1 }), name + '.zip')
  } finally {
    if (maps !== tile.maps) for (const t of Object.values(maps)) t.dispose()
  }
}
export function grassDesigner() {
  const popup = document.createElement('dialog')
  popup.id = 'grassStudio'
  popup.setAttribute('aria-labelledby', 'grassTitle')
  popup.innerHTML = `<div class="grassHead"><strong id="grassTitle">${svg('Leaf')} Grass tiles</strong>
    <button class="grassLoad">Load JSON</button><input hidden type="file" accept=".json,application/json">
    <button class="grassClose" aria-label="Close grass tiles">${svg('X')}</button></div>
    <div class="grassViewer">
      <div class="grassCanvas"></div>
      <div class="grassActions"><button data-map="mesh">3D</button>${Object.entries(mapNames)
        .map(([key, label]) => '<button data-map="' + key + '">' + label + '</button>')
        .join('')}</div>
      <div class="grassInfo"><span role="status"></span><button class="grassRepeat" aria-pressed="false">3 × 3</button><button class="grassFrame" title="Frame tile" aria-label="Frame tile">${svg('Maximize')}</button></div>
    </div>
    <div class="grassFields"></div>
    <div class="grassFoot"><button class="grassApply">Use in forest</button><span></span><button class="grassModel">GLB</button><button class="primary grassPack">${svg('Download')} Tile + maps</button></div>`
  document.body.append(popup)
  const get = (s) => popup.querySelector(s)
  const host = get('.grassCanvas'),
    info = get('[role=status]'),
    panel = get('.grassFields')
  const file = get('input[type=file]')
  const camera = new T.PerspectiveCamera(33, 1, 0.005, 150)
  const scene = new T.Scene()
  lights(scene)
  scene.background = new T.Color(0x222d30)
  let p = groundSettings({ quality: matchMedia('(pointer:coarse)').matches ? 'mobile' : 'balanced' })
  let renderer,
    controls,
    tile,
    timer,
    apply,
    output = 512,
    view = 'mesh',
    repeat = false,
    saving = false,
    needsPaint = false
  const copies = []
  let started
  const frameLoop = createFrameLoop(loop)
  function invalidate() {
    needsPaint = true
    frameLoop.invalidate()
  }
  function frameTile() {
    const r = p.size * (repeat ? 2.75 : 1) * Math.max(1, 1.35 / camera.aspect)
    controls.target.set(0, p.height * 0.33, 0)
    camera.position.set(r * 0.93, r * 1.05 + p.height * 0.64, r * 1.48)
    controls.minDistance = p.size * 0.08
    controls.maxDistance = 18 * p.size
    controls.update()
    invalidate()
  }
  const resize = new ResizeObserver(() => {
    if (!popup.open || !renderer || !host.clientHeight) return
    camera.aspect = host.clientWidth / host.clientHeight
    camera.updateProjectionMatrix()
    renderer.setSize(host.clientWidth, host.clientHeight, false)
    invalidate()
  })
  function clearCopies() {
    for (const mesh of copies) {
      scene.remove(mesh)
      mesh.dispose()
    }
    copies.length = 0
  }
  function layout() {
    clearCopies()
    tile.visible = !repeat
    if (repeat)
      for (const child of tile.children) {
        const batch = new T.InstancedMesh(child.geometry, child.material, 9)
        let i = 0
        for (let z = -1; z <= 1; z++)
          for (let x = -1; x <= 1; x++)
            batch.setMatrixAt(i++, new T.Matrix4().makeTranslation(x * p.size, 0, z * p.size))
        scene.add(batch)
        copies.push(batch)
      }
    invalidate()
  }
  function display() {
    for (const btn of popup.querySelectorAll('[data-map]'))
      btn.setAttribute('aria-pressed', String(btn.dataset.map === view))
    host.querySelector('.grassImage')?.remove()
    const flat = view !== 'mesh'
    renderer.domElement.hidden = flat
    get('.grassRepeat').hidden = get('.grassFrame').hidden = flat
    if (flat) {
      const canvas = asCanvas(tile.maps, view)
      canvas.className = 'grassImage'
      host.append(canvas)
      info.textContent = {
        orm: 'R · Occlusion   G · Roughness   B · Metalness',
        mask: 'R · Cover   G · Dryness   B · Vigour',
        height: 'Surface height',
        normal: 'Tangent space · +Y',
        albedo: 'Base colour · sRGB',
      }[view]
    } else {
      const { blades, triangles } = tile.stats
      info.textContent =
        p.size + ' m · ' + blades.toLocaleString() + ' blades · ' + triangles.toLocaleString() + ' tris'
    }
    invalidate()
  }
  function build() {
    clearTimeout(timer)
    timer = null
    const fit = !tile || tile.userData.treegenGround.size !== p.size
    const next = createGrassTile(p)
    if (tile) {
      scene.remove(tile)
      clearCopies()
      tile.dispose()
    }
    tile = next
    const benchmark = get('.grassStudy')
    if (benchmark) {
      const range = grassReferences[p.preset]
      benchmark.hidden = !range || !p.density
      if (!benchmark.hidden) {
        const [low, high, title] = range
        const link = document.createElement('a')
        link.href = sources.fao[1]
        link.target = '_blank'
        link.rel = 'noopener noreferrer'
        link.textContent =
          'FAO · ' + title + ' ' + (low === high ? 100 * low : [100 * low, 100 * high].join('–')) + ' cm'
        benchmark.replaceChildren(
          link,
          document.createTextNode(
            ' · Nominal height ' + Number((p.height * 100).toFixed(1)) + ' cm. Individual blades vary.',
          ),
        )
      }
    }
    scene.add(tile)
    layout()
    if (fit) frameTile()
    display()
  }
  function loop() {
    if (!popup.open || view !== 'mesh' || (!p.wind && !needsPaint)) return false
    tile.updateWind((performance.now() - started) / 1000, p.wind)
    renderer.render(scene, camera)
    needsPaint = false
    return p.wind !== 0 && tile.stats.blades > 0
  }
  function change(key, value, done = true) {
    if (key === 'preset') {
      p = groundSettings({ preset: value, size: p.size, seed: p.seed, quality: p.quality })
      fields()
    } else p[key] = value
    if (key === 'wind') {
      tile.userData.treegenGround.wind = value
      invalidate()
      return
    }
    clearTimeout(timer)
    if (done) build()
    else timer = setTimeout(build, 95)
  }
  function fields() {
    panel.replaceChildren()
    const layout = section(panel, 'Tile', 'Layers2')
    choice(
      layout,
      'Grass preset',
      p.preset,
      Object.entries(grassPresets).map(([v, a]) => [v, a.name]),
      (v) => change('preset', v),
    )
    choice(
      layout,
      'Ground',
      p.soil,
      Object.entries(soils).map(([v, a]) => [v, a[0]]),
      (v) => change('soil', v),
    )
    choice(
      layout,
      'Detail',
      p.quality,
      [
        ['mobile', 'Mobile'],
        ['balanced', 'Balanced'],
        ['high', 'High'],
      ],
      (v) => change('quality', v),
    )
    const seed = document.createElement('div')
    seed.className = 'row field grassSeed'
    seed.innerHTML =
      '<label for="tileSeed">Seed</label><input id="tileSeed" aria-label="Tile seed" type="number" min="0" max="999999" step="1"><button aria-label="Next tile seed">' +
      svg('Shuffle') +
      '</button>'
    const num = seed.querySelector('input')
    num.value = p.seed
    num.onchange = () => {
      if (num.checkValidity() && num.value !== '') change('seed', +num.value)
      num.value = p.seed
    }
    seed.querySelector('button').onclick = () => {
      num.value = (p.seed + 1) % 1000000
      num.onchange()
    }
    layout.append(seed)
    const benchmark = document.createElement('div')
    benchmark.className = 'grassStudy'
    layout.append(benchmark)
    const blades = section(panel, 'Blades and patches', 'Leaf')
    for (const [key, label, unit] of [
      ['size', 'Tile size', 'm'],
      ['density', 'Tufts / m²', ''],
      ['height', 'Height', 'm'],
      ['width', 'Width', 'm'],
      ['bend', 'Bend', ''],
      ['patchiness', 'Bare patches', ''],
      ['dryness', 'Dryness', ''],
      ['variation', 'Variation', ''],
      ['wind', 'Breeze', ''],
    ]) {
      const [min, max, step] = groundRanges[key]
      slider(
        key === 'size' ? layout : blades,
        label,
        key,
        step,
        unit,
        p,
        [min, max],
        (v, done) => change(key, Number(v.toFixed(3)), done),
        null,
        () => {
          if (timer) build()
        },
      )
    }
    const colors = section(panel, 'Material', 'Palette')
    for (const [key, label] of [
      ['green', 'Base colour'],
      ['tips', 'Tip colour'],
    ]) {
      const row = document.createElement('label')
      row.className = 'row field'
      row.textContent = label
      const input = document.createElement('input')
      input.type = 'color'
      input.value = p[key]
      input.oninput = () => change(key, input.value, false)
      input.onchange = () => change(key, input.value)
      row.append(input)
      colors.append(row)
    }
    choice(
      colors,
      'Export maps',
      output,
      [256, 512, 1024].map((n) => [n, n + ' × ' + n]),
      (v) => (output = v),
    )
  }
  for (const btn of popup.querySelectorAll('[data-map]'))
    btn.onclick = () => {
      view = btn.dataset.map
      display()
    }
  get('.grassRepeat').onclick = () => {
    repeat = !repeat
    get('.grassRepeat').setAttribute('aria-pressed', String(repeat))
    layout()
    frameTile()
  }
  get('.grassFrame').onclick = frameTile
  get('.grassClose').onclick = () => popup.close()
  get('.grassApply').onclick = () => {
    apply?.({ ...p })
    popup.close()
  }
  get('.grassLoad').onclick = () => file.click()
  file.onchange = async () => {
    try {
      const f = file.files[0]
      if (!f) return
      if (f.size > 16384) throw Error()
      p = groundSettings(JSON.parse(await f.text()))
      if (popup.open) {
        fields()
        build()
      }
    } catch {
      info.textContent = 'Choose a TreeGen ground.json file.'
    } finally {
      file.value = ''
    }
  }
  for (const pack of [true, false])
    get(pack ? '.grassPack' : '.grassModel').onclick = async () => {
      if (saving) return
      if (timer) build()
      saving = popup.inert = true
      info.textContent = 'Preparing download…'
      try {
        await saveTile(p, tile, output, pack)
        display()
      } catch (e) {
        info.textContent = 'Export failed. ' + e.message
      } finally {
        saving = popup.inert = false
      }
    }
  popup.onkeydown = (e) => e.stopPropagation()
  popup.oncancel = (e) => {
    if (saving) e.preventDefault()
  }
  function releasePreview() {
    if (!renderer) return
    clearTimeout(timer)
    frameLoop.pause()
    resize.disconnect()
    clearCopies()
    scene.remove(tile)
    tile.dispose()
    tile = null
    controls.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
    host.replaceChildren()
    controls = renderer = undefined
  }
  popup.onclose = () => {
    if (!popup.open) releasePreview()
  }
  return {
    state: () => (popup.open ? { settings: { ...p }, ...tile.stats } : null),
    open(input = {}, use) {
      if (saving) throw Error('Wait for export to finish')
      if (document.querySelector('dialog[open]:not(#grassStudio)'))
        throw Error('Close the other dialog first')
      p = groundSettings({ ...(!input.preset ? p : { quality: p.quality }), ...input })
      apply = use
      get('.grassApply').hidden = !use
      if (!popup.open) {
        releasePreview()
        view = 'mesh'
        repeat = false
        get('.grassRepeat').setAttribute('aria-pressed', 'false')
        popup.showModal()
        renderer = new T.WebGLRenderer({ antialias: true })
        renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6))
        host.append(renderer.domElement)
        controls = new OrbitControls(camera, renderer.domElement)
        controls.maxPolarAngle = Math.PI * 0.492
        controls.addEventListener('change', invalidate)
        camera.aspect = host.clientWidth / host.clientHeight
        camera.updateProjectionMatrix()
        renderer.setSize(host.clientWidth, host.clientHeight, false)
        resize.observe(host)
        started = performance.now()
        frameLoop.resume()
        panel.scrollTop = 0
        fields()
        build()
      } else {
        fields()
        build()
      }
      return { settings: { ...p }, ...tile.stats }
    },
  }
}
