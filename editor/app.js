import { shaderEditor } from './shader/editor.js'
import { shaderPresets } from '../src/shader/presets.js'
import { graphArchive } from './shader/files.js'
import { sources } from '../src/studies/sources.js'
import { studyButton, reviewStudy } from './studies.js'
import { leafDocument } from './leaf-files.js'
import { customLeaves } from './custom-leaves.js'
import { grassDesigner } from './grass.js'
import { groundControls, groundSettings } from '../src/ground.js'
import { shaderBundle } from './shader-export.js'
import { connectStudio } from './tools.js'
import { setupPickers } from './picker.js'
import { materialDesigner } from './designer.js'
import { organShape } from '../src/designer.js'
import { supportsSurfaceRoots } from '../src/surface-roots.js'
import { rootEditor, canPlant } from './root-editor.js'
import { heading, organize, summaryValue } from './inspector.js'
import { inspectAtlas } from './atlas-inspector.js'
import { impostorPanel, systemNames } from './impostors.js'
import { impostorSettings, impostorDefaults } from '../src/impostor-settings.js'
import { isRigid } from '../src/nature/catalog.js'
import { formations } from '../src/rocks/catalog.js'
import { comparison } from './compare.js'
import './compare.css'
import { resolveSpecies } from '../src/plants/names.js'
import { referenceFrame, relativePose, restorePose } from './framing.js'
import './theme.css'
import { setupThemes } from './themes.js'
import { treeLights, isLitSpecies } from './tree-lights.js'
import { rememberTree } from './scene-recovery.js'
import { phenologyId } from '../src/phenology.js'
import { plantCalendar } from './plant-calendar.js'
import { modelEffects } from './effects.js'
import { spritePanel } from './sprites/panel.js'
import { setupLibrary } from './library.js'
import { setupTreePrompt } from './tree-prompt/ui.js'
import { closeExportMenu, setupExportMenu } from './export-menu.js'
import './export-menu.css'
import { conditionLabels, titleCase } from './library-filters.js'
import { setupWorkspace } from './workspace.js'
import { presetOpacity, setupPreferences } from './preferences.js'
import './preferences.css'
import { specimenDetail as defaultDetail } from './detail.js'
import {
  projectURL,
  defaults,
  linkedProject,
  maxProjectFileSize,
  plantProject,
  readProject,
} from './projects.js'
import { projectsPanel } from './recovery.js'
import { epiphytePanel, epiphytesFromURL } from './epiphytes.js'
import { deadStubPanel, deadStubsFromURL, supportsDeadStubs } from './dead-stubs.js'
import { growthPanel, growthFromURL } from './growth.js'
import {
  hasPatchMesh,
  isPatchMesh,
  isTreeMesh,
  fruitShape,
  floweringShape,
} from '../src/plants/catalog.js'
import { forestController } from './forest/controller.js'
import { sceneDesigner } from './scene-designer.js'
import { packScene, sceneByteLimit } from './scene-document.js'
import { section, slider, choice, cardOptions } from './controls.js'
import '@fontsource/ibm-plex-mono/latin-400.css'
import * as T from 'three'
import { branchEditor } from './branches/index.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import {
  options,
  findAssets,
  assetCatalog,
  rules,
  assetKind,
  assetVariants,
  plantLimits,
  isCard,
  cardLayouts,
  variantRecipe,
  bakeImpostorAsync,
  createImpostor,
  atlasInfo,
  planTreeLODs,
  createTreeLODChain,
  createTreeColliders,
  createMeshLOD,
} from '../src/index.js'
import { defaults as traceDefaults, skyNames, groundNames } from './trace/options.js'
import { generator } from './generate.js'
import { studioLights, frame, floor, createScaleFigure, axes } from './studio.js'
import silhouette from './images/human-silhouette.png?inline'
import { foliagePass } from './foliage-pass.js'
import { svg } from './icons.js'
import {
  glb,
  obj,
  objMesh,
  meshFile,
  meshFormats,
  lodBundle,
  textures,
  atlasFiles,
  canvasFrom,
  download,
  png,
} from './export.js'
import { enginePack, ptt } from './engine-pack.js'
import { connectEngine } from './bridge.js'
import { rigPanel } from './rig-panel.js'
import { robloxPanel } from './roblox-panel.js'
import { createFrameLoop } from './frame-loop.js'
import { paintEditor } from './paint/index.js'

const $ = (id) => document.getElementById(id)
// The offline edition is a single file. Keep Home on that file even if renamed.
if (location.protocol === 'file:') $('home').href = location.href.split(/[?#]/)[0]
document.body.innerHTML = document.body.innerHTML.replace(/@([A-Z]\w*)/g, (_, name) => svg(name))
const themes = setupThemes()
setupPickers()
const host = $('viewport'),
  main = document.querySelector('main')
let toastTimer
function notify(text, permanent = false) {
  clearTimeout(toastTimer)
  $('toast').hidden = false
  $('toast').textContent = text
  if (!permanent) toastTimer = setTimeout(() => ($('toast').hidden = true), 2600)
}
const renderer = (() => {
  try {
    return new T.WebGLRenderer({ alpha: true, antialias: true })
  } catch (e) {
    notify('WebGL 2 is required. Enable hardware acceleration and reload.', true)
    throw e
  }
})()
host.append(renderer.domElement)
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(28, 1, 0.01, 100)
const controls = new OrbitControls(camera, renderer.domElement)
controls.enableDamping = true
controls.dampingFactor = 0.13
controls.maxPolarAngle = Math.PI * 0.504
const studio = studioLights(scene),
  ground = floor(scene, studio.sun, renderer),
  scaleFigure = createScaleFigure(scene, silhouette, invalidate)
const params = new URLSearchParams(location.search)
const startOnBark = ['bark', 'join'].includes(params.get('view'))
const initialLight = { angle: -48, elevation: startOnBark ? 17 : 48, power: 3.55, sky: 1.59 }
const light = { ...initialLight, sky: 1.88, rimPower: 1.05, bounce: 0.86 }
const traceLight = { ...initialLight }
let pathEngine, pathLoading
const path = {
  settings: { ...traceDefaults },
  get active() {
    return pathEngine?.active ?? false
  },
  get custom() {
    return pathEngine?.custom ?? false
  },
  get running() {
    return pathEngine?.running ?? false
  },
  prepare(...args) {
    return pathEngine?.prepare(...args)
  },
  frame(...args) {
    return pathEngine?.frame(...args)
  },
  invalidate(...args) {
    return pathEngine?.invalidate(...args)
  },
  release(...args) {
    return pathEngine?.release(...args)
  },
  snapshot(...args) {
    return pathEngine?.snapshot(...args)
  },
  loadSky(...args) {
    return pathEngine?.loadSky(...args)
  },
  pause(...args) {
    return pathEngine?.pause(...args)
  },
  reset(...args) {
    return pathEngine?.reset(...args)
  },
}
function loadPathPreview() {
  if (!pathLoading)
    pathLoading = import('./trace/preview.js')
      .then(({ pathPreview }) => {
        pathEngine = pathPreview(
          renderer,
          camera,
          traceLight,
          (label, progress) => {
            const chip = $('samples')
            if (chip.textContent !== label) chip.textContent = label
            chip.style.setProperty('--progress', Math.round(progress * 100) + '%')
          },
          (message) => {
            meshMode()
            notify(message)
          },
          () => frameLoop.invalidate(),
        )
        Object.assign(pathEngine.settings, path.settings)
        path.settings = pathEngine.settings
        return pathEngine
      })
      .catch((error) => {
        pathLoading = null
        throw error
      })
  return pathLoading
}
$('samples').onclick = () => path.pause()
$('trace').onclick = async () => {
  if (await ready()) await traceMode()
}
const windSettings = { strength: 0.78, flutter: 1, flutterHz: 0, speed: 1, direction: 0 }
let tree,
  atlas,
  quad,
  recipe = rules(),
  wind = false,
  dirty = true,
  tab = 'shape',
  barkView = false,
  plantFocus = false,
  isolate = true,
  pending
const frameLoop = createFrameLoop(render)
if (document.hidden) frameLoop.pause()
function invalidate() {
  dirty = true
  frameLoop.invalidate()
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) frameLoop.pause()
  else frameLoop.resume()
})
const effects = modelEffects(renderer, scene, studio.sun, invalidate)
const festiveLights = treeLights(scene, studio.sun, invalidate)
const bake = impostorSettings(defaults),
  undo = [],
  redo = []
let preview, chain, designer
let diagnostic = 'lit'
const meshSettings = (value) =>
  Object.fromEntries(Object.entries(value).filter(([key]) => !Object.hasOwn(impostorDefaults, key)))
const lod = meshSettings(defaults)
const settings = () => ({ ...lod, ...bake })
const atlasSettings = () => ({ ...bake, system: lod.system })
const generate = generator()
let pairSpan = 0
const drawMesh = foliagePass(renderer)
const pair = comparison(renderer, camera, controls, scene, ground, drawMesh, invalidate)
function exitComparison() {
  pair.close()
  resetView()
  showMesh()
}
$('closeCompare').onclick = exitComparison
async function pinAsset() {
  if (!(await ready())) return
  meshMode()
  pairSpan = 0
  pair.pin(tree)
  resetView(0)
  pair.scale(false)
}
$('compare').onclick = () => (pair.active ? exitComparison() : pinAsset())
$('compareMeshes').onclick = () => $('compare').click()
$('repin').onclick = pinAsset
$('fitPair').onclick = () => {
  pairSpan = 0
  pair.scale(false)
  resetView(0)
}
$('trueScale').onclick = () => {
  pairSpan = 0
  pair.scale(true)
  resetView(0)
}
let timeline, pencil, siteEditor, painter
let current = Promise.resolve(),
  fitRequested = false
const ready = async () => {
  timeline?.pause()
  if (pending) rebuild()
  const job = current
  await job
  return job === current && !!tree
}
const busy = (flag) => {
  $('busy').hidden = !flag
  $('stage').setAttribute('aria-busy', String(flag))
}
const finishStartup = () => {
  const loader = $('startupLoader')
  if (loader) loader.hidden = true
}

const nextPaint = () =>
  new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
