import * as T from 'three'
import { createForestModel } from '../src/forest/model.js'
import { canvasFrom, exportGroup } from './export.js'
import { tangentSpace } from './model-export.js'
import { exportCutout } from './preferences.js'
import { loadModel } from './scene-models.js'
import { plantedRecipe } from './scene-terrain.js'
import { levelPolicy } from './scene-levels.js'
import { modelOptions } from './scene-lod-bake.js'
import { clusterParts } from './scene-clusters.js'

function transform(node, entity) {
  node.position.fromArray(entity.position)
  node.rotation.set(...entity.rotation)
  if (!node.isCamera && !node.isLight) node.scale.fromArray(entity.scale)
  node.updateMatrix()
  return node.matrix
}

function addObjects(root, scene, view) {
  let active
  const aspect = view.aspect ?? (view.right - view.left) / (view.top - view.bottom)
  for (const item of scene.objects ?? []) {
    const { kind, camera = {}, light = {} } = item
    const { color = '#fff1d6', distance = light.range ?? 20, intensity } = light
    let node
    if (kind === 'camera') {
      const { near = 0.1, far = 2000, fov = 60, height = 10 } = camera
      const half = height / 2
      node =
        camera.projection === 'orthographic'
          ? new T.OrthographicCamera(-half * aspect, half * aspect, half, -half, near, far)
          : new T.PerspectiveCamera(fov, aspect, near, far)
      if (!item.hidden && item.id === scene.cameraId) active = node
    } else if (kind === 'point') node = new T.PointLight(color, intensity ?? 100, distance)
    else if (kind === 'directional') node = new T.DirectionalLight(color, intensity ?? 2)
    else if (kind === 'spot') {
      node = new T.SpotLight(
        color,
        intensity ?? 180,
        distance,
        T.MathUtils.degToRad((light.angle ?? 60) / 2),
        light.penumbra ?? 0.25,
      )
    } else node = new T.Object3D()
    if (node.target) {
      node.target.position.set(0, 0, -1)
      node.add(node.target)
    }
    if (node.isLight && item.hidden) {
      node.userData.initialIntensity = node.intensity
      node.intensity = 0
    }
    transform(node, item)
    node.name = item.name ?? item.kind
    node.userData.entityId = item.id
    root.add(node)
  }
  const editor = view.clone(false)
  editor.name = 'Editor view'
  editor.userData = { editorView: true }
  root.add(editor)
  const initial = active ?? editor
  initial.userData.activeCamera = true
}

// The tile transform may be on an ancestor. Keep the hierarchy but drop editor
// overlays and shader callbacks. The baked positions and vertex colours are portable.
function terrainCopy(source, shaded) {
  if (source.userData.bake) source = source.userData.bake()
  let node
  if (source.isMesh && source.userData.grass) {
    // Keep the shared cutout material. Wind and soil are not GLB semantics.
    const geometry = source.geometry.clone()
    if (shaded) {
      // Grass shaders read them from spare UV sets, which every importer keeps.
      const { soil, rise } = geometry.attributes
      const bend = new Float32Array(rise.count * 2),
        earth = new Float32Array(rise.count * 2)
      for (let i = 0; i < rise.count; i++) {
        bend.set([rise.getY(i), soil.getX(i)], i * 2)
        earth.set([soil.getY(i), soil.getZ(i)], i * 2)
      }
      geometry.setAttribute('uv1', new T.BufferAttribute(bend, 2))
      geometry.setAttribute('uv2', new T.BufferAttribute(earth, 2))
    }
    geometry.deleteAttribute('soil')
    geometry.deleteAttribute('rise')
    node = new T.Mesh(geometry, source.material)
    node.userData = { terrain: true, grass: source.userData.grass }
  } else if (source.isMesh) {
    const geometry = source.geometry.clone()
    const material = new T.MeshStandardMaterial({
      color: source.material.color ?? 0xffffff,
      roughness: source.material.roughness ?? 1,
      vertexColors: !!geometry.attributes.color,
    })
    node = new T.Mesh(geometry, material)
    node.userData.terrain = true
  } else {
    node = new T.Group()
    if (source.userData.chunk) node.userData.chunk = { ...source.userData.chunk }
  }
  node.name = source.name || 'Terrain'
  if (source.matrixAutoUpdate) {
    node.position.copy(source.position)
    node.quaternion.copy(source.quaternion)
    node.scale.copy(source.scale)
  } else node.applyMatrix4(source.matrix)
  for (const child of source.children)
    if (child.isMesh || child.isGroup) node.add(terrainCopy(child, shaded))
  return node
}

