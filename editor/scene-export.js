import { strToU8, zipSync } from 'fflate'
import { download } from './export.js'
import { svg } from './icons.js'
import { readScene, sceneByteLimit } from './scene-document.js'
import { sceneGLB, scenePrototypes } from './scene-export-glb.js'
import { makeManifest } from './engines/manifest.js'
import { godot } from './engines/godot.js'
import { sceneFolders, unity, unreal } from './engines/game.js'
import { readTargets } from './scene-export-player.js'
import playerSource from './scene-export-player.js?raw'

const page = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>TreeGen Scene</title>
  <style>
    body { margin: 0; background: #202428; color: #eee; font: 14px system-ui, sans-serif }
    canvas { display: block }
    #status { position: fixed; inset: 12px auto auto 12px; background: #202428; padding: 10px }
  </style>
  <script type="importmap">
    {"imports":{
      "three":"https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js",
      "three/addons/":"https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/"
    }}
  </script>
</head>
<body>
  <div role="status" id="status">Loading scene…</div>
  <script type="module">
    const status = document.querySelector('#status')
    function report(error) {
      status.hidden = false
      status.textContent = 'Player error: ' + error.message + '. See README.txt for launch instructions.'
    }
    try {
      const {default: play} = await import('./player.js')
      const {default: createRuntime} = await import('./runtime.js')
      const {attachTreeWind} = await import('./wind.js')
      const {windFields} = await import('./zones.js')
      const {terrainPass} = await import('./lighting.js')
      const {grassPlayer} = await import('./grass.js')
      const {foliageMips} = await import('./mips.js')
      await play(createRuntime, report, {
        attachTreeWind, windFields, terrainPass, grassPlayer: () => grassPlayer(foliageMips),
      })
      status.hidden = true
    } catch (error) {
      report(error)
    }
  </script>
</body>
</html>
`

const instructions = `TreeGen Scene

Unzip this folder. In a terminal here, start a local HTTP server with Python 3:
  python3 -m http.server 8000 --bind 127.0.0.1
On Windows use py -m http.server 8000 --bind 127.0.0.1
Open http://127.0.0.1:8000/ in a recent browser with WebGL 2 and import maps.
Keep this folder together when publishing to any static HTTP(S) host.

The player loads Three.js 0.187.0 and GLTFLoader from jsDelivr over the internet.
For offline use, copy the three@0.187.0 package to ./three/ and replace
https://cdn.jsdelivr.net/npm/three@0.187.0/ with ./three/ in the index.html import map.

Open scene.json in TreeGen Studio to edit the project. Export again after edits.
scene.glb contains baked tree and terrain geometry, props, cameras and lights.
Use a glTF 2.0 viewer supporting EXT_mesh_gpu_instancing and KHR_lights_punctual.
Node extras entityId and entityIds map objects and instance slots to scene.json.
The player starts from the active camera or the saved Studio view. Blueprints run
through runtime.js and use the keyboard bindings configured in the project.
`

// runtimeSource is a build-owned, self-contained factory expression, e.g.
// (() => { ...bundled blueprint interpreter...; return createRuntime })().
// Only Studio's trusted bundle goes into the module. User data stays in JSON.
const engines = { Godot: godot, Unity: unity, Unreal: unreal }

function componentFiles(scene, platform, modelFor) {
  const files = {}
  if (!scene.models.length) return { files, note: '' }
  const prefabs = scene.prefabs.filter((p) => p.model)
  const ids = new Set(prefabs.map((p) => p.id))
  const sources = scene.models.map(({ id, data }, i) => {
    const path = `sources/Model${i}.glb`
    files[path] = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
    const prefab = prefabs.find((p) => p.model === id)
    const model = prefab && modelFor?.(prefab.id)
    return {
      id,
      path,
      pivot: model?.pivot.toArray(),
      clips: model?.clips.map(({ name, duration, sourceIndex }) => ({ name, duration, sourceIndex })),
    }
  })
  const placements = scene.entities
    .filter((e) => ids.has(e.prefab))
    .map(({ id, prefab, components }) => ({ id, prefab, components }))
  const animator = platform === 'Blender' ? 'manual-action' : 'manual-binding'
  files['components.json'] = strToU8(
    JSON.stringify({ version: 1, platform, animator, sources, prefabs, placements }),
  )
  const note = `
Imported model components
${platform} uses static poses. Original GLBs, including rigs and clips, are in sources/.
Use components.json to match placement IDs to prefab defaults and source model IDs.
Placement components are complete, not overrides. No animator means static.
Replace the static model under its placement, offset the GLB by minus its pivot
in glTF space, and bind clips[animator.clip].sourceIndex in the original GLB
at the given speed and loop setting. Clip indices are zero-based.
${platform === 'Blender' ? 'Import the source GLB and select its Action manually. Animator playback is not baked.' : 'The generated runtime does not bind Animator automatically.'}
`
  return { files, note }
}

export async function sceneArchive(ctx, player = playerSource, platform = 'Web') {
  if (typeof ctx.runtimeSource !== 'string' || !ctx.runtimeSource.trim())
    throw Error('The blueprint runtime is missing from this Studio build.')
  if (typeof player !== 'string' || !player.trim()) throw Error('Missing Three.js player source.')
  await ctx.ready()
  if (ctx.playing()) throw Error('Stop Play before exporting.')
  const packed = ctx.pack()
  const json = strToU8(JSON.stringify(packed))
  if (json.byteLength > sceneByteLimit) throw Error('Project exceeds the scene save limit.')
  const validated = readScene(packed)
  const components = componentFiles(validated, platform, ctx.modelFor)
  const scene = ctx.current()
  const targets = readTargets(packed)
  for (const item of [...scene.entities, ...(scene.objects ?? [])]) {
    const target = targets.get(item.id)
    if (!target || target.blueprintId !== item.blueprintId)
      throw Error('Missing player target or blueprint binding for ' + item.id)
  }
  if (scene.blueprints?.length && scene.blueprints.length !== packed.blueprints?.length)
    throw Error('The packed project is missing blueprints.')
  const assets = {
    platform,
    forest: ctx.forest(),
    props: ctx.props(),
    terrain: ctx.terrain(),
    camera: ctx.camera,
    baked: ctx.baked?.(),
    bakeMaterial: ctx.bakeMaterial,
  }
  const clusters = validated.quality.lod?.mode === 'meshlets'
  const conversion = !clusters
    ? ''
    : platform === 'Unreal'
      ? '\nMeshlets only: the importer requests Nanite for tree static meshes. Use a Nanite-capable project and opaque or masked materials. Unreal rebuilds its own clusters.\n'
      : `\nMeshlets only: procedural trees use indexed groups of adjacent meshlets in ${platform}, not hardware mesh shaders. No TreeGen LOD swaps or billboards. Props and terrain are unchanged.\n`
  if (platform !== 'Web') {
    if (!Object.hasOwn(engines, platform) && platform !== 'Blender')
      throw Error('Unknown export target.')
    if (!ctx.templates && typeof ctx.loadTemplates !== 'function')
      throw Error('Engine templates are missing from this Studio build.')
    const templates = ctx.templates ?? (await ctx.loadTemplates())
    const { files: prototypes, models, levels } = await scenePrototypes(scene, assets)
    const folder = sceneFolders[platform] ?? ''
    const files = Object.fromEntries(
      Object.entries(prototypes).map(([name, data]) => [folder + name, data]),
    )
    const manifest = makeManifest(validated, models, assets.camera, {
      levels,
      keyboard: platform !== 'Blender',
    })
    const generated = await (platform === 'Blender'
      ? import('./engines/blender.js').then(({ blender }) => blender(manifest, templates, validated))
      : engines[platform](manifest, templates, validated))
    for (const [name, text] of Object.entries(generated))
      files[name] = typeof text === 'string' ? strToU8(text) : text
    files[folder + 'manifest.json'] = strToU8(JSON.stringify(manifest.data))
    files[folder + 'scene.json'] = json
    files['README.txt'] = strToU8(
      generated['README.txt'] +
        conversion +
        `

Reopen ${folder}scene.json in TreeGen Studio to edit the project.
GLB prototypes use the exported quality, static fitted roots and baked material maps.
Terrain is a coloured mesh. Studio light levels are converted to this engine. Baked
lightmaps and shader graphs are not converted. Linear leaf tints are in manifest.json.
Pixel and 360° modes include three mesh levels per tree with calibrated pixel thresholds.
Default mode exports one mesh per tree prototype, not Studio's billboard cache.
` +
        components.note,
    )
    return zipSync({ ...files, ...components.files }, { level: 1 })
  }
  const glb = await sceneGLB(scene, assets)
  return zipSync(
    {
      'scene.glb': new Uint8Array(glb),
      'scene.json': [json, { level: 6 }],
      'player.js': strToU8(player),
      'wind.js': strToU8(ctx.sources.wind),
      'zones.js': strToU8(ctx.sources.zones),
      'lighting.js': strToU8(ctx.sources.lighting),
      'grass.js': strToU8(ctx.sources.grass),
      'mips.js': strToU8(ctx.sources.mips),
      'runtime.js': strToU8('const factory =\n' + ctx.runtimeSource + '\nexport default factory\n'),
      'index.html': strToU8(page),
      'README.txt': strToU8(instructions + conversion + components.note),
      ...components.files,
    },
    { level: 0 },
  )
}

export function install(ctx) {
  const button = document.createElement('button')
  button.type = 'button'
  button.innerHTML = svg('Download') + 'Export ZIP'
  button.title = 'Export GLB, editable scene and Three.js player'
  const target = document.createElement('select')
  target.setAttribute('aria-label', 'Scene export target')
  for (const name of ['Web', ...Object.keys(engines), 'Blender']) target.add(new Option(name, name))
  target.onchange = () => {
    button.title =
      target.value === 'Web'
        ? 'Export GLB, editable scene and Three.js player'
        : `Export ${target.value} assets and generated scripts`
  }
  ctx.toolbar.append(target, button)
  let busy = false
  function refresh() {
    target.disabled = button.disabled = busy || ctx.playing()
  }
  async function exportZip() {
    if (busy || ctx.playing()) return
    busy = true
    refresh()
    button.setAttribute('aria-busy', 'true')
    try {
      const platform = target.value
      if (
        platform === 'Blender' &&
        ctx.current().blueprints.length &&
        !window.confirm(
          'Blender bakes 5 seconds at 30 fps without keyboard input. Interactive controls and camera switching will not run. Continue?',
        )
      )
        return
      ctx.notify('Preparing scene export…')
      const zip = await sceneArchive(ctx, playerSource, platform)
      download(zip, platform === 'Web' ? 'TreeGen-Scene.zip' : `TreeGen-${platform}.zip`)
      const manual = ctx.current().entities.some((item) => item.components?.animator?.enabled)
      ctx.notify(
        manual
          ? `${platform} exported with static poses. See README.txt to bind animations.`
          : `${platform} scene exported. Unzip and follow README.txt.`,
      )
    } catch (error) {
      ctx.notify('Scene export failed: ' + error.message)
    } finally {
      busy = false
      button.removeAttribute('aria-busy')
      refresh()
    }
  }
  button.onclick = exportZip
  refresh()
  return { refresh, exportZip }
}