const mb = (n) => (n / 1048576).toFixed(2) + ' MiB'
function showPlantSize() {
  const label = $('plantSize')
  if (!label || !tree || tree.recipe.species !== recipe.species) return
  const { min, max } = tree.bounds
  const width = Math.max(max.x - min.x, max.z - min.z)
  label.textContent = (max.y - min.y).toFixed(2) + ' m high · ' + width.toFixed(2) + ' m wide'
}
function foliageLabel(recipe, fullDetail) {
  if (fullDetail && isPatchMesh(recipe)) return assetKind[recipe.species] === 'fern' ? 'fronds' : 'stems'
  if (recipe.planes) return 'planes'
  return recipe.asset === 'nature' ? 'surfaces' : 'leaves'
}
function stats() {
  if (!tree) return
  showPlantSize()
  const count = $('epiphyteCount')
  if (count && tree.recipe.epiphytes)
    count.textContent = (tree.children[1].geometry.userData.epiphytes?.length ?? 0) + ' attached. '
  const entry = (icon, value, name) =>
    `<span>${svg(icon)}<strong>${value.toLocaleString('en-US')}</strong> ${name}</span>`
  const waiting = atlasView && !atlas && lod.system !== 'none'
  const direct = atlasView === 'impostor'
  const level = chain?.currentLevel ?? preview?.level ?? (direct ? lod.count : 0)
  const isAtlas = direct || !!chain?.plan.levels[level].impostor
  for (const btn of document.querySelectorAll('[data-level]'))
    btn.setAttribute(
      'aria-pressed',
      String(+btn.dataset.level === level && (!!preview || !!chain || direct || lod.profile === 'full')),
    )
  $('follow')?.setAttribute('aria-pressed', String(atlasView === 'follow'))
  const output = $('stats')
  if (waiting && !path.active) {
    const method = systemNames.find(([key]) => key === lod.system)[1]
    output.textContent = (captureError ? 'Capture failed · ' : 'Baking · ') + method
  } else if (isAtlas && !path.active) {
    output.innerHTML =
      entry('Triangle', 2, 'tris') +
      entry('Layers2', atlas.views, 'views') +
      entry('HardDrive', mb(atlas.bytes), '')
  } else {
    const shown = path.active ? tree : (chain?.children[level] ?? preview ?? tree)
    let html = entry('Triangle', shown.stats.triangles, 'tris')
    if (recipe.asset === 'rock') {
      html += entry('Boxes', 1, path.active ? 'mesh' : 'draw call')
    } else {
      const fullDetail = path.active || (!preview && level === 0 && lod.profile === 'full')
      html += entry('Leaf', shown.stats.leaves, foliageLabel(recipe, fullDetail))
      if (!path.active)
        html += entry('Boxes', shown.children.filter((c) => c.visible).length, 'draw calls')
    }
    output.innerHTML = html
  }

  const meshStatus = chain || preview ? 'LOD ' + level : 'Mesh'
  $('status').textContent = path.active ? 'Path trace' : isAtlas ? 'Impostor' : meshStatus
  $('mesh').classList.toggle('active', !isAtlas && !path.active)
  $('trace').classList.toggle('active', path.active)
  $('samples').hidden = !path.active
  $('grid').disabled = $('spin').disabled = path.active
  $('bill').classList.toggle('active', isAtlas)
  $('wire').disabled = isAtlas || path.active
  $('wind').disabled = isAtlas || path.active || isRigid(recipe)
}
// Selection lives independently of the GPU resources. A failed or superseded
// capture must never leave the old method mounted or available to exports.
let atlasView, baking, bakeTimer, captureError, followLevel
let viewRequest = 0
function stopBake() {
  clearTimeout(bakeTimer)
  baking?.controller.abort()
  baking = null
  $('bill').setAttribute('aria-busy', 'false')
  if ($('toast').textContent.startsWith('Baking') || $('toast').textContent === captureError)
    $('toast').hidden = true
  captureError = null
}
function discardAtlas() {
  atlas?.dispose()
  atlas = null
  delete $('bill').dataset.capture
}
function clearCapture() {
  if (chain) followLevel = chain.plan.levels[chain.currentLevel].impostor ? Infinity : chain.currentLevel
  if (quad || chain) clearPreview()
  discardAtlas()
  if (!atlasView) return
  tree.visible = atlasView === 'follow' && followLevel !== Infinity
  renderer.shadowMap.needsUpdate = true
  invalidate()
  stats()
}
function recapture(done = true) {
  stopBake()
  clearCapture()
  if (!atlasView) return
  $('bill').setAttribute('aria-busy', 'true')
  bakeTimer = setTimeout(ensureAtlas, done ? 120 : 350)
}
function showMesh(level) {
  if (pair.active || pencil?.active || painter?.active) return
  if (!tree || path.active || barkView) return
  if (!level && lod.profile === 'full') return
  level ??= planTreeLODs(tree, lod).levels[0]
  if (level.factor === 1) return
  preview = createMeshLOD(tree, level.factor)
  preview.level = level.level
  tree.visible = false
  scene.add(preview)
  renderer.shadowMap.needsUpdate = true
  invalidate()
  stats()
}
// Other modes pause the wind and the turntable. Bring them back on the way out.
const resting = new Set()
function restMotion(keys) {
  for (const key of keys)
    if ($(key).classList.contains('lit')) {
      resting.add(key)
      $(key).click()
    }
}
function wakeMotion() {
  for (const key of resting) {
    if (key === 'wind') $(key).disabled = isRigid(recipe)
    if (!$(key).disabled && !$(key).classList.contains('lit')) $(key).click()
  }
  resting.clear()
}
function meshMode(drop = false, keepTrace = false) {
  const away = designer?.active || woods.active || path.active
  if (designer?.active) {
    designer.exit()
    resetView()
  }
  if (!keepTrace) pencil?.done()
  if (!keepTrace && pair.active) {
    pair.close()
    resetView()
  }
  if (woods.active) {
    woods.exit()
    resetView()
  }
  if (!keepTrace && path.active) {
    path.release()
    relight()
    if (tab === 'scene') inspector()
  }
  if (!keepTrace) viewRequest++
  atlasView = null
  stopBake()
  clearPreview()
  followLevel = undefined
  if (drop) discardAtlas()
  if (!tree) return
  if (away && !keepTrace) wakeMotion()
  ground.shadow.visible = true
  renderer.shadowMap.needsUpdate = true
  invalidate()
  stats()
}
function clearPreview() {
  if (preview) {
    scene.remove(preview)
    preview.dispose()
    preview = null
  }
  if (chain) {
    scene.remove(chain)
    chain.dispose()
    chain = null
    scene.add(tree)
  }
  if (quad) {
    scene.remove(quad)
    quad.dispose()
    quad = null
  }
  if (tree) tree.visible = true
}
function mountPreview() {
  // Preserve the previous side of the LOD hysteresis band during a refresh.
  const level = chain?.currentLevel ?? followLevel
  const wasImpostor = level === Infinity || chain?.plan.levels[level].impostor
  followLevel = undefined
  clearPreview()
  if (barkView || plantFocus) resetView()
  if (atlasView === 'follow') {
    chain = createTreeLODChain(tree, atlas, { ...lod, castShadow: true })
    chain.children.at(-1)?.updateImpostor?.(bake, diagnostic)
    scene.add(chain)
    if (level !== undefined) chain.showLevel(wasImpostor ? lod.count : Math.min(level, lod.count - 1))
    chain.update(camera)
  } else {
    quad = createImpostor(atlas, { castShadow: true, debug: diagnostic })
    scene.add(quad)
    tree.visible = false
  }
  renderer.shadowMap.needsUpdate = true
  invalidate()
  stats()
}
function ensureAtlas() {
  clearTimeout(bakeTimer)
  if (atlas) return atlas
  if (!baking) {
    if (atlasView && !chain && !quad) {
      tree.visible = atlasView === 'follow' && followLevel !== Infinity
      captureError = null
      renderer.shadowMap.needsUpdate = true
      invalidate()
      stats()
    }
    const controller = new AbortController()
    baking = { controller, promise: captureAtlas(controller.signal) }
  }
  return baking.promise
}
async function captureAtlas(signal) {
  $('bill').setAttribute('aria-busy', 'true')
  try {
    await current
    if (signal.aborted) return null
    const options = atlasSettings()
    const info = atlasInfo(options)
    const maxPeakBytes = 256 * 1048576
    notify('Baking ' + info.views + ' views…', true)
    await nextPaint()
    if (signal.aborted) return null
    const result = await bakeImpostorAsync(renderer, tree, {
      ...options,
      maxPeakBytes,
      signal,
      onProgress(done, total) {
        $('toast').textContent = 'Baking ' + done + ' / ' + total + ' views…'
      },
    })
    if (signal.aborted) {
      result.dispose()
      return null
    }
    result.settings = { ...bake }
    atlas = result
    $('bill').dataset.capture = result.system
    if (atlasView) mountPreview()
    $('toast').hidden = true
    return atlas
  } catch (e) {
    if (!signal.aborted) {
      captureError = e.message
      if (atlasView) clearCapture()
      notify(e.message, !!atlasView)
    }
    return null
  } finally {
    if (!signal.aborted) {
      baking = null
      $('bill').setAttribute('aria-busy', 'false')
    }
  }
}
async function selectPreview(mode, force = false) {
  const request = ++viewRequest
  if (!(await ready()) || request !== viewRequest || (mode === 'impostor' && lod.system === 'none'))
    return
  if (!force && mode === atlasView && quad) return
  if (!atlasView) meshMode()
  atlasView = mode
  if (force) recapture()
  if (lod.system === 'none' || atlas) mountPreview()
  else await ensureAtlas()
}
function billboard() {
  return selectPreview('impostor')
}
function barkButton() {
  const fork = $('inspectFork')
  if (fork) {
    fork.hidden = !tree?.children[0].geometry.userData.forkFocus
    fork.innerHTML = svg('GitFork') + (barkView === 'join' ? 'Frame tree' : 'Inspect join')
  }
  const button = $('inspectBark')
  if (button) button.innerHTML = svg('Focus') + (barkView === 'bark' ? 'Frame tree' : 'Inspect bark')
  const roots = $('inspectRoots')
  if (roots) roots.innerHTML = svg('Focus') + (barkView === 'roots' ? 'Frame tree' : 'Inspect roots')
}
function inspectWood(mode) {
  if (mode === 'roots') $('inspector').classList.remove('open')
  if (barkView === mode) return resetView()
  barkView = mode
  focusBark()
}
function focusBark() {
  pair.close()
  if (!tree) return
  if (atlasView || baking || preview) meshMode()
  const { barkFocus, forkFocus, rootFocus } = tree.children[0].geometry.userData
  if (!barkFocus) return resetView()
  if (barkView === 'join' && !forkFocus) barkView = 'bark'
  const focus = barkView === 'join' ? forkFocus : barkFocus
  const view = new T.Vector3(0.24, 0.07, 1)
  if (barkView === 'join') {
    view.fromArray(focus, 4).applyAxisAngle(new T.Vector3(0, 1, 0), -1.08)
    view.y = 0.08
  }
  let r = focus[3]
  controls.target.fromArray(focus)
  if (barkView === 'roots') {
    if (!rootFocus) return resetView()
    // Use the generated spread, including growth, flare and exposure.
    // Leave space for the toolbar in front of the nearest roots.
    controls.target.fromArray(rootFocus)
    r = Math.max(rootFocus[1] * 5, rootFocus[3]) / T.MathUtils.clamp(camera.aspect, 1, 1.22)
    if (siteEditor?.editing) {
      r *= 0.77
      view.set(0.64, 0.65, 1)
      controls.target.y =
        -(tree.children[0].geometry.userData.rootSite?.seat ?? 0) * 0.52 + tree.parameters.radius * 0.5
    } else view.set(0.86, 0.76, 1)
  }
  camera.position
    .copy(controls.target)
    .addScaledVector(view.normalize(), r * (1 + 3.9 / Math.min(1, camera.aspect)))
  camera.near = Math.max(0.001, r * 0.02)
  camera.far = tree.parameters.height * 40
  camera.updateProjectionMatrix()
  controls.minDistance = r * 1.16
  controls.maxDistance = tree.parameters.height * 32
  controls.update()
  plantFocus = false
  renderer.shadowMap.needsUpdate = true
  plantButtons()
  rememberView(barkView)
  barkButton()
  $('perspective').querySelector('span').textContent = barkView[0].toUpperCase() + barkView.slice(1)
  dirty = true
}
function focusName(key) {
  if (key === 'frond') return 'Frond'
  return key === 'leaf'
    ? 'Foliage'
    : recipe.organ === 'cone'
      ? 'Cone'
      : key === 'organ' && fruitShape(organShape(recipe))
        ? 'Fruit'
        : 'Bloom'
}
function plantButtons() {
  for (const key of ['bloom', 'leaf', 'organ', 'frond']) {
    const button = $('inspect' + key[0].toUpperCase() + key.slice(1))
    if (button)
      button.innerHTML =
        svg('Focus') +
        (plantFocus === key
          ? ['bloom', 'frond'].includes(key)
            ? 'Frame asset'
            : 'Frame tree'
          : 'Inspect ' + focusName(key).toLowerCase())
  }
  const toggle = $('isolateShoot')
  if (toggle) {
    toggle.hidden = !plantFocus || plantFocus === 'bloom'
    toggle.checked = isolate
    toggle.parentElement.hidden = toggle.hidden
  }
}
function inspection(parent, keys) {
  const row = document.createElement('div')
  row.className = 'inspection'
  parent.append(row)
  for (const key of keys) {
    const button = document.createElement('button')
    button.id = 'inspect' + key[0].toUpperCase() + key.slice(1)
    row.append(button)
    button.onclick = () => {
      if (plantFocus === key) return resetView()
      if (!recipe.density) return notify('Increase density to inspect this plant.')
      if (path.active) meshMode()
      barkView = false
      plantFocus = key
      if (recipe.detail !== 'closeup' || lod.profile !== 'full') {
        record()
        recipe.detail = 'closeup'
        lod.profile = 'full'
        rebuild(true)
        inspector()
      } else focusPlant()
    }
  }
  if (keys[0] === 'leaf' || keys[0] === 'frond') {
    parent.insertAdjacentHTML(
      'beforeend',
      '<label class="isolate"><input type="checkbox" id="isolateShoot">Isolate selection</label>',
    )
    $('isolateShoot').onchange = (e) => {
      isolate = e.target.checked
      renderer.shadowMap.needsUpdate = true
      invalidate()
    }
  }
  plantButtons()
}
function focusPlant() {
  pair.close()
  if (wind) $('wind').click()
  const focus = tree?.children[1].geometry.userData[plantFocus + 'Focus']
  if (!focus) {
    notify('This specimen has no matching shoot. Try another seed or increase density.')
    return resetView()
  }
  if (atlasView || baking || preview) meshMode()
  const radius = focus[3]
  controls.target.fromArray(focus)
  const distance =
    (radius * 1.15) / (Math.tan((camera.fov * Math.PI) / 360) * Math.min(1, camera.aspect))
  camera.position.copy(controls.target).addScaledVector(new T.Vector3().fromArray(focus, 4), distance)
  camera.near = radius * 0.01
  camera.far = tree.parameters.height * 40
  camera.updateProjectionMatrix()
  controls.minDistance = radius * 0.34
  controls.maxDistance = tree.parameters.height * 32
  controls.update()
  rememberView(plantFocus)
  plantButtons()
  renderer.shadowMap.needsUpdate = true
  $('perspective').querySelector('span').textContent = focusName(plantFocus)
  dirty = true
}
let fitOnResize = true,
  reference