function instances(root, part, entities) {
  const mesh = new T.InstancedMesh(part.geometry, part.material, entities.length)
  mesh.name = part.name
  mesh.userData.entityIds = entities.map((e) => e.id)
  const pose = new T.Object3D()
  for (const [i, entity] of entities.entries()) mesh.setMatrixAt(i, transform(pose, entity))
  // Hidden assets still need geometry for a blueprint that reveals them.
  if (entities[0].hidden) mesh.scale.setScalar(0)
  root.add(mesh)
  return mesh
}

function addTree(root, tree, entities, tints, lod) {
  if (lod?.mode === 'meshlets' && !root.userData.nanite)
    tree = { name: tree.name, recipe: tree.recipe, bounds: tree.bounds, children: clusterParts(tree) }
  const policy = lod && tree.reductions && levelPolicy(tree, lod)
  const materials = new Map()
  const levels = policy ? [tree, ...tree.reductions] : [tree]
  for (const [index, level] of levels.entries())
    addLevel(root, level, entities, tints, materials, policy, index)
}

// Importers drop custom attributes but keep spare UV sets, so the engine leaf shaders read
// weight and phase from the second and flexibility and length from the third.
function leafWindChannels(geometry) {
  const name = ['_wind', 'wind'].find((key) => geometry.attributes[key])
  if (!name) return
  const wind = geometry.attributes[name],
    blade = new Float32Array(wind.count * 2),
    build = new Float32Array(wind.count * 2)
  for (let i = 0; i < wind.count; i++) {
    blade.set([wind.getX(i), wind.getY(i)], i * 2)
    build.set([wind.getZ(i), wind.getW(i)], i * 2)
  }
  geometry.setAttribute('uv1', new T.BufferAttribute(blade, 2))
  geometry.setAttribute('uv2', new T.BufferAttribute(build, 2))
  geometry.deleteAttribute(name)
}

function addLevel(root, tree, entities, tints, materials, policy, index) {
  const converted = exportGroup(tree, null, true, exportCutout(), materials)
  if (!converted.children.length) throw Error('Tree has no exportable geometry.')
  for (const [partIndex, part] of converted.children.entries()) {
    const { geometry } = part
    // gltfGeometry may share attributes with the live tree.
    geometry.setAttribute('normal', geometry.attributes.normal.clone())
    geometry.deleteAttribute('tangent')
    if (geometry.attributes.uv) tangentSpace(geometry)
    if (root.userData.leafWind) leafWindChannels(geometry)
    const mesh = instances(root, part, entities)
    if (policy) {
      mesh.userData.lod = policy
      mesh.userData.level = index
      mesh.userData.foliage = part.name === 'leaf' || tree.recipe.asset === 'rock'
      if (index) mesh.scale.setScalar(0)
    }
    mesh.userData.treeHeight = (tree.bounds ?? new T.Box3().setFromObject(tree)).getSize(
      new T.Vector3(),
    ).y
    const cluster = tree.children[partIndex].userData
    if (cluster.meshletCount) {
      mesh.userData.firstMeshlet = cluster.firstMeshlet
      mesh.userData.meshletCount = cluster.meshletCount
    }
    mesh.name =
      tree.recipe.species + (cluster.meshletCount ? ` Cluster${partIndex}` : '') + ' ' + part.name
    if (tints && (part.name === 'leaf' || tree.recipe.asset === 'rock')) {
      const color = new T.Color()
      for (const [i, tint] of tints.entries()) mesh.setColorAt(i, color.fromArray(tint))
    }
  }
}