const scaleMenu = $('viewScale')
// Until the user chooses a scale, keep the established opening view for
// each type. An explicit scale (including Fit) follows subsequent selections.
let chosenSpan
function modelSpan() {
  if (pair.active) return pairSpan
  return (
    chosenSpan ?? (tree.recipe.asset === 'rock' && !formations.includes(tree.recipe.species) ? 4 : 0)
  )
}
function overview(aspect, span = modelSpan()) {
  scaleMenu.value = String(span)
  controls.target.copy(frame(tree, camera, aspect, span, scaleFigure.place(tree)))
  const distance = controls.getDistance()
  controls.minDistance = Math.min(tree.parameters.height * 0.08, distance * 0.25)
  controls.maxDistance = Math.max(tree.parameters.height * 32, distance * 4)
}
scaleMenu.onchange = () => {
  const span = Number(scaleMenu.value)
  scaleMenu.blur()
  if (woods.active) return woods.setScale(span)
  timeline?.pause()
  if (pair.active) {
    pairSpan = span
    pair.scale(!!span)
    resetView(span)
    return
  }
  chosenSpan = span
  resetView()
}
function fitModel() {
  if (woods.active) return woods.frame()
  if (!tree) return
  timeline?.pause()
  if (pair.active) {
    pairSpan = 0
    resetView(0)
    return
  }
  const fixed = modelSpan() > 0
  resetView(0)
  if (fixed) {
    // F frames once. Selecting Fit switches on continuous fitting.
    fitOnResize = false
    scaleMenu.value = 'custom'
  }
}
function rememberView(mode) {
  // An inspection or fit can change the visible mesh even if the
  // camera is already in place and the controls emit no change event.
  frameLoop.invalidate()
  if (mode !== 'model' || timeline?.playing) scaleMenu.value = 'custom'
  reference = referenceFrame(camera, controls, pair.active && mode === 'model' ? 'comparison' : mode)
  fitOnResize = true
}
function resetView(span) {
  if (woods.active) return woods.frame()
  if (!tree) return
  fitOnResize = true
  barkView = false
  plantFocus = false
  renderer.shadowMap.needsUpdate = true
  plantButtons()
  barkButton()
  const aspect = host.clientWidth / host.clientHeight
  if (timeline?.playing) {
    // A fixed scale keeps the roots still and makes growth visible during playback.
    const h = recipe.height * (recipe.habit === 'sapling' ? 0.63 : 1)
    controls.target.set(0, h * 0.56, 0)
    const distance = (h * 0.84) / (Math.tan((camera.fov * Math.PI) / 360) * Math.min(1, aspect))
    camera.position.set(0.32, 0.14, 1).setLength(distance).add(controls.target)
    camera.near = distance * 0.001
    camera.far = distance * 50
    camera.updateProjectionMatrix()
    controls.minDistance = tree.parameters.height * 0.08
    controls.maxDistance = Math.max(recipe.height, tree.parameters.height) * 32
  } else overview(aspect, span)
  controls.update()
  rememberView('model')
  dirty = true
  $('perspective').querySelector('span').textContent = 'Perspective'
}
function relight() {
  const lighting = path.active ? traceLight : light
  studio.update({ ...light, ...lighting }, $('stage').dataset.env)
  if (tree) {
    ground.adjust(tree, lighting.angle, lighting.elevation)
    scaleFigure.place(tree)
  }
  invalidate()
}
function rebuild(fit = false) {
  clearTimeout(pending)
  pending = null
  fitRequested ||= fit
  stopBake()
  const sameSpecies = tree?.recipe.species === recipe.species
  const previousHeight = tree?.parameters.height
  const focusKey = barkView === 'roots' ? 'rootFocus' : 'barkFocus'
  const previousFocus = tree?.getObjectByName('bark').geometry.userData[focusKey]
  const snapshot = { ...recipe }
  busy(true)
  const then = performance.now()
  current = generate(snapshot)
    .then(async (result) => {
      if (!result) return
      if (tree && (!atlasView || !sameSpecies || timeline?.playing || lod.system === 'none'))
        meshMode(true, true)
      if (tree !== result.tree) {
        if (tree) scene.remove(tree)
        tree = result.tree
        scene.add(tree)
      }
      pencil?.refresh(tree)
      $('paintMesh').disabled = !!tree.recipe.asset
      $('paintMesh').classList.toggle('lit', !!tree.recipe.paint)
      siteEditor.sync(tree)
      $('shaderGraph').disabled = !tree.recipe.shader
      $('styleGraph').classList.toggle('lit', !!tree.recipe.shader)
      $('styleGraph').title = tree.recipe.shader
        ? 'Shader graph · ' + tree.recipe.shader.name
        : 'Shader graph'
      $('shaderWind').disabled = $('rig').disabled = isRigid(tree.recipe)
      $('leafTransforms').disabled = !tree.children[1].geometry.leafFrames?.length
      $('rig').title = $('rig').disabled ? 'Choose a tree or flexible plant for a skeleton' : ''
      const startInTrace = !previousHeight && params.get('view') === 'path'
      if (startInTrace) await loadPathPreview()
      if (path.active || startInTrace) path.prepare(tree)
      if (tab === 'scene') inspector()
      for (const child of tree.children) child.material.wireframe = $('wire').classList.contains('lit')
      // Read the live pose after the worker finishes so input during generation counts.
      const before = reference
      const label = $('perspective').querySelector('span')
      const previousLabel = label.textContent
      const pose =
        (!fitOnResize || controls.autoRotate) && !timeline?.playing
          ? relativePose(camera, controls, before)
          : null
      if (barkView && !tree.children[0].geometry.userData[focusKey]) resetView()
      if (barkView) {
        const focus = tree.getObjectByName('bark').geometry.userData[focusKey]
        if (
          fitRequested ||
          (barkView === 'join' && result.changed.includes('geometry')) ||
          (focus.some((v, i) => v !== previousFocus?.[i]) && !siteEditor.editing)
        )
          focusBark()
      } else if (plantFocus && (isPatchMesh(recipe) || isTreeMesh(recipe)) && lod.profile === 'full') {
        if (fitRequested || result.changed.includes('geometry')) focusPlant()
      } else if (plantFocus || fitRequested || previousHeight !== tree.parameters.height) resetView()
      if (reference !== before && restorePose(camera, controls, reference, pose)) {
        fitOnResize = false
        label.textContent = previousLabel
        if (Math.abs(controls.getDistance() - reference.distance) > 1e-6) scaleMenu.value = 'custom'
      }
      fitRequested = false
      siteEditor.built()
      relight()
      if (atlasView) recapture()
      else showMesh()
      stats()
      invalidate()
      if (tab === 'mat') {
        previews()
        barkButton()
      }
      if (tab === 'imp') inspector()
      const elapsed = Math.round(performance.now() - then)
      $('timing').textContent = elapsed + ' ms build'
      $('timing').title = 'Updated ' + (result.changed.join(', ') || 'from cache')
      if (!pending) {
        // Controls must be ready when generation finishes, even if the
        // frame loop has not drawn its first view of the model yet.
        effects.enable(effectsAvailable())
        busy(false)
        finishStartup()
        if (previousHeight) projects.remember()
      }
    })
    .catch((e) => {
      if (current === job) {
        busy(false)
        finishStartup()
        notify('Generation failed. ' + e.message)
        if (tree) {
          recipe = { ...tree.recipe }
          pencil?.refresh(tree)
          syncLibrary()
          inspector()
        }
      }
    })
  const job = current
  return current
}
function flush() {
  if (pending) rebuild()
}
function history() {
  $('undo').disabled = designer?.active ? !designer.canUndo : !undo.length
  $('redo').disabled = designer?.active ? !designer.canRedo : !redo.length
  pencil?.history()
}
const snapshotEdit = () => ({ recipe: { ...recipe }, settings: settings() })
function record() {
  timeline?.pause()
  const edit = snapshotEdit()
  if (JSON.stringify(undo.at(-1)) !== JSON.stringify(edit)) undo.push(edit)
  if (undo.length > 60) undo.shift()
  redo.length = 0
  history()
}
const specimenDetail = (name) => defaultDetail(name, lod.profile)
function apply(next, save = true) {
  timeline?.pause()
  if (woods.active || designer?.active) meshMode()
  const clean = rules(next)
  if (save) record()
  recipe = clean
  rebuild((!pencil?.active && !siteEditor?.editing) || tree?.recipe.species !== clean.species)
  syncLibrary()
  inspector()
  history()
}
function step(from, to) {
  if (!from.length) return
  to.push(snapshotEdit())
  const edit = from.pop()
  loadSettings(edit.settings)
  apply(edit.recipe, false)
}
$('undo').onclick = () => (designer?.active ? designer.undo() : step(undo, redo))
$('redo').onclick = () => (designer?.active ? designer.redo() : step(redo, undo))
$('reset').onclick = () =>
  apply({
    species: recipe.species,
    ...presetOpacity(recipe.species),
    detail: specimenDetail(recipe.species),
  })
$('mesh').onclick = () => {
  meshMode()
  showMesh()
}
$('bill').onclick = billboard
$('shuffle').onclick = () => apply({ ...recipe, seed: Math.floor(Math.random() * 1000000) })
$('seed').onchange = (e) => apply({ ...recipe, seed: +e.target.value })
const library = setupLibrary(params, openAsset, () => woods.filtersChanged())
setupTreePrompt((next) => {
  apply({
    shader: recipe.shader,
    ...presetOpacity(next.species),
    detail: specimenDetail(next.species),
    ...next,
  })
  $('library').classList.remove('open')
})
setupWorkspace(main, library)
setupPreferences(notify)

function syncLibrary() {
  library.select(recipe, woods.active ? (woods.forest?.plan.models ?? []) : null)
}

function openAsset(item) {
  const { name } = item
  apply({
    species: name,
    ...presetOpacity(name),
    shader: recipe.shader,
    ...(pencil?.active &&
      item.isTree &&
      recipe.branchSketch?.trunk && { branchSketch: recipe.branchSketch }),
    ...(item.isTree && recipe.epiphytes && { epiphytes: recipe.epiphytes }),
    ...(item.isTree && recipe.growth && { growth: recipe.growth }),
    ...((item.isTree || item.kind === 'shrub') && recipe.rootSite && { rootSite: recipe.rootSite }),
    ...variantRecipe(item, $('plantVariant').value),
    ...(isCard(name) && { planes: recipe.planes ?? initialPlanes }),
    detail: specimenDetail(name),
    ...(item.kind === 'grass' && { resolution: 1024 }),
    ...(item.kind === 'tree' && plantFocus && isTreeMesh(recipe) && { detail: 'closeup' }),
    ...(barkView &&
      !isCard(name) && {
        ...(recipe.detail === 'closeup' && { detail: 'closeup' }),
        barkResolution: recipe.barkResolution,
        resolution: recipe.resolution,
      }),
  })
  $('library').classList.remove('open')
}

function field(
  parent,
  title,
  key,
  step = 0.01,
  unit = '',
  source = recipe,
  bounds = plantLimits(recipe.species, key),
  fallback,
) {
  const editing = source === recipe
  slider(
    parent,
    title,
    key,
    step,
    unit,
    source,
    bounds,
    (v, done) => {
      if (source === recipe) {
        if (done && +v !== recipe[key] && !pending) record()
        recipe[key] = v
        timeline?.update()
        clearTimeout(pending)
        fitRequested ||=
          key === 'coastalExposure' || key === 'windAngle' || key === 'width' || key === 'depth'
        if (done) rebuild()
        else pending = setTimeout(() => rebuild(), 64)
      } else {
        source[key] = v
        if (source === path.settings && key === 'exposure') {
          try {
            path.snapshot()
          } catch {
            invalidate()
          }
        } else relight()
      }
    },
    editing ? record : null,
    editing ? flush : null,
    fallback,
    key === 'leafOpacity' || key === 'autumn' ? 100 : 1,
  )
}
function tint(parent, title, key) {
  const label = document.createElement('label')
  label.className = 'row field'
  label.textContent = title
  const color = document.createElement('input')
  color.type = 'color'
  color.value = recipe[key]
  const labelText = document.createElement('code')
  labelText.textContent = color.value.toUpperCase()
  color.onchange = () => {
    labelText.textContent = color.value.toUpperCase()
    record()
    recipe[key] = color.value
    rebuild()
  }
  label.append(labelText, color)
  parent.append(label)
}
function previews() {
  if (!tree) return
  for (const container of document.querySelectorAll('.tiles')) {
    const maps = tree.maps[container.dataset.kind]
    container.replaceChildren()
    for (const [k, name] of [
      ['albedo', 'Albedo'],
      ['normal', 'Normal'],
      ['orm', 'ORM'],
      ...(container.dataset.kind === 'bark' || recipe.shader || recipe.paint?.textures?.length
        ? [['height', 'Height']]
        : []),
    ]) {
      const cell = document.createElement('button')
      const texture = k === 'height' ? maps.orm : maps[k]
      const filenameStem =
        k === 'height'
          ? recipe.asset === 'rock'
            ? 'stone-height'
            : container.dataset.kind + '-height'
          : texture.name
      const image = texture.image
      const thumb = document.createElement('canvas')
      thumb.width = thumb.height = 176
      const ctx = thumb.getContext('2d'),
        pixels = ctx.createImageData(176, 176)
      const src = new Uint32Array(image.data.buffer),
        dst = new Uint32Array(pixels.data.buffer)
      for (let y = 0; y < 176; y++)
        for (let x = 0; x < 176; x++) {
          const j = Math.floor(((175 - y + 0.5) * image.height) / 176)
          const pixel = src[j * image.width + Math.floor(((x + 0.5) * image.width) / 176)]
          dst[y * 176 + x] =
            k === 'height'
              ? (pixel >>> 24) * 0x010101 + 0xff000000
              : k === 'orm'
                ? pixel | 0xff000000
                : pixel
        }
      ctx.putImageData(pixels, 0, 0)
      cell.append(thumb, name)
      cell.title = 'Inspect ' + name
      cell.onclick = () => {
        const preview = canvasFrom(image, true, k)
        $('mapView').replaceChildren(preview)
        $('mapName').textContent = filenameStem + ' · ' + preview.width + ' px'
        $('mapDownload').onclick = async () =>
          download(await png(preview), filename() + '-' + filenameStem + '.png')
        $('zoom').showModal()
      }
      container.append(cell)
    }
  }
}
const reducedProfiles = [
  ['mobile', 'Mobile · low poly'],
  ['game', 'Game'],
]
function refreshPlan() {
  if (atlasView) {
    if (chain) mountPreview()
    return
  }
  const level = preview?.level
  meshMode()
  if (barkView || plantFocus) resetView()
  showMesh(level < lod.count ? planTreeLODs(tree, lod).levels[level] : undefined)
}
function selectDetail(value) {
  record()
  const reduced = reducedProfiles.some(([id]) => id === value)
  lod.profile = reduced ? value : 'full'
  if (!reduced && value !== 'full' && recipe.detail !== value) {
    recipe.detail = value
    rebuild()
  } else {
    refreshPlan()
    projects.remember()
  }
  inspector()
}
function lodPanel(root) {
  const box = section(root, 'Level of detail', 'Layers2')
  const resetPlan = (changes) => {
    record()
    Object.assign(lod, changes)
    if ('system' in changes || 'count' in changes) delete lod.thresholds
    if (changes.system === 'none') {
      meshMode(true)
      showMesh()
    } else if (changes.system) recapture()
    else refreshPlan()
    projects.remember()
    inspector()
  }
  choice(
    box,
    'Geometry preset',
    lod.profile,
    [['full', 'Full detail'], ...reducedProfiles],
    selectDetail,
  )
  choice(
    box,
    'Mesh levels',
    lod.count,
    [1, 2, 3, 4, 5, 6].map((v) => [v, String(v)]),
    (count) => resetPlan({ count }),
  )
  choice(box, 'Final impostor', lod.system, systemNames, (system) => resetPlan({ system }))
  const enabled = lod.system !== 'none'
  $('bill').disabled = $('atlas').disabled = !enabled
  if (!tree) return
  const plan = planTreeLODs(tree, lod)
  const table = document.createElement('div')
  table.className = 'levels'
  table.innerHTML = '<div><span>Preview</span><span>Triangles</span><span>Below</span></div>'
  for (const level of plan.levels) {
    const row = document.createElement('div')
    const i = level.level,
      title = level.impostor ? 'Impostor' : 'LOD ' + i
    row.innerHTML = `<button data-level="${i}" title="Preview ${title}">${title}</button><span>${level.triangles.toLocaleString('en-US')}</span>`
    row.querySelector('button').onclick = async () => {
      if (level.impostor) return billboard()
      if (!(await ready())) return
      meshMode()
      if (plantFocus || barkView) resetView()
      showMesh(level)
    }
    if (!i) row.insertAdjacentHTML('beforeend', '<span>Base</span>')
    else {
      row.insertAdjacentHTML(
        'beforeend',
        `<label><input type="number" aria-label="${title} screen height" min="${(plan.thresholds[i] ?? 0) + 1}" max="${(plan.thresholds[i - 2] ?? 101) - 1}" value="${level.below}">%</label>`,
      )
      const input = row.querySelector('input')
      input.onchange = () => {
        if (!input.value || !input.checkValidity()) {
          notify('Choose a screen height between ' + input.min + '% and ' + input.max + '%.')
          input.value = level.below
          return
        }
        const thresholds = plan.thresholds.slice()
        thresholds[i - 1] = +input.value
        resetPlan({ thresholds })
      }
    }
    table.append(row)
  }
  box.append(table)
  if (plan.thresholds.length) {
    box.insertAdjacentHTML(
      'beforeend',
      `<p>Switch when the tree fills less than the listed percentage of the viewport height.</p>
      <div class="lodActions"><button id="balance" aria-pressed="${!lod.thresholds}">Auto balance</button><button id="follow" aria-pressed="${!!chain}">Follow camera</button></div>`,
    )
    $('balance').onclick = () => resetPlan({ thresholds: undefined })
    $('follow').onclick = () => {
      if (atlasView === 'follow') return $('mesh').click()
      return selectPreview('follow')
    }
    choice(
      box,
      'Switch buffer',
      lod.hysteresis,
      [0, 5, 8, 10, 15, 20, 25, 30].map((n) => [n, n + '%']),
      (hysteresis) => resetPlan({ hysteresis }),
    )
    box.lastChild.title =
      'Extra screen height required to return to a more detailed level. Prevents flicker near a switch.'
  }
  choice(
    box,
    'Bundle format',
    lod.format,
    [
      ['glb', 'GLB'],
      ['glb-scenes', 'One GLB · shared textures'],
      ['gltf', 'glTF'],
      ['obj', 'OBJ + MTL'],
    ],
    (value) => {
      record()
      lod.format = value
      projects.remember()
    },
  )
  if (assetKind[recipe.species] === 'tree') {
    choice(
      box,
      'Collision',
      lod.collision,
      [
        ['none', 'None'],
        ['trunk', 'Trunk'],
        ['branches', 'Trunk + limbs'],
      ],
      (value) => {
        record()
        lod.collision = value
        projects.remember()
        inspector()
      },
    )
    const collision = createTreeColliders(tree, lod.collision)
    if (collision) {
      const button = document.createElement('button')
      button.id = 'saveColliders'
      button.textContent = 'Save ' + collision.capsules.length + ' capsules as JSON'
      button.onclick = () => download(JSON.stringify(collision, null, 2), filename() + '-collision.json')
      box.append(button)
    }
  }
  box.insertAdjacentHTML(
    'beforeend',
    '<button class="primary" id="saveBundle">' + svg('Download') + ' Export LOD bundle</button>',
  )
  $('saveBundle').onclick = () => $('bundle').click()
  stats()
  return enabled
}

async function traceMode() {
  if (!tree) return
  if (path.active) {
    $('sceneTab').click()
    return
  }
  meshMode()
  restMotion(['spin', 'wire', 'wind'])
  if (plantFocus && isolate && plantFocus !== 'bloom') resetView()
  try {
    await loadPathPreview()
  } catch {
    notify('Could not load path tracing. Reload the editor and try again.')
    return
  }
  path.prepare(tree)
  relight()
  if (path.active) {
    tab = 'scene'
    $('scroll').scrollTop = 0
    $('lightPanel').hidden = true
    stats()
    inspector()
    invalidate()
  }
}
function scenePanel(root) {
  const settings = path.settings
  const box = section(root, 'Environment', 'Sun')
  const refresh = () => {
    invalidate()
    inspector()
  }
  if (!path.active) {
    box.insertAdjacentHTML(
      'beforeend',
      '<p>Trace the full mesh with indirect light, leaf cutouts and soft shadows.</p><button class="primary" id="enablePath">Start path tracing</button>',
    )
    $('enablePath').onclick = traceMode
    if (!isRigid(recipe)) {
      const windBox = section(root, 'Shader wind', 'Wind')
      windBox.open = false
      summaryValue(windBox, () => 'Strength ' + windSettings.strength)
      const hint = document.createElement('p')
      hint.textContent =
        'Adjust to preview wind on the mesh. Export Shader wind for the GLB and Three.js code.'
      windBox.append(hint)
      const rate = document.createElement('p')
      function refreshRate() {
        const { speed, flutterHz } = windSettings
        const hz = (x) => ((x * speed) / (Math.PI * 2)).toFixed(2)
        const primary = flutterHz ? (flutterHz * speed).toFixed(2) : hz(8) + '–' + hz(15)
        rate.textContent =
          'Sway ' +
          hz(1.72) +
          ' / ' +
          hz(2.45) +
          ' Hz · Primary flutter ' +
          primary +
          ' Hz at this speed. '
        const link = document.createElement('a')
        link.href = sources.wind[1]
        link.target = '_blank'
        link.rel = 'noopener noreferrer'
        link.style.color = 'var(--accent)'
        link.textContent = 'One young cherry in a wind tunnel measured 6 ± 1 Hz in leaf torsion.'
        rate.append(link, ' Use 0 for the original frequency variation. The shader approximates motion.')
        if (recipe.species === 'Sitka Spruce') {
          const spruce = link.cloneNode(false)
          spruce.href = sources.spruce[1]
          spruce.textContent = ' Sitka spruce sway in one field study ranged from 0.13 to 0.41 Hz.'
          rate.append(spruce)
        }
      }
      for (const [key, label, max, step] of [
        ['strength', 'Strength', 2, 0.01],
        ['speed', 'Speed', 3, 0.01],
        ['direction', 'Direction', 360, 1],
        ['flutter', 'Leaf flutter', 2, 0.01],
        ['flutterHz', 'Flutter rate', 12, 0.1],
      ]) {
        slider(
          windBox,
          label,
          key,
          step,
          key === 'direction' ? '°' : key === 'flutterHz' ? 'Hz' : '',
          windSettings,
          [0, max],
          (value) => {
            if (!!atlasView) {
              meshMode()
              showMesh()
            }
            windSettings[key] = value
            refreshRate()
            if (!wind) $('wind').click()
            invalidate()
          },
        )
      }
      refreshRate()
      windBox.append(rate)
    }
    return
  }
  const skies = skyNames.map((name, i) => [i, name])
  if (path.custom) skies.push([5, 'Custom panorama'])
  choice(box, 'Skybox', settings.skyMode, skies, (mode) => {
    settings.skyMode = mode
    const [elevation, power, sky, size] = [
      [48, 3.55, 1.59, 1.5],
      [60, 0.45, 2.15, 12],
      [11, 4, 1.38, 1.3],
      [8, 0.44, 1.2, 4],
      [48, 0.75, 1.85, 8],
      [48, 0, 1.72, 1.5],
    ][mode]
    Object.assign(traceLight, { elevation, power, sky })
    settings.sunSize = size
    relight()
    refresh()
  })
  box.insertAdjacentHTML(
    'beforeend',
    '<button id="loadSky">Load panorama <em>HDR / JPG / PNG</em></button><input type="file" hidden id="skyFile" accept=".hdr,.jpg,.jpeg,.png">',
  )
  const picker = $('skyFile')
  $('loadSky').onclick = () => picker.click()
  picker.onchange = async () => {
    const file = picker.files[0]
    if (!file) return
    try {
      await path.loadSky(file)
      traceLight.power = 0
      traceLight.sky = 1.72
      relight()
      if (tab === 'scene') inspector()
    } catch (e) {
      notify('Could not open sky. Use a 2:1 HDR, JPG or PNG panorama.')
    }
  }
  choice(
    box,
    'Ground',
    settings.floorMode,
    groundNames.map((name, i) => [i, name]),
    (v) => {
      settings.floorMode = v
      refresh()
    },
  )
  if (settings.floorMode) field(box, 'Ground reflectance', 'groundPower', 0.01, '×', settings, [0, 1.5])
  field(box, 'Sky rotation', 'skyRotation', 1, '°', settings, [-180, 180])
  const lighting = section(root, 'Lighting', 'Sunset')
  lightFields(lighting, traceLight)
  field(lighting, 'Indirect light', 'indirect', 0.05, '×', settings, [0, 2])
  if (tree.recipe.asset !== 'rock')
    field(lighting, 'Leaf transmission', 'transmission', 0.01, '', settings, [0, 0.8])
  field(lighting, 'Sun radius', 'sunSize', 0.1, '°', settings, [0.1, 15])
  field(lighting, 'Exposure', 'exposure', 0.1, 'EV', settings, [-3, 3])
  const sampling = section(root, 'Path tracing', 'Layers2')
  sampling.open = false
  for (const [label, key, values, unit] of [
    ['Samples', 'samples', [8, 16, 32, 64, 128, 256, 512], ' spp'],
    ['Bounces', 'bounces', [1, 2, 3, 4, 5, 6, 8], ''],
    ['Resolution cap', 'resolution', [0, 256, 512, 768, 1024, 1536, 2048, 3072, 4096], ' px'],
  ])
    choice(
      sampling,
      label,
      settings[key],
      values.map((v) => [v, v === 0 ? 'Native' : v + unit]),
      (v) => {
        settings[key] = v
        invalidate()
      },
    )
  choice(
    sampling,
    'Denoise preview',
    settings.denoise,
    [
      [true, 'On'],
      [false, 'Off'],
    ],
    (v) => {
      settings.denoise = v
      try {
        path.snapshot()
      } catch {
        invalidate()
      }
    },
  )
  sampling.insertAdjacentHTML(
    'beforeend',
    '<p>Native uses the full viewport. Lower the resolution cap for faster previews. Denoising fades out by 16 samples. Click the sample counter to pause. Export the current render with Viewport.</p><button id="resetScene">Reset lighting and sampling</button>',
  )
  $('resetScene').onclick = () => {
    path.reset()
    Object.assign(traceLight, initialLight)
    relight()
    inspector()
  }
}