// Cell partitioning reorders batches, and updateLOD compacts the draw buffers.
// Rebatch by model from the complete placement plan, retaining its ID/tint pairing.
function addForest(root, forest, entities, placed, lod) {
  if (!forest) return
  const models = new Map()
  for (const { id, model, tint = [1, 1, 1] } of forest.plan.instances) {
    const entity = entities.get(id)
    if (!entity || placed.has(id) || !forest.models[model]) throw Error('Invalid tree placement.')
    if (entity.hidden) continue
    placed.add(id)
    if (!models.has(model)) models.set(model, { entities: [], tints: [] })
    const batch = models.get(model)
    batch.entities.push(entity)
    batch.tints.push(tint)
  }
  for (const [index, batch] of models)
    addTree(root, forest.models[index], batch.entities, batch.tints, lod)
}

function addProp(root, part, local, entities) {
  // GLB parts may have an offset or rotation relative to their placement.
  // Bake it once so animated transforms and non-uniform scales remain exact
  // under EXT_mesh_gpu_instancing's TRS decomposition.
  const geometry = part.geometry.clone().applyMatrix4(local)
  if (local.determinant() < 0) {
    // Baking removes the negative object scale Three uses to flip face culling.
    if (!geometry.index) {
      const count = geometry.attributes.position.count
      const Index = count > 65535 ? Uint32Array : Uint16Array
      geometry.setIndex(new T.BufferAttribute(new Index(count), 1))
      for (let i = 0; i < count; i++) geometry.index.setX(i, i)
    }
    const {
      index,
      attributes: { tangent },
    } = geometry
    for (let i = 0; i < index.count; i += 3) {
      const first = index.getX(i)
      index.setX(i, index.getX(i + 1))
      index.setX(i + 1, first)
    }
    if (tangent) for (let i = 0; i < tangent.count; i++) tangent.setW(i, -tangent.getW(i))
  }
  const material = part.material.clone()
  // GLTFExporter uses drawImage to repack channels and invert normals. A
  // generated material may mix baked DataTextures and ordinary GLB images.
  for (const key of ['normalMap', 'metalnessMap', 'roughnessMap']) {
    const map = material[key]
    if (!map?.isDataTexture) continue
    const texture = new T.CanvasTexture(canvasFrom(map.image, false, 'rgb'))
    texture.flipY = map.flipY
    texture.channel = map.channel
    texture.wrapS = map.wrapS
    texture.wrapT = map.wrapT
    texture.offset.copy(map.offset)
    texture.repeat.copy(map.repeat)
    texture.rotation = map.rotation
    material[key] = texture
    if (map === material.roughnessMap) material.roughnessMap = texture
    if (map === material.aoMap) material.aoMap = texture
  }
  geometry.userData = {}
  material.userData = {}
  const mesh = instances(root, { geometry, material, name: part.name || 'Prop' }, entities)
  if (part.instanceColor) mesh.instanceColor = part.instanceColor.clone()
}

function addProps(root, props, entities, placed) {
  props.traverse((part) => {
    if (!part.isInstancedMesh || !part.count) return
    const ids = part.userData.entityIds
    if (!Array.isArray(ids) || ids.length !== part.count || new Set(ids).size !== ids.length)
      throw Error('Missing or invalid prop instance IDs.')
    const items = ids.map((id) => {
      const entity = entities.get(id)
      if (!entity || entity.hidden) throw Error('Invalid prop placement.')
      placed.add(id)
      return entity
    })
    const first = new T.Matrix4()
    part.getMatrixAt(0, first)
    part.updateMatrix()
    first.premultiply(part.matrix)
    const local = transform(new T.Object3D(), items[0]).invert().multiply(first)
    addProp(root, part, local, items)
  })
}

// Studio excludes hidden placements from both render caches. Rebuild only
// these missing assets, grouped by recipe or imported model and material.
async function addHidden(root, scene, hidden, release, bakeMaterial) {
  const prefabs = new Map(scene.prefabs.map((p) => [p.id, p]))
  const materials = new Map(scene.materials?.map((m) => [m.id, m]))
  const batches = new Map()
  for (const item of hidden) {
    const key = JSON.stringify([
      item.override ?? item.prefab,
      item.treeSeed,
      item.materialId,
      item.rootBake,
    ])
    if (!batches.has(key)) batches.set(key, [])
    batches.get(key).push(item)
  }
  for (const items of batches.values()) {
    const first = items[0]
    const prefab = prefabs.get(first.prefab)
    const asset = materials.get(first.materialId)
    if (prefab.model) {
      const model = await loadModel(scene.models.find((m) => m.id === prefab.model).data)
      release.push(() => model.dispose())
      for (const part of model.children) {
        if (asset && bakeMaterial) {
          const material = bakeMaterial(asset, part.material)
          addProp(root, { geometry: part.geometry, material }, part.matrix, items)
        } else addProp(root, part, part.matrix, items)
      }
    } else {
      const recipe = structuredClone(plantedRecipe(first, prefab.recipe))
      if (first.rootBake) recipe.rootSite = first.rootBake
      if (asset) recipe.shader = structuredClone(asset.graph)
      const tree = createForestModel(recipe, modelOptions(recipe, scene.quality ?? {}))
      try {
        addTree(
          root,
          tree,
          items,
          items.map((e) => e.tint ?? [1, 1, 1]),
          scene.quality?.lod,
        )
      } finally {
        tree.dispose()
      }
    }
  }
}