function inspector() {
  renderInspector()
  const kind = assetKind[recipe.species] ?? 'tree'
  const scope =
    siteEditor?.editing && tab === 'shape'
      ? 'rootSite'
      : tab === 'scene'
        ? path.active
          ? 'trace'
          : 'scene'
        : tab + '/' + kind
  $('resetbar').hidden = scope === 'rootSite'
  organize($('panel'), scope)
}
function renderInspector() {
  timeline?.pause()
  timeline = null
  $('seedRow').hidden = tab !== 'shape'
  const root = $('panel')
  root.replaceChildren()
  for (const id of ['shape', 'mat', 'imp', 'scene']) $(id + 'Tab').classList.toggle('active', id === tab)
  if (tab === 'shape' && siteEditor?.panel(root)) {
    $('seedRow').hidden = true
    return
  }
  if (tab === 'scene') {
    heading(root, path.active ? 'Render' : 'Viewport')
    return scenePanel(root)
  }
  if (tab === 'mat' || (recipe.shader && tab === 'shape')) {
    const button = document.createElement('button')
    button.className = 'grassLaunch shaderLaunch'
    button.innerHTML = svg('GitFork')
    button.append(document.createTextNode(recipe.shader?.name ?? 'Shader graph'))
    button.onclick = openShader
    root.append(button)
  }
  const kind = assetKind[recipe.species] ?? 'tree'
  const card = isCard(recipe.species)
  if (kind === 'grass' && (tab === 'shape' || tab === 'mat')) {
    const launch = document.createElement('button')
    launch.className = 'grassLaunch'
    launch.innerHTML = svg('Leaf') + ' Design grass tile'
    launch.onclick = () =>
      openGrass({
        preset: 'meadow',
        green: recipe.leaf,
        tips: recipe.tips,
        seed: recipe.seed,
        height: Math.min(1.2, recipe.height),
        variation: recipe.variation,
        quality: matchMedia('(pointer:coarse)').matches ? 'mobile' : 'balanced',
      })
    root.append(launch)
  }
  if (tab === 'shape') {
    if (phenologyId(recipe.species)) {
      plantCalendar(
        root,
        recipe,
        'calendarOn',
        (done) => {
          clearTimeout(pending)
          if (done) return rebuild()
          pending = setTimeout(() => rebuild(), 110)
        },
        record,
        flush,
      )
    }
    const habit = document.createElement('div')
    habit.id = 'habit'
    if (kind !== 'tree') {
      choice(
        habit,
        kind === 'rock' ? 'Finish' : recipe.asset === 'nature' ? 'Form' : 'Growth variant',
        recipe.variant,
        assetVariants[kind].map((v) => [v, titleCase(v)]),
        (v) => {
          record()
          recipe.variant = v
          rebuild(true)
        },
      )
      if (card)
        choice(
          habit,
          isPatchMesh(recipe) && lod.profile === 'full' ? 'LOD cards' : 'Card layout',
          recipe.planes,
          cardOptions,
          (v) => {
            record()
            recipe.planes = v
            rebuild(true)
          },
        )
    } else
      choice(
        habit,
        'Growth form',
        recipe.habit,
        options.habit.map((v) => [v, conditionLabels[v] ?? titleCase(v)]),
        (v) => {
          record()
          recipe.habit = v
          if (v === 'uprooted') delete recipe.rootSite
          inspector()
          rebuild(true)
        },
      )
    root.append(habit)
    heading(root, kind === 'tree' || kind === 'shrub' ? 'Structure' : 'Geometry')
    const meshSettings = section(root, 'Mesh & textures', 'Layers2')
    meshSettings.id = 'meshSettings'
    meshSettings.open = false
    summaryValue(
      meshSettings,
      () =>
        titleCase(lod.profile === 'full' ? recipe.detail : lod.profile) +
        ' · ' +
        recipe.resolution +
        ' px',
    )
    choice(
      meshSettings,
      'Mesh detail',
      lod.profile === 'full' ? recipe.detail : lod.profile,
      [
        ...reducedProfiles,
        ['balanced', hasPatchMesh(recipe.species) ? 'Balanced · cards' : 'Balanced'],
        ['closeup', hasPatchMesh(recipe.species) || kind === 'tree' ? 'Close-up · 3D' : 'Close-up'],
      ],
      selectDetail,
    )
    if (!recipe.asset && !recipe.planes) {
      const advanced = section(meshSettings, 'Advanced mesh', 'SlidersHorizontal')
      advanced.open = false
      advanced.className = 'subSettings'
      field(advanced, 'Along curve', 'curveRes', 0.01, '×')
      field(advanced, 'Ring profile', 'ringRes', 0.01, '×')
    }
    choice(
      meshSettings,
      'Texture size',
      recipe.resolution,
      options.resolution.map((v) => [v, v + ' × ' + v]),
      (v) => {
        record()
        recipe.resolution = v
        rebuild()
      },
    )
    const sketch = recipe.branchSketch
    if (sketch) {
      const edit = document.createElement('button')
      edit.id = 'editDrawing'
      edit.innerHTML = svg('PencilLine') + 'Edit drawing <span></span>'
      const count = sketch.branches.length
      edit.querySelector('span').textContent =
        (sketch.trunk ? 'Trunk · ' : '') + count + (count === 1 ? ' branch' : ' branches')
      edit.disabled = recipe.habit === 'uprooted'
      edit.onclick = () => pencil.start()
      habit.append(edit)
    }
    const reference = document.createElement('div')
    reference.className = 'referenceRow'
    reference.append(
      studyButton(recipe.species, async () => {
        if (!(await ready()) || document.querySelector('dialog[open]')) return
        reviewStudy(tree, notify)
      }),
    )
    if (kind !== 'tree' && kind !== 'shrub') root.append(reference)
    if (recipe.asset === 'nature') {
      const shape = section(root, 'Dimensions and form', 'Leaf')
      field(shape, 'Height', 'height', 0.001, 'm')
      field(shape, 'Spread', 'spread', 0.01, '×')
      field(shape, 'Lean', 'lean')
      field(shape, 'Colour variation', 'variation')
      return
    }
    if (kind === 'rock') {
      const stone = section(root, 'Dimensions', 'Boxes')
      field(stone, 'Height', 'height', 0.001, 'm')
      field(stone, 'Width / height', 'width')
      field(stone, 'Depth / height', 'depth')
      const form = section(root, 'Erosion', 'Layers2')
      field(form, 'Roundness', 'roundness')
      field(form, 'Fractures', 'fractures')
      field(form, 'Layering', 'layers')
      field(form, 'Porosity', 'pores')
      return
    }
    if (card) {
      const patch = section(
        root,
        kind === 'grass'
          ? 'Grass clump'
          : kind === 'crop'
            ? 'Crop'
            : kind === 'fern'
              ? 'Fern crown'
              : 'Flower patch',
        'Leaf',
      )
      if (kind === 'flower') inspection(patch, ['bloom'])
      if (kind === 'fern') {
        inspection(patch, ['frond'])
        field(patch, 'Unfurl', 'unfurl')
        field(patch, 'Frond arch', 'frondArch')
        field(patch, 'Frond width', 'frondWidth')
      }
      field(patch, 'Height', 'height', 0.01, 'm')
      field(patch, 'Spread', 'spread')
      field(patch, 'Lean', 'lean')
      field(patch, 'Density', 'density', 0.01, '', recipe, [0.15, 1.8])
      field(patch, 'Variation', 'variation')
      return
    }
    if (!sketch?.trunk && recipe.species === 'Monterey Cypress') {
      const coast = section(root, 'Coastal growth', 'Wind')
      field(coast, 'Exposure', 'coastalExposure')
      field(coast, 'Wind direction', 'windAngle', 1, '°')
    }
    const trunk = section(root, kind === 'shrub' ? 'Stems' : 'Trunk', 'TreeDeciduous')
    trunk.open = !!sketch?.trunk
    summaryValue(trunk, () => Number(recipe.height.toFixed(2)) + ' m')
    field(trunk, sketch?.trunk ? 'Scale height' : 'Height', 'height', kind === 'shrub' ? 0.01 : 0.1, 'm')
    choice(
      trunk,
      'Height mode',
      recipe.heightMode,
      [
        ['natural', 'Natural growth'],
        ['legacy', 'Legacy scaling'],
      ],
      (mode) => {
        record()
        recipe.heightMode = mode
        rebuild(true)
      },
    )
    trunk.insertAdjacentHTML(
      'beforeend',
      '<div class="plantSize" title="Full mesh bounds including roots. Width is the larger horizontal extent.">Mesh<output id="plantSize"></output></div>',
    )
    showPlantSize()
    field(trunk, 'Base radius', 'radius', kind === 'shrub' ? 0.001 : 0.01, 'm')
    if (!sketch?.trunk) {
      field(trunk, 'Bend', 'bend')
      field(trunk, 'Lean', 'lean')
      const variance = section(trunk, 'Noise and smoothing', 'SlidersHorizontal')
      variance.className = 'subSettings'
      variance.open = false
      field(variance, 'Trunk noise', 'trunkNoise')
      field(variance, 'Noise scale', 'trunkNoiseScale')
      field(variance, 'Path smooth', 'trunkSmooth')
    }
    if (canPlant(recipe)) {
      const roots = section(root, 'Roots', 'GitFork')
      roots.open = false
      summaryValue(roots, () =>
        recipe.rootSite
          ? recipe.rootSite.slope +
            '° · ' +
            recipe.rootSite.props.length +
            ' ' +
            (recipe.rootSite.props.length === 1 ? 'prop' : 'props')
          : 'Flare ' + Number(recipe.flare.toFixed(2)),
      )
      field(roots, 'Root flare', 'flare')
      const standard = kind === 'tree' && supportsSurfaceRoots(recipe.species, recipe.habit)
      if (!recipe.rootSite && standard) field(roots, 'Surface roots', 'surfaceRoots')
      roots.insertAdjacentHTML(
        'beforeend',
        '<button id="siteLauncher">' +
          svg('Sprout') +
          'Root site<small>' +
          (recipe.rootSite ? 'Edit placement' : 'Props & slope') +
          '</small></button>',
      )
      $('siteLauncher').onclick = siteEditor.enter
      if (recipe.rootSite || standard) {
        roots.insertAdjacentHTML(
          'beforeend',
          '<div class="inspection"><button id="inspectRoots"></button></div>',
        )
        $('inspectRoots').onclick = () => inspectWood('roots')
      }
      barkButton()
    } else field(trunk, 'Root flare', 'flare')
    if (!sketch?.trunk) {
      const branch = section(root, 'Branches', 'GitFork')
      branch.open = false
      summaryValue(branch, () => recipe.branches + ' · ' + recipe.forks + ' forks')
      field(branch, 'Branches', 'branches', 1)
      field(branch, 'Forks per branch', 'forks', 1)
      field(branch, 'Crown start', 'start')
      field(branch, 'Spread', 'spread')
      field(branch, 'Upward growth', 'lift')
      field(branch, 'Twist', 'twist')
      field(branch, 'Irregularity', 'irregularity')
      field(branch, 'Tip radius', 'tipRadius', 0.001)
    }
    const leaves = section(root, 'Foliage', 'Leaf')
    leaves.open = false
    summaryValue(leaves, () => 'Density ' + Number(recipe.density.toFixed(2)))
    if (kind === 'tree')
      inspection(
        leaves,
        floweringShape(organShape(recipe)) || fruitShape(organShape(recipe)) || recipe.organ === 'cone'
          ? ['leaf', 'organ']
          : ['leaf'],
      )
    field(leaves, 'Density', 'density')
    if (recipe.leafOpacity != null) field(leaves, 'Leaf opacity', 'leafOpacity', 1, '%')
    field(leaves, 'Leaf scale', 'leafSize', 0.01)
    field(leaves, 'Droop', 'droop')
    if (!recipe.asset && !recipe.planes) {
      const custom = document.createElement('button')
      custom.id = 'customLeaves'
      custom.setAttribute('aria-haspopup', 'dialog')
      custom.innerHTML = svg('Leaf') + 'Custom leaves <span>Draw or import</span>'
      custom.onclick = openLeaves
      leaves.append(custom)
    }
    if (kind === 'tree') {
      heading(root, 'Growth and attachments')
      timeline = growthPanel(root, recipe, {
        begin: record,
        commit: flush,
        change(done, playback) {
          clearTimeout(pending)
          if (playback) {
            barkView = plantFocus = false
          }
          if (done) return rebuild(true)
          pending = setTimeout(() => rebuild(true), 110)
        },
      })
      const rebuildSoon = (done) => {
        clearTimeout(pending)
        if (done) return rebuild()
        pending = setTimeout(() => rebuild(), 110)
      }
      if (supportsDeadStubs(recipe))
        deadStubPanel(root, recipe, {
          begin: record,
          commit: flush,
          change: rebuildSoon,
        })
      epiphytePanel(root, recipe, {
        count: tree?.children[1].geometry.userData.epiphytes?.length,
        begin: record,
        commit: flush,
        change: rebuildSoon,
      })
    }
    root.append(reference)
  } else if (tab === 'mat') {
    heading(root, kind === 'tree' || kind === 'shrub' ? 'Wood' : 'Surface')
    if (recipe.asset === 'nature') {
      const surface = section(root, 'Surface', 'Leaf')
      surface.insertAdjacentHTML('beforeend', '<div class="tiles" data-kind="leaf"></div>')
      tint(surface, 'Base colour', 'leaf')
      tint(surface, 'Accent colour', 'tips')
      field(surface, 'Roughness', 'roughness')
      field(surface, 'Surface relief', 'veins')
      field(surface, 'Colour variation', 'variation')
      previews()
      return
    }
    if (kind === 'rock') {
      const stone = section(root, 'Stone surface', 'Layers2')
      stone.insertAdjacentHTML('beforeend', '<div class="tiles" data-kind="bark"></div>')
      tint(stone, 'Base colour', 'matrix')
      tint(stone, 'Mineral colour', 'mineral')
      field(stone, 'Grain frequency', 'grain')
      field(stone, 'Surface relief', 'relief')
      field(stone, 'Roughness', 'roughness')
      field(stone, 'Lichen', 'lichen')
      previews()
      return
    }
    if (card) {
      const foliage = section(
        root,
        kind === 'fern' && isPatchMesh(recipe)
          ? 'Fronds and LOD cards'
          : kind === 'crop' && isPatchMesh(recipe)
            ? 'Crop and LOD cards'
            : isPatchMesh(recipe)
              ? kind === 'grass'
                ? 'Blades and LOD cards'
                : 'Petals and LOD cards'
              : 'Cutout atlas',
        'Leaf',
      )
      foliage.insertAdjacentHTML('beforeend', '<div class="tiles" data-kind="leaf"></div>')
      tint(foliage, kind === 'grass' ? 'Blade colour' : 'Leaf colour', 'leaf')
      tint(
        foliage,
        kind === 'grass'
          ? 'Seed heads'
          : kind === 'crop'
            ? 'Produce colour'
            : kind === 'fern'
              ? 'New growth'
              : 'Flower colour',
        'tips',
      )
      field(foliage, 'Roughness', 'roughness')
      if (kind === 'fern') {
        field(foliage, 'Vein strength', 'veins')
        field(foliage, 'Blemishes', 'spots')
      }
      field(foliage, 'Variation', 'variation')
      previews()
      return
    }
    const wood = section(root, 'Bark', 'TreePine')
    summaryValue(wood, () => titleCase(recipe.barkType))
    wood.insertAdjacentHTML('beforeend', '<div class="tiles" data-kind="bark"></div>')
    wood.insertAdjacentHTML(
      'beforeend',
      '<div class="inspection"><button id="inspectBark"></button><button id="inspectFork"></button></div>',
    )
    barkButton()
    $('inspectBark').onclick = () => inspectWood('bark')
    $('inspectFork').onclick = () => inspectWood('join')
    materialDesigner(root, wood, recipe, {
      field,
      tint,
      commit: (patch) => {
        const scroll = $('scroll').scrollTop
        record()
        Object.assign(recipe, patch)
        if ('barkSource' in patch || 'leafSource' in patch) syncLibrary()
        inspector()
        $('scroll').scrollTop = scroll
        rebuild()
      },
    })
    heading(root, 'Output')
    const textures = section(root, 'Textures', 'Images')
    textures.open = false
    summaryValue(textures, () => recipe.resolution + ' px')
    choice(
      textures,
      'Resolution',
      recipe.resolution,
      options.resolution.map((v) => [v, v + ' × ' + v]),
      (v) => {
        record()
        recipe.resolution = v
        rebuild()
      },
    )
    previews()
  } else {
    heading(root, 'Mesh levels')
    if (!lodPanel(root)) return
    heading(root, 'Impostor')
    const updatePreview = (key) => {
      if (!atlas) return
      if (key) atlas.settings[key] = bake[key]
      const mesh = quad ?? chain?.children.at(-1)
      mesh?.updateImpostor?.(atlas.settings, diagnostic)
      renderer.shadowMap.needsUpdate = true
      invalidate()
    }
    impostorPanel(root, {
      bake,
      system: lod.system,
      debug: diagnostic,
      record,
      maxTextureSize: renderer.capabilities.maxTextureSize,
      refresh: inspector,
      change(key, value, needsBake, done) {
        bake[key] = value
        if (needsBake) recapture(done)
        else updatePreview(key)
        if (done) projects.remember()
      },
      setPreset(values) {
        record()
        if (lod.system !== values.system) delete lod.thresholds
        lod.system = values.system
        Object.assign(bake, impostorSettings(values))
        recapture()
        projects.remember()
        inspector()
      },
      setDebug(view) {
        diagnostic = view
        updatePreview()
        if (!atlasView) billboard()
      },
      async inspect() {
        if (!(await ready())) return
        const a = await ensureAtlas()
        if (!a) return
        try {
          inspectAtlas(renderer, a, filename())
        } catch (error) {
          notify(error.message)
        }
      },
      preview() {
        return selectPreview('impostor', true)
      },
    })
  }
}
for (const id of ['shape', 'mat', 'imp', 'scene'])
  $(id + 'Tab').onclick = () => {
    flush()
    if (siteEditor?.editing) siteEditor.close()
    tab = id
    inspector()
    $('scroll').scrollTop = 0
  }
$('zoom').onclose = () => {
  $('mapView').replaceChildren()
  $('mapDownload').onclick = null
}
$('closeZoom').onclick = () => $('zoom').close()
for (const btn of document.querySelectorAll('[data-env]'))
  btn.onclick = () => {
    const mode = btn.dataset.env
    $('stage').dataset.env = mode
    for (const b of document.querySelectorAll('button[data-env]'))
      b.classList.toggle('active', btn === b)
    relight()
  }
function lightFields(target, source = light) {
  for (const [key, title, unit, min, max, step] of [
    ['angle', 'Sun direction', '°', -180, 180, 1],
    ['elevation', 'Elevation', '°', 5, 90, 1],
    ['power', 'Intensity', '', 0, 7, 0.1],
    ['sky', 'Sky light', '', 0, 4, 0.1],
  ])
    field(target, title, key, step, unit, source, [min, max])
  if (source === light) {
    field(target, 'Ground bounce', 'bounce', 0.05, '×', source, [0, 2])
    field(target, 'Rim light', 'rimPower', 0.05, '', source, [0, 3])
  }
}
lightFields($('lightPanel'))
function toggle(id, fn) {
  $(id).onclick = () => {
    fn($(id).classList.toggle('lit'))
    invalidate()
  }
}
toggle('wind', (on) => {
  if (on && plantFocus) resetView()
  wind = on
  renderer.shadowMap.needsUpdate = true
  if (!on && tree) (woods.forest ?? tree).updateWind(0, 0)
})
document.addEventListener('themechange', () => {
  if (document.documentElement.dataset.theme !== 'christmas') {
    festiveLights.release()
    $('treeLights').hidden = true
    $('stage').removeAttribute('data-lit')
  }
  invalidate()
})
toggle('spin', (on) => (controls.autoRotate = on))
toggle('grid', (on) => (ground.grid.visible = on))
toggle('scaleFigure', (on) => {
  scaleFigure.setVisible(on)
  if (!tree) return
  scaleFigure.place(tree)
  if (fitOnResize && scaleMenu.value === '0' && !pair.active && !woods.active) resetView()
})
toggle('wire', (on) => {
  if (tree) for (const child of tree.children) child.material.wireframe = on
})
$('frame').onclick = fitModel
$('full').onclick = () => {
  main.classList.toggle('clean')
  if (!woods.active && fitOnResize)
    requestAnimationFrame(barkView ? focusBark : plantFocus ? focusPlant : () => resetView())
}
setupExportMenu()
for (const [id, menu] of [
  ['perspective', 'viewMenu'],
  ['light', 'lightPanel'],
  ['showTrees', 'library'],
  ['showControls', 'inspector'],
]) {
  const btn = $(id),
    target = $(menu),
    side = target.matches('aside')
  const close = () => {
    if (side) target.classList.remove('open')
    else target.hidden = true
  }
  btn.onclick = () => {
    if (id === 'light' && path.active) {
      $('sceneTab').click()
      if (window.innerWidth <= 880) $('inspector').classList.add('open')
      return
    }
    if (id === 'light') {
      target.querySelectorAll('.field').forEach((field) => field.remove())
      lightFields(target)
    }
    if (side) {
      main.classList.remove('clean')
      target.classList.toggle('open')
    } else target.hidden = !target.hidden
  }
  document.addEventListener('pointerdown', (e) => {
    if (!target.contains(e.target) && !btn.contains(e.target)) close()
  })
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close()
  })
}
for (const [name, dir] of [
  ['Perspective'],
  ['Inspect bark'],
  ['Front', [0, 0, 1]],
  ['Right', [1, 0, 0]],
  ['Above', [0, 1, 0.001]],
]) {
  const btn = document.createElement('button')
  btn.textContent = name
  btn.onclick = () => {
    if (name === 'Inspect bark') {
      barkView = 'bark'
      focusBark()
    } else resetView()
    $('viewMenu').hidden = true
    if (dir && tree) {
      fitOnResize = false
      const distance = controls.getDistance()
      camera.position.copy(controls.target).addScaledVector(new T.Vector3(...dir).normalize(), distance)
      controls.update()
      $('perspective').querySelector('span').textContent = name
    }
  }
  $('viewMenu').append(btn)
}
const grassEditor = grassDesigner()
function openGrass(input = {}) {
  return grassEditor.open(
    input,
    woods.active && woods.scene ? (settings) => woods.setGround(settings) : null,
  )
}
$('projectGrass').onclick = $('grassTiles').onclick = () => {
  $('projects').close()
  openGrass()
}
const woods = forestController({
  openGrass,
  camera,
  controls,
  renderer,
  setTags: library.setTags,
  syncLibrary,
  busy,
  notify,
  redraw: invalidate,
  onBuilt: () => projects.remember(),
  filters: library.forestFilters,
})
let specimenBeforeScene
designer = sceneDesigner({
  renderer,
  camera,
  controls,
  invalidate,
  notify,
  historyChanged: history,
  editRecipe(value) {
    specimenBeforeScene = { ...snapshotEdit(), undo: undo.splice(0), redo: redo.splice(0) }
    meshMode(true)
    main.classList.remove('clean')
    $('inspector').classList.remove('isClosed')
    $('inspector').classList.add('open')
    apply(value, false)
    resetView()
  },
  async restoreRecipe() {
    const previous = specimenBeforeScene
    if (!previous) return
    specimenBeforeScene = null
    undo.splice(0, undo.length, ...previous.undo)
    redo.splice(0, redo.length, ...previous.redo)
    loadSettings(previous.settings)
    apply(previous.recipe, false)
    await ready()
  },
})
async function enterScene(file) {
  if (designer.editing) {
    await designer.finish()
    if (!file) return
  }
  if (!designer.active) {
    if (!(await ready())) return
    if (siteEditor.editing) siteEditor.close()
    meshMode(true)
    timeline?.pause()
    restMotion(['spin', 'wind'])
    $('lightPanel').hidden = $('viewMenu').hidden = true
    closeExportMenu()
  }
  await designer.enter(file)
}
$('sceneDesigner').onclick = () => enterScene()
$('sceneApplyRecipe').onclick = async () => {
  if (await ready()) await designer.finish(recipe)
}
$('sceneCancelRecipe').onclick = () => designer.finish()
async function enterForest(file, initialSeed, initialCount) {
  if (designer.editing) await designer.finish()
  if (!(await ready())) return
  meshMode(true)
  if (barkView || plantFocus) resetView()
  restMotion(['spin', 'wind'])
  $('lightPanel').hidden = $('viewMenu').hidden = true
  woods.enter(file, initialSeed, initialCount, recipe.shader)
}
$('forest').onclick = () => {
  $('preferences').close()
  if (!woods.active) return enterForest()
}
const filename = () =>
  designer.active
    ? 'scene'
    : woods.active
      ? woods.name
      : recipe.species.toLowerCase().replaceAll(' ', '-') + '-' + recipe.seed