async function withGeometry(
  scene,
  { forest, props, terrain, camera, bakeMaterial, baked, platform },
  encode,
) {
  const root = new T.Scene()
  if (platform === 'Unreal') root.userData.nanite = true
  if (['Unity', 'Unreal', 'Godot'].includes(platform)) root.userData.leafWind = true
  root.name = 'TreeGen Scene'
  const entities = new Map(scene.entities.map((item) => [item.id, item]))
  const placed = new Set()
  const release = []
  try {
    addObjects(root, scene, camera)
    const shaded = ['Web', 'Unity', 'Unreal', 'Godot'].includes(platform)
    const ground = terrainCopy(terrain, shaded)
    if (baked) ground.userData.bakedTerrain = true
    root.add(ground)
    addForest(root, forest, entities, placed, scene.quality?.lod)
    addProps(root, props, entities, placed)
    const hidden = scene.entities.filter((item) => item.hidden)
    if (placed.size + hidden.length !== entities.size)
      throw Error('Scene geometry is incomplete. Wait for the rebuild and try again.')
    if (hidden.length) await addHidden(root, scene, hidden, release, bakeMaterial)
    return await encode(root, ground)
  } finally {
    for (const dispose of release) dispose()
  }
}

export function sceneGLB(scene, assets) {
  return withGeometry(scene, assets, async (root) => {
    const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js')
    const exporter = new GLTFExporter()
    // Three r187 writes full orthographic spans. glTF xmag/ymag are half spans.
    exporter.register((writer) => ({
      writeNode(node, def) {
        if (!node.isOrthographicCamera) return
        const lens = writer.json.cameras[def.camera].orthographic
        lens.xmag = (node.right - node.left) / (2 * node.zoom)
        lens.ymag = (node.top - node.bottom) / (2 * node.zoom)
      },
    }))
    return await exporter.parseAsync(root, { binary: true, trs: true, includeCustomExtensions: true })
  })
}

// Native importers do not consistently preserve GPU instance IDs. Export each
// prototype once, including its local prop offsets, and place it by manifest.
export function scenePrototypes(scene, assets) {
  return withGeometry(scene, assets, async (root, ground) => {
    const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js')
    const models = new Map()
    const levels = new Map()
    const files = {}
    async function save(name, node) {
      const bytes = await new GLTFExporter().parseAsync(node, { binary: true, trs: true })
      files[`models/${name}.glb`] = new Uint8Array(bytes)
    }
    await save('Ground', ground)
    const batches = new Map()
    for (const part of root.children) {
      if (!part.isInstancedMesh) continue
      const ids = part.userData.entityIds
      const { lod, level = 0 } = part.userData
      const key = JSON.stringify([ids, level])
      if (!batches.has(key)) {
        const group = new T.Group()
        group.name = 'Model' + batches.size
        batches.set(key, group)
        for (const id of ids) {
          if (!level) models.set(id, group.name)
          if (lod) {
            if (!levels.has(id)) levels.set(id, { ...lod, models: [] })
            levels.get(id).models[level] = group.name
          }
        }
      }
      const mesh = new T.Mesh(part.geometry, part.material)
      mesh.name = part.name
      if (part.userData.meshletCount) {
        const { firstMeshlet, meshletCount } = part.userData
        mesh.userData = { firstMeshlet, meshletCount }
      }
      batches.get(key).add(mesh)
    }
    for (const group of batches.values()) await save(group.name, group)
    return { files, models, levels }
  })
}