function loadSettings(value) {
  delete lod.thresholds
  Object.assign(lod, meshSettings(value))
  Object.assign(bake, impostorSettings(value))
  $('bill').disabled = $('atlas').disabled = lod.system === 'none'
}
function snapshot() {
  return designer.active
    ? designer.project()
    : woods.active
      ? woods.project()
      : plantProject({ ...recipe }, settings())
}
async function openProject(project) {
  pencil?.done()
  if (project.kind === 'treegen-scene') return enterScene(project)
  if (project.kind === 'treegen-forest') return enterForest(project)
  if (designer.editing) await designer.finish()
  record()
  diagnostic = 'lit'
  loadSettings(project.lod)
  apply(project, false)
  await current
}
const projects = projectsPanel({
  snapshot,
  open: openProject,
  notify,
  pause: () => timeline?.pause(),
  canRemember: () => !designer.editing && !designer.active,
})
$('save').onclick = () => {
  timeline?.pause()
  const project = snapshot()
  if (!project) return
  const json = designer.active ? JSON.stringify(packScene(project)) : JSON.stringify(project, null, 2)
  if (designer.active && new Blob([json]).size > sceneByteLimit)
    return notify('Scene exceeds 32 MiB. Reduce embedded meshes before saving.', true)
  download(json, filename() + '.json')
  if (project.kind === 'treegen-plant' && !designer.editing)
    rememberTree(project).catch(() =>
      notify('File downloaded. Saved Trees is unavailable in this browser.'),
    )
}
$('open').onclick = () => $('file').click()
$('file').onchange = async (e) => {
  try {
    const file = e.target.files[0]
    if (!file) return
    if (file.size > sceneByteLimit) throw Error('Choose a scene project up to 32 MiB.')
    const data = JSON.parse(await file.text())
    if (
      file.size > maxProjectFileSize &&
      data?.kind !== 'treegen-scene' &&
      !(data?.kind === 'treegen-plant' && data.paint)
    )
      throw Error('Choose a plant or forest recipe up to 3 MiB.')
    await openProject(readProject(data))
  } catch (error) {
    notify(error instanceof SyntaxError ? 'Choose a valid TreeGen JSON file.' : error.message)
  } finally {
    e.target.value = ''
  }
}
siteEditor = rootEditor({
  scene,
  ground,
  camera,
  renderer,
  controls,
  getRecipe: () => recipe,
  getTree: () => tree,
  ready,
  notify,
  begin: record,
  canView: () => !designer.active && !woods.active && !pair.active && !path.active && !quad && !chain,
  redraw: inspector,
  invalidate,
  filename,
  open() {
    meshMode()
    tab = 'shape'
    main.classList.remove('clean')
    $('inspector').classList.add('open')
    inspector()
    $('scroll').scrollTop = 0
  },
  focus() {
    barkView = 'roots'
    focusBark()
  },
  leave() {
    flush()
    inspector()
    $('scroll').scrollTop = 0
    if (barkView === 'roots') resetView()
    showMesh()
  },
  update(site, complete) {
    recipe = { ...recipe }
    if (site) recipe.rootSite = site
    else delete recipe.rootSite
    clearTimeout(pending)
    if (complete) rebuild()
    else pending = setTimeout(() => rebuild(), 85)
  },
})
let resumeSpin, resumeWind
pencil = branchEditor({
  camera,
  controls,
  canvas: renderer.domElement,
  model: () => tree,
  ready,
  notify,
  invalidate() {
    renderer.shadowMap.needsUpdate = true
    invalidate()
  },
  enter() {
    if (siteEditor.editing) siteEditor.close()
    meshMode()
    if (barkView || plantFocus) resetView(0)
    resumeSpin = controls.autoRotate
    resumeWind = wind
    if (resumeSpin) $('spin').click()
    if (resumeWind) $('wind').click()
    $('workspaceMenu').hidden = $('lightPanel').hidden = $('viewMenu').hidden = true
    fitOnResize = false
  },
  exit() {
    // Drawing commits replace the recipe. Rebind sliders to that new object.
    inspector()
    showMesh()
    if (resumeSpin) $('spin').click()
    if (resumeWind && !$('wind').disabled) $('wind').click()
    stats()
    renderer.shadowMap.needsUpdate = true
    invalidate()
  },
  commit(branchSketch) {
    const next = rules({ ...recipe, branchSketch })
    record()
    recipe = next
    rebuild()
  },
})
painter = paintEditor({
  renderer,
  camera,
  controls,
  ready,
  notify,
  invalidate,
  model: () => tree,
  enter() {
    if (siteEditor.editing) siteEditor.close()
    meshMode(true)
    if (barkView || plantFocus) resetView(0)
    restMotion(['spin', 'wind', 'wire'])
    $('workspaceMenu').hidden = $('lightPanel').hidden = $('viewMenu').hidden = true
    fitOnResize = false
  },
  exit(paint, changed) {
    if (changed) {
      record()
      recipe = { ...recipe }
      if (paint) recipe.paint = paint
      else delete recipe.paint
      tree.syncRecipe(recipe)
      $('paintMesh').classList.toggle('lit', !!paint)
      projects.remember()
      inspector()
      if (tab === 'mat') previews()
    }
    wakeMotion()
    showMesh()
    invalidate()
  },
})
let shaderWindow
async function openShader() {
  pencil.done()
  if (!(await ready()) || document.body.inert || document.querySelector('dialog[open]')) return
  if (woods.active) return notify('Open a single model to edit a shader, then return to Forest.')
  shaderWindow = shaderEditor(tree, {
    apply: (shader) => changeRecipe({ ...recipe, shader }),
    close: () => {
      shaderWindow = null
    },
  })
}
$('styleGraph').onclick = $('shaderWorkspace').onclick = openShader
const exportRig = rigPanel(notify)
$('rig').onclick = async () => {
  closeExportMenu()
  if (!(await ready()) || document.body.inert || woods.active) return
  if (isRigid(tree.recipe)) return notify('Choose a tree or flexible plant for a skeleton')
  exportRig(tree, lod, filename())
}
const exportRoblox = robloxPanel(notify)
const openSprites = spritePanel(renderer, scene, notify)
$('sprites').onclick = async () => {
  closeExportMenu()
  if (!(await ready()) || document.body.inert || woods.active || document.querySelector('dialog[open]'))
    return
  timeline?.pause()
  openSprites(tree, filename(), { camera, wind, windSettings, effects: effects.snapshot() })
}
async function openLeaves() {
  if (!(await ready()) || document.querySelector('dialog[open]') || woods.active) return
  if (!tree.children[1].geometry.leafFrames?.length) return notify('Choose a tree or shrub with foliage')
  timeline?.pause()
  customLeaves(tree, settings(), filename())
}
$('roblox').onclick = async () => {
  closeExportMenu()
  if (!(await ready()) || document.body.inert || woods.active) return
  exportRoblox(tree, lod.profile, filename())
}
const modelFormats = ['glb', 'shaderWind', 'gltf', 'obj', 'objFile', 'ptt', ...meshFormats]
for (const action of [
  ...modelFormats,
  'shaderGraph',
  'leafTransforms',
  'engine',
  'nanite',
  'bundle',
  'atlas',
  'maps',
  'snap',
])
  $(action).onclick = async () => {
    closeExportMenu()
    if (!(await ready()) || document.body.inert || (woods.active && (action !== 'snap' || !woods.scene)))
      return
    if (action === 'snap' && path.active && dirty) {
      notify('Wait for a full sample from this view.')
      return
    }
    document.body.inert = true
    try {
      const name = filename()
      if (action === 'shaderGraph') download(graphArchive(tree.recipe.shader), name + '-shader.zip')
      else if (action === 'engine')
        download(enginePack(tree, settings(), windSettings), name + '.treegen')
      else if (action === 'leafTransforms')
        download(JSON.stringify(leafDocument(tree, settings())), name + '-leaves.json')
      else if (action === 'nanite') {
        download(
          enginePack(tree, { ...settings(), nanite: true }, windSettings),
          name + '-nanite.treegen',
        )
        notify('Import with the TreeGen plugin in Unreal to build the Nanite asset.')
      } else if (modelFormats.includes(action)) {
        const collision = createTreeColliders(tree, lod.collision)
        const base = planTreeLODs(tree, lod).levels[0]
        const model = base.factor === 1 ? tree : createMeshLOD(tree, base.factor)
        try {
          if (action === 'obj') download(await obj(model, collision), name + '-obj.zip')
          else if (action === 'objFile') download(objMesh(model), name + '.obj')
          else if (action === 'ptt')
            download(
              ptt(model, lod.profile === 'full' ? (tree.recipe.detail ?? 'balanced') : lod.profile),
              name + '.ptt',
            )
          else if (meshFormats.includes(action))
            download(await meshFile(model, action), name + '.' + action)
          else if (action === 'shaderWind')
            download(await shaderBundle(model, windSettings), name + '-shader-wind.zip')
          else download(await glb(model, action === 'glb', collision), name + '.' + action)
        } finally {
          if (model !== tree) model.dispose()
        }
      } else if (action === 'bundle') {
        const a = lod.system === 'none' ? null : await ensureAtlas()
        if (lod.system !== 'none' && !a) return
        const files = await lodBundle(renderer, tree, a, settings(), (i, n) =>
          notify('Exporting mesh ' + i + ' / ' + n + '…', true),
        )
        download(files, name + '-lod.zip')
        notify('LOD bundle exported')
      } else if (action === 'atlas') {
        const a = await ensureAtlas()
        if (!a) return
        download(await atlasFiles(renderer, a, recipe), name + '-atlas.zip')
      } else if (action === 'maps') download(await textures(tree), name + '-maps.zip')
      else {
        if (atlasView && lod.system !== 'none' && !(await ensureAtlas())) return
        if (path.active) path.snapshot()
        else if (woods.active) woods.render(performance.now() * 0.001, wind ? windSettings.strength : 0)
        else if (pair.active) pair.render(tree, light, reference, pairSpan)
        else {
          if (effects.active) {
            renderer.shadowMap.needsUpdate = true
            invalidate()
          }
          renderSpecimen()
        }
        download(await png(renderer.domElement), name + '.png')
      }
    } catch (error) {
      notify('Export failed. ' + error.message)
    } finally {
      document.body.inert = false
    }
  }
document.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return
  if ((e.ctrlKey || e.metaKey) && ['s', 'o'].includes(e.key.toLowerCase())) {
    e.preventDefault()
    $(e.key.toLowerCase() === 's' ? 'save' : 'open').click()
    return
  }
  if (designer.active) {
    if (!e.defaultPrevented) designer.key(e)
    return
  }
  if (e.key === 'Escape' && pair.active) exitComparison()
  if (e.target.matches('input,select')) return
  if (e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey) fitModel()
  if (!woods.active && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault()
    $(e.shiftKey ? 'redo' : 'undo').click()
  }
  if (e.key.toLowerCase() === 'h' && !e.ctrlKey && !e.metaKey) {
    e.preventDefault()
    $('full').click()
  }
})
function resize() {
  const w = host.clientWidth,
    h = host.clientHeight
  if (!w || !h) return
  const ratio = Math.min(devicePixelRatio, 2)
  if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio)
  renderer.setSize(w, h, false)
  const changed = camera.aspect !== w / h
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  if (changed && woods.active) woods.resize()
  // Only reframe an untouched overview. Preserve manual zoom and inspection views.
  if (
    changed &&
    tree &&
    fitOnResize &&
    !woods.active &&
    !designer.active &&
    !barkView &&
    !plantFocus &&
    !timeline?.playing &&
    !controls.autoRotate
  ) {
    overview(camera.aspect)
    controls.update()
    rememberView('model')
  }
  invalidate()
}
new ResizeObserver(resize).observe(host)
controls.addEventListener('change', () => {
  invalidate()
  if (designer.active) return
  if (woods.active) return woods.orbitChanged()
  if (!fitOnResize && reference && Math.abs(controls.getDistance() - reference.distance) > 1e-6)
    scaleMenu.value = 'custom'
})
controls.addEventListener('start', () => {
  if (designer.active) return
  if (scaleMenu.value === '0') scaleMenu.value = 'custom'
  if (woods.active) return
  fitOnResize = false
  $('perspective').querySelector('span').textContent = 'Perspective'
})
const selected = resolveSpecies(params.get('species'))
const collectionKey = params.get('collection')
const initialPlanes = Object.hasOwn(cardLayouts, params.get('planes')) ? params.get('planes') : undefined
if (['mobile', 'game'].includes(params.get('profile'))) lod.profile = params.get('profile')
const initial = library.items
const preferred = selected || (collectionKey === 'global' ? 'Ginkgo' : null)
const initialItem = initial.find((item) => item.name === preferred) ?? initial[0]
const requestedSeed = params.get('seed')
recipe = rules({
  species: initialItem?.name,
  ...presetOpacity(initialItem?.name),
  shader: Object.hasOwn(shaderPresets, params.get('shader')) ? params.get('shader') : undefined,
  growth: growthFromURL(params),
  epiphytes: epiphytesFromURL(params),
  deadStubs: deadStubsFromURL(params),
  ...variantRecipe(initialItem, $('plantVariant').value),
  ...(params.get('view') !== 'forest' && /^\d{1,6}$/.test(requestedSeed)
    ? { seed: Number(requestedSeed) }
    : {}),
  planes: initialPlanes,
  detail: options.detail.includes(params.get('detail'))
    ? params.get('detail')
    : specimenDetail(initialItem?.name),
})
if (recipe.species === 'Monterey Cypress' && params.has('exposure')) {
  const value = Number(params.get('exposure'))
  if (Number.isFinite(value)) recipe = rules({ ...recipe, coastalExposure: value })
}
if (params.get('view') === 'path') tab = 'scene'
if (params.get('view') === 'lod') tab = 'imp'
if (
  params.get('focus') === 'flower' &&
  assetKind[recipe.species] === 'flower' &&
  lod.profile === 'full'
) {
  recipe.detail = 'closeup'
  plantFocus = 'bloom'
}
if (params.get('focus') === 'frond' && assetKind[recipe.species] === 'fern' && lod.profile === 'full') {
  recipe.detail = 'closeup'
  plantFocus = 'frond'
}
if (assetKind[recipe.species] === 'tree' && lod.profile === 'full' && !startOnBark) {
  const focus = params.get('focus')
  if (
    focus === 'foliage' ||
    (focus === 'bloom' && floweringShape(organShape(recipe))) ||
    (focus === 'fruit' && fruitShape(organShape(recipe)))
  ) {
    recipe.detail = 'closeup'
    plantFocus = focus === 'foliage' ? 'leaf' : 'organ'
  }
}
if (startOnBark && !recipe.planes && !recipe.asset) {
  tab = 'mat'
  barkView = params.get('view')
  recipe = rules({ ...recipe, detail: 'closeup', barkResolution: 1024 })
}
if (
  params.get('view') === 'roots' &&
  assetKind[recipe.species] === 'tree' &&
  supportsSurfaceRoots(recipe.species, recipe.habit)
) {
  barkView = 'roots'
  const value = params.get('surfaceRoots')
  recipe = rules({ ...recipe, surfaceRoots: value?.trim() && Number.isFinite(+value) ? +value : 0.8 })
}
resize()
rebuild(true)
syncLibrary()
inspector()
history()
// Restrict the viewport for one draw only. Exports, impostor capture and
// path tracing always see the entire specimen and its original buffers.
function renderSpecimen() {
  const model = quad ?? chain?.children[chain.currentLevel] ?? preview ?? tree
  const [wood, crown] = tree.children
  if (siteEditor.isolate || (pencil.active && (pencil.blank || pencil.wood))) {
    const previousWood = wood.visible,
      previousCrown = crown.visible,
      contact = ground.contact.visible
    const { start, count } = wood.geometry.drawRange
    try {
      crown.visible = false
      const roots = wood.geometry.userData.rootSite
      if (siteEditor.isolate && roots && !['knees', 'aerial'].includes(roots.type))
        wood.geometry.setDrawRange(0, roots.indexCount)
      if (pencil.blank) ground.contact.visible = wood.visible = false
      return drawMesh(scene, camera, tree)
    } finally {
      wood.geometry.setDrawRange(start, count)
      wood.visible = previousWood
      crown.visible = previousCrown
      ground.contact.visible = contact
    }
  }
  const g = crown.geometry
  const range =
    plantFocus &&
    isolate &&
    !path.active &&
    !chain &&
    !preview &&
    !quad &&
    g.userData[plantFocus + 'Range']
  if (!range) return drawMesh(scene, camera, model)
  const { start, count } = g.drawRange,
    visible = wood.visible
  try {
    wood.visible = false
    g.setDrawRange(...range)
    drawMesh(scene, camera, model)
  } finally {
    g.setDrawRange(start, count)
    wood.visible = visible
  }
}
const lastAxisRotation = new T.Quaternion(0, 0, 0, 0)
function effectsAvailable() {
  return (
    !!tree &&
    !pencil?.active &&
    !painter?.active &&
    !path.active &&
    !woods.active &&
    !pair.active &&
    (!(quad || chain) || diagnostic === 'lit')
  )
}
// Christmas lights only dress a whole conifer in the ordinary mesh view.
function lightsAvailable() {
  return (
    document.documentElement.dataset.theme === 'christmas' &&
    effectsAvailable() &&
    isLitSpecies(tree.recipe.species) &&
    !quad &&
    !chain &&
    !plantFocus &&
    !barkView &&
    !siteEditor?.isolate
  )
}
function drawFestive() {
  const available = lightsAvailable()
  const on = available && themes.treeLights.on
  if ($('treeLights').hidden === available) $('treeLights').hidden = !available
  if ($('stage').hasAttribute('data-lit') !== on) $('stage').toggleAttribute('data-lit', on)
  if (!on) return renderSpecimen()
  Object.assign(festiveLights.options, themes.treeLights)
  if (effects.paused) festiveLights.options.twinkle = false
  return festiveLights.draw(tree, preview ?? tree, renderSpecimen)
}
function render(t, delta) {
  if (designer.active) {
    const moving = controls.enabled && controls.update(delta)
    if (dirty || designer.animating) {
      dirty = false
      designer.render(delta)
    }
    return moving || designer.animating
  }
  siteEditor?.draw()
  if (controls.enabled) {
    const damping = controls.dampingFactor
    if (controls.enableDamping) controls.dampingFactor = 1 - (1 - damping) ** (Math.min(delta, 0.1) * 60)
    try {
      controls.update(delta)
    } finally {
      controls.dampingFactor = damping
    }
  } else if (woods.active) woods.update(t)
  const windActive = !!(tree && wind && !quad)
  if (windActive) {
    const target = woods.forest ?? tree
    target.updateWind(t * 0.001, windSettings.strength, windSettings)
    renderer.shadowMap.needsUpdate = true
    dirty = true
  }
  const effectsActive = effects.tick(t, effectsAvailable())
  if (dirty && tree) {
    if (chain && chain.currentLevel !== chain.update(camera)) {
      renderer.shadowMap.needsUpdate = true
      stats()
    }
    if (path.active) path.invalidate()
    if (woods.active) woods.render(t * 0.001, wind ? windSettings.strength : 0)
    else if (pair.active) pair.render(tree, light, reference, pairSpan)
    else if (path.active) renderSpecimen()
    else
      effects.draw(
        tree,
        quad ?? chain?.children[chain.currentLevel] ?? preview ?? tree,
        drawFestive,
        plantFocus || barkView,
      )
    if (painter?.active) painter.rendered()
    if (!lastAxisRotation.equals(camera.quaternion)) {
      lastAxisRotation.copy(camera.quaternion)
      $('gizmo').innerHTML = axes(camera)
    }
    dirty = false
  }
  if (path.active && $('busy').hidden) path.frame()
  return (
    (controls.enabled && controls.autoRotate) ||
    (windActive && windSettings.strength !== 0 && windSettings.speed !== 0) ||
    effectsActive ||
    path.running ||
    (woods.active && woods.moving)
  )
}
invalidate()
if (params.get('view') === 'grass' && !location.hash) openGrass()
if (params.get('view') === 'effects' && !location.hash) $('effects').click()
if (params.get('view') === 'rig' && !location.hash) $('rig').click()
if (params.get('view') === 'sprites' && !location.hash) $('sprites').click()
if (params.get('view') === 'roblox' && !location.hash) $('roblox').click()
if (params.get('view') === 'leaves' && !location.hash) openLeaves()
async function openLinkedProject() {
  try {
    const project = linkedProject(location.hash)
    if (project) await openProject(project)
    else if (params.get('view') === 'forest')
      await enterForest(null, params.get('seed'), params.get('count'))
    else if (params.get('view') === 'scene') await enterScene()
  } catch {
    notify('Could not open this project link. Try the saved JSON file.')
  }
}
openLinkedProject()
window.addEventListener('hashchange', openLinkedProject)

function studioState() {
  const grass = grassEditor.state()
  return {
    grass,
    view: grass
      ? 'grass'
      : woods.active
        ? 'forest'
        : path.active
          ? 'path'
          : pair.active
            ? 'compare'
            : atlasView || 'mesh',
    impostor: settings(),
    forest: woods.active ? woods.project()?.config : null,
    model: { ...recipe },
    variants: assetVariants[assetKind[recipe.species]],
    wind: { enabled: wind, ...windSettings },
    busy: !$('busy').hidden || !!baking,
    theme: themes.state().selected,
  }
}
async function modelAction({ signal }, run) {
  if (document.querySelector('dialog[open]') || woods.active || pair.active || path.active)
    throw Error('Return to the individual model editor first')
  if (!(await ready())) throw Error('Model changed. Retry after generation finishes')
  signal?.throwIfAborted()
  await run()
  return studioState()
}
async function changeRecipe(next) {
  const expected = rules(next)
  apply(expected)
  const job = current
  await job
  if (
    job !== current ||
    !Object.keys(expected).every((k) => JSON.stringify(expected[k]) === JSON.stringify(recipe[k]))
  )
    throw Error('Model build failed or was superseded')
}
connectStudio({
  themes,
  getShader: () =>
    shaderWindow
      ? { draft: true, shader: shaderWindow.read() }
      : { draft: false, shader: woods.active ? woods.project()?.config.shader : recipe.shader },
  setShader: (shader, opts) =>
    shaderWindow
      ? shaderWindow.set(shader)
      : modelAction(opts, () => changeRecipe({ ...recipe, shader })),
  state: studioState,
  select: ({ name }, seed, opts) =>
    modelAction(opts, () =>
      changeRecipe({
        species: name,
        shader: recipe.shader,
        ...presetOpacity(name),
        detail: specimenDetail(name),
        ...(seed !== undefined && { seed }),
      }),
    ),
  edit: ({ variant, ...settings }, opts) =>
    modelAction(opts, () => {
      const item = assetCatalog.find((x) => x.name === recipe.species)
      if (variant !== undefined && !item.variants.includes(variant))
        throw RangeError('Unknown variant for this model')
      const patch = { ...settings, ...variantRecipe(item, variant) }
      if (patch.rootSite) {
        const { enabled = true, ...config } = patch.rootSite
        if (typeof enabled !== 'boolean' || !canPlant({ ...recipe, ...patch }))
          throw RangeError('Choose an upright tree or shrub for the root site')
        patch.rootSite = enabled ? { ...recipe.rootSite, ...config } : false
      }
      if (patch.deadStubs && !supportsDeadStubs(recipe))
        throw RangeError('Select a generated tree with woody branches for dead stubs')
      const next = rules({ ...recipe, ...patch })
      if (!Object.keys(patch).length) throw Error('Specify at least one model change')
      for (const key of Object.keys(patch))
        if (
          key !== 'growth' &&
          key !== 'epiphytes' &&
          key !== 'deadStubs' &&
          key !== 'rootSite' &&
          String(next[key]).toLowerCase() !== String(patch[key]).toLowerCase()
        )
          throw RangeError('Unsupported value for ' + key)
      return changeRecipe(next)
    }),
  project: () => {
    if (grassEditor.state()) return { ground: grassEditor.state().settings }
    const project = snapshot()
    if (!project) throw Error('Wait for the forest to finish building')
    return { project, url: projectURL(project, true) }
  },
  forest: async ({ kind, search, preset = 'mobile', ...config }, { signal }) => {
    if (document.querySelector('dialog[open]') || woods.active) throw Error('Return to mesh view first')
    const species = kind || search ? findAssets({ kind, search }).map((x) => x.name) : [recipe.species]
    const file = readProject({
      kind: 'treegen-forest',
      version: 1,
      tags: [],
      plantKind: kind,
      species,
      config: { ...config, shader: recipe.shader },
      preset,
    })
    signal?.throwIfAborted()
    await enterForest(file)
    return { building: woods.active, matching: species.length, config: file.config }
  },
  lod: (patch, opts) =>
    modelAction(opts, () => {
      const next = readProject(
        plantProject(recipe, { ...settings(), ...patch, thresholds: undefined }),
      ).lod
      record()
      loadSettings(next)
      meshMode()
      showMesh()
      history()
      inspector()
      projects.remember()
    }),
  history: ({ action }, opts) =>
    modelAction(opts, async () => {
      if ($(action).disabled) throw Error('Nothing to ' + action)
      $(action).click()
      await current
    }),
  exportModel: (format) => {
    if (format === 'tileGLB' || format === 'tileMaps') {
      if (!grassEditor.state()) throw Error('Open a grass tile first')
      document.querySelector(format === 'tileGLB' ? '.grassModel' : '.grassPack').focus()
      return { format, awaitingUser: true }
    }
    if (document.querySelector('dialog[open]') || !$('busy').hidden || baking)
      throw Error('Wait until the editor is ready')
    const target = $(format)
    if (
      (woods.active && !['forestBuffers', 'forestGLB', 'snap'].includes(format)) ||
      (!woods.active && ['forestBuffers', 'forestGLB'].includes(format)) ||
      target.disabled
    )
      throw Error('Export unavailable in this view')
    if ($('exportMenu').hidden) $('export').click()
    if (target.closest('#exportMisc')) $('exportMisc').open = true
    target.focus()
    target.scrollIntoView({ block: 'nearest' })
    notify('Select ' + target.textContent.trim() + ' in Export to continue.')
    return { format, awaitingUser: true }
  },
  impostor: (patch, opts) =>
    modelAction(opts, async () => {
      const next = readProject(plantProject(recipe, { ...settings(), ...patch })).lod
      const info = atlasInfo(next)
      if (info.peakBytes > 256 * 1048576) throw RangeError('Reduce grid, tile size or supersampling')
      record()
      stopBake()
      clearCapture()
      loadSettings(next)
      history()
      inspector()
      await billboard()
      if (!quad) throw Error(captureError || 'Capture was cancelled')
      projects.remember()
      return studioState()
    }),
  preview: (view, opts) => {
    if (view === 'mesh' && grassEditor.state()) $('grassStudio').close()
    if (view === 'mesh' && (woods.active || path.active || pair.active)) {
      $('mesh').click()
      return studioState()
    }
    return modelAction(opts, async () => {
      if (view === 'mesh') {
        meshMode()
        showMesh()
      } else {
        if (lod.system === 'none') throw Error('Choose an impostor method first')
        await billboard()
        if (!quad) throw Error('Impostor capture failed or cancelled')
      }
    })
  },
  wind: ({ enabled = true, ...settings }, opts) =>
    modelAction(opts, () => {
      if (isRigid(recipe)) throw Error('Select a flexible model first')
      if (!!atlasView && enabled) {
        meshMode()
        showMesh()
      }
      Object.assign(windSettings, settings)
      if (wind !== enabled) $('wind').click()
      // A zero speed or strength can put an enabled preview to sleep.
      else if (enabled) invalidate()
      if (tab === 'scene') inspector()
    }),
  groundControls,
  grass: ({ applyToForest = false, ...input }) => {
    if (!applyToForest) return openGrass(input)
    if (!woods.active || !woods.scene || !$('busy').hidden) throw Error('Generate a forest first')
    const settings = groundSettings({
      ...(!input.preset ? (grassEditor.state()?.settings ?? woods.project()?.ground) : {}),
      ...input,
    })
    woods.setGround(settings)
    if (grassEditor.state()) $('grassStudio').close()
    return { applied: true, settings }
  },
})

connectEngine(async (nanite) => {
  if (!(await ready()) || woods.active || grassEditor.state() || document.body.inert)
    throw Error('Open a single model and wait for generation to finish')
  return enginePack(tree, { ...settings(), nanite }, windSettings)
})
if (params.get('view') === 'webmcp' && !location.hash) $('openTools').click()
if (params.get('view') === 'shader' && !location.hash) openShader()
if (params.get('view') === 'draw' && !location.hash) pencil.start(params.has('ground'))
if (params.get('view') === 'paint' && !location.hash) painter.start()
if (params.get('view') === 'settings' && !location.hash) $('openSettings').click()
