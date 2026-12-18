import { shaderFiles } from './shader/files.js'
import { bakeCollars } from './bark-bake.js'
import { flatten } from './paint/wrap.js'
import { mapNames, unpackAtlasMap } from './atlas-maps.js'
import { gltfGeometry, objSnapshot, skinGeometry, visibleGeometry } from './model-export.js'
import { plantProject } from './projects.js'
import { exportCutout } from './preferences.js'
import { setLeafOpacity } from '../src/leaf-opacity.js'
import { createTreeColliders, createMeshLOD, planTreeLODs } from '../src/index.js'
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js'
import * as T from 'three'
import { zipSync, strToU8, strFromU8 } from 'fflate'

export function canvasFrom({ data, width, height }, flip = false, channel = '') {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  const image = ctx.createImageData(width, height)
  if (flip) {
    for (let y = 0; y < height; y++)
      image.data.set(data.subarray(y * width * 4, (y + 1) * width * 4), (height - 1 - y) * width * 4)
  } else image.data.set(data)
  // Separate the packed height before the canvas premultiplies its pixels.
  const plane = ['ao', 'roughness', 'metallic', 'height'].indexOf(channel)
  if (channel === 'orm' || plane >= 0 || channel === 'rgb') {
    const bytes = image.data
    for (let i = 0; i < bytes.length; i += 4) {
      if (plane >= 0) bytes[i] = bytes[i + 1] = bytes[i + 2] = bytes[i + plane]
      bytes[i + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  return canvas
}
export const png = (canvas) =>
  new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(Error('Image encoding failed')))),
  )
export function download(data, file) {
  const a = document.createElement('a')
  a.download = file
  a.href = URL.createObjectURL(new Blob([data]))
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
// Three's glTF channel packing and normal conversion both use drawImage.
export function canvasMaterial(material) {
  const mat = material.clone()
  for (const k of ['map', 'normalMap', 'roughnessMap', 'aoMap']) {
    // The packed channels share a texture in both tree and site exports.
    if (k === 'aoMap' && material.aoMap === material.roughnessMap) {
      mat.aoMap = mat.roughnessMap
      continue
    }
    const src = mat[k]
    if (!src) continue
    const map = new T.CanvasTexture(
      canvasFrom(src.image, false, k === 'aoMap' || k === 'roughnessMap' ? 'orm' : ''),
    )
    map.flipY = false
    map.wrapS = src.wrapS
    map.wrapT = src.wrapT
    map.colorSpace = src.colorSpace
    mat[k] = map
  }
  if (mat.metalnessMap) mat.metalnessMap = mat.roughnessMap
  mat.wireframe = false
  return mat
}

export function exportGroup(
  tree,
  collision,
  canvasTextures = true,
  cutout = false,
  converted = new Map(),
) {
  // Use ordinary canvas textures for the exporter's channel repacking.
  // A scene keeps skinned meshes and their root bone as siblings.
  const group = tree.skeleton ? new T.Scene() : new T.Group()
  group.name = tree.name
  if (tree.recipe?.shader) group.userData.treegenShader = tree.recipe.shader
  if (tree.skeleton) {
    const root = tree.skeleton.bones[0]
    group.children.push(root)
  }
  if (collision) group.userData.treegenCollision = collision
  // All pieces of a split mesh share the same textures in the GLB.
  function convert(material) {
    if (!canvasTextures) return material
    if (converted.has(material)) return converted.get(material)
    const mat = canvasMaterial(material)
    if (cutout && mat.name === 'leaf') setLeafOpacity(mat, 1)
    if (tree.recipe?.shader?.output?.unlit) {
      mat.userData.gltfExtensions = { KHR_materials_unlit: {} }
    }
    converted.set(material, mat)
    return mat
  }
  for (const mesh of tree.children) {
    if (!mesh.isMesh || !mesh.geometry.index.count) continue
    const mat = convert(mesh.material)
    const geometry = mesh.isSkinnedMesh ? skinGeometry(mesh.geometry) : gltfGeometry(mesh.geometry)
    const copy = mesh.isSkinnedMesh ? new T.SkinnedMesh(geometry, mat) : new T.Mesh(geometry, mat)
    if (mesh.isSkinnedMesh) copy.bind(tree.skeleton, mesh.bindMatrix)
    copy.name = tree.recipe.asset === 'rock' && mesh.name === 'bark' ? 'stone' : mesh.name
    group.add(copy)
  }
  return group
}

// Standalone trees can afford a second bark primitive. Instanced scenes,
// skinned batches and unpainted shared LODs keep their original draw budget.
export function standaloneGroup(tree, collision, converted) {
  const group = exportGroup(tree, collision, true, exportCutout(), converted)
  if (tree.skeleton || tree.recipe?.asset) return group
  const overrides = tree.recipe?.paint ? flatten(tree) : []
  for (const { target, original, painted, collars, albedo } of overrides) {
    const source = group.children.find((m) => m.name === target)
    source.geometry = original
    if (collars) collarMaterial(source, collars)
    const map = new T.CanvasTexture(canvasFrom(albedo))
    map.flipY = false
    map.colorSpace = T.SRGBColorSpace
    if (target === 'leaf') map.minFilter = T.LinearFilter
    map.channel = collars ? 2 : 1
    const override = (material) => {
      const copy = material.clone()
      copy.name += ' paint'
      copy.map = map
      copy.vertexColors = false
      return copy
    }
    const mat = source.material
    const patch = new T.Mesh(painted, Array.isArray(mat) ? mat.map(override) : override(mat))
    patch.name = target + ' paint'
    group.add(patch)
    if (!original.index.count) group.remove(source)
  }
  if (overrides.some((result) => result.target === 'bark')) return group
  const bark = group.children.find((m) => m.name === 'bark')
  if (!bark) return group
  const images = bakeCollars(bark.geometry, tree.children.find((m) => m.name === 'bark').material)
  if (images) collarMaterial(bark, images)
  return group
}

function collarMaterial(bark, images) {
  const collar = bark.material.clone()
  collar.name = 'Bark collars'
  const [colour, normal, orm] = images.map((image) => {
    const map = new T.CanvasTexture(canvasFrom(image))
    map.flipY = false
    map.channel = 1
    return map
  })
  colour.colorSpace = bark.material.map.colorSpace
  collar.map = colour
  collar.normalMap = normal
  collar.aoMap = collar.roughnessMap = collar.metalnessMap = orm
  bark.material = [bark.material, collar]
}

export async function glb(tree, binary = true, collision = null, animations = []) {
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js')
  const group = standaloneGroup(tree, collision)
  const data = await new GLTFExporter().parseAsync(group, {
    binary,
    animations,
    includeCustomExtensions: true,
  })
  return binary ? data : JSON.stringify(data)
}

// Custom foliage stays instanced in the GLB. Convert only the original
// bark textures, keeping the caller's unit leaf and material untouched.
export async function customLeafGLB(source, leaves) {
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js')
  const group = standaloneGroup({
    name: source.name,
    recipe: source.recipe,
    children: [source.children[0]],
  })
  const copy = leaves.clone()
  copy.count = leaves.leafIds.length
  group.add(copy)
  try {
    return await new GLTFExporter().parseAsync(group, { binary: true, includeCustomExtensions: true })
  } finally {
    copy.dispose()
  }
}

export const meshFormats = ['fbx', 'usdz', 'stl', 'ply']
export async function meshFile(tree, format) {
  const group = exportGroup(tree, null, format === 'usdz')
  group.updateMatrixWorld(true)
  switch (format) {
    case 'fbx': {
      const { FBXExporter } = await import('@comfyorg/fbx-exporter-three')
      // FBX base unit is a centimetre. One source unit is a metre.
      return new FBXExporter().parseSync(group, { unitScale: 100 })
    }
    case 'usdz': {
      const { USDZExporter } = await import('three/addons/exporters/USDZExporter.js')
      return new USDZExporter().parseAsync(group, { maxTextureSize: 4096 })
    }
    case 'ply': {
      const { PLYExporter } = await import('three/addons/exporters/PLYExporter.js')
      return new PLYExporter().parse(group, null, { binary: true, littleEndian: true })
    }
    case 'stl': {
      const { STLExporter } = await import('three/addons/exporters/STLExporter.js')
      return new STLExporter().parse(group, { binary: true }).buffer
    }
    default:
      throw Error('Unsupported model format')
  }
}
async function textureEntries(tree, separateOpacity = false) {
  const files = {
    'recipe.json': strToU8(JSON.stringify(plantProject(tree.recipe), null, 2)),
    ...shaderFiles(tree.recipe.shader),
  }
  for (const [part, maps] of Object.entries(tree.maps)) {
    if (tree.recipe.asset === 'rock' && part === 'leaf') continue
    if ((tree.recipe.planes || tree.recipe.asset === 'nature') && part === 'bark') continue
    for (const [name, texture] of Object.entries(maps)) {
      // MTL readers multiply map_Kd alpha by map_d, cutting away thin blades twice.
      const rgbOnly = separateOpacity && part === 'leaf' && name === 'albedo'
      const blob = await png(canvasFrom(texture.image, true, rgbOnly ? 'rgb' : name))
      files[(tree.recipe.asset === 'rock' ? 'stone' : part) + '-' + name + '.png'] = new Uint8Array(
        await blob.arrayBuffer(),
      )
    }
    if (tree.recipe.shader || tree.recipe.paint?.textures?.some((l) => l.target === part)) {
      const prefix = tree.recipe.asset === 'rock' ? 'stone' : part
      for (const channel of ['ao', 'roughness', 'metallic', 'height']) {
        const canvas = canvasFrom(maps.orm.image, true, channel)
        const blob = await png(canvas)
        canvas.width = canvas.height = 1
        files[prefix + '-' + channel + '.png'] = new Uint8Array(await blob.arrayBuffer())
      }
    }
  }
  if (
    tree.recipe.shader ||
    tree.recipe.planes ||
    tree.recipe.asset === 'nature' ||
    files['bark-height.png']
  )
    return files
  const height = await png(canvasFrom(tree.maps.bark.orm.image, true, 'height'))
  files[tree.recipe.asset === 'rock' ? 'stone-height.png' : 'bark-height.png'] = new Uint8Array(
    await height.arrayBuffer(),
  )
  return files
}
async function atlasEntries(renderer, atlas, recipe) {
  const { grid, tile, size, radius, center, target } = atlas
  const files = {
    'atlas.json': strToU8(
      JSON.stringify(
        {
          version: 1,
          system: atlas.system,
          settings: atlas.settings,
          ...(atlas.settings?.channels === 'separate' && {
            maps: {
              albedo: 'sRGB',
              normal: 'object-space XYZ',
              coverage: 'linear',
              roughness: 'linear',
              depth: 'linear near 0 far 1',
            },
          }),
          grid,
          tile,
          size,
          radius,
          center: center.toArray(),
          origin: 'bottom-left',
          recipe,
        },
        null,
        2,
      ),
    ),
  }
  for (let i = 0; i < 2; i++) {
    // Raw bytes allow exact reuse without browser alpha premultiplication.
    const data = new Uint8Array(size * size * 4)
    renderer.readRenderTargetPixels(target, 0, 0, size, size, data, 0, i)
    const name = i ? 'surface' : 'colour'
    files[name + '.rgba'] = data
    const view = data.slice()
    for (let j = 3; j < view.length; j += 4) view[j] = 255
    const blob = await png(canvasFrom({ data: view, width: size, height: size }, true))
    files[name + '-preview.png'] = new Uint8Array(await blob.arrayBuffer())
  }
  if (atlas.settings?.channels === 'separate') {
    const data = new Uint8ClampedArray(size * size * 4)
    for (const name of mapNames) {
      unpackAtlasMap(name, files['colour.rgba'], files['surface.rgba'], data)
      const canvas = canvasFrom({ width: size, height: size, data }, true)
      const blob = await png(canvas)
      files[name + '.png'] = new Uint8Array(await blob.arrayBuffer())
      canvas.width = canvas.height = 1
    }
  }
  return files
}

export async function textures(tree) {
  const files = await textureEntries(tree)
  if (tree.recipe.paint) {
    for (const { target, overlay, albedo } of flatten(tree)) {
      for (const [key, image] of Object.entries({ overlay, albedo })) {
        const blob = await png(canvasFrom(image, true))
        files[`${target}-paint-${key}.png`] = new Uint8Array(await blob.arrayBuffer())
      }
    }
  }
  return zipSync(files, { level: 0 })
}
export async function atlasFiles(renderer, atlas, recipe) {
  return zipSync(await atlasEntries(renderer, atlas, recipe), { level: 1 })
}

async function objMaterials(tree) {
  const files = await textureEntries(tree, true)
  if (tree.recipe.asset !== 'rock') {
    const alpha = await png(canvasFrom(tree.maps.leaf.albedo.image, true, 'height'))
    files['leaf-opacity.png'] = new Uint8Array(await alpha.arrayBuffer())
  }
  files['tree.mtl'] = strToU8(
    (tree.recipe.asset === 'rock'
      ? ['stone']
      : tree.recipe.planes || tree.recipe.asset === 'nature'
        ? ['leaf']
        : ['bark', 'leaf']
    )
      .map(
        (part) =>
          `newmtl ${part}
Kd 1 1 1
map_Kd ${part}-albedo.png
norm ${part}-normal.png
${files[part + '-roughness.png'] ? 'map_Pr ' + part + '-roughness.png\nmap_Pm ' + part + '-metallic.png\nmap_Ka ' + part + '-ao.png\ndisp ' + part + '-height.png\n' : ''}${part === 'leaf' ? 'd ' + (tree.recipe.leafOpacity ?? 1) + '\nmap_d leaf-opacity.png' : ''}
`,
      )
      .join('\n'),
  )
  return files
}
export function objMesh(tree, materials = false) {
  const group = new T.Group()
  for (const mesh of tree.children) {
    if (!mesh.geometry.index.count) continue
    // Preserve vertex tints in the single file. Only the archive bakes tint islands.
    const copy = new T.Mesh(visibleGeometry(mesh.geometry), materials ? mesh.material : null)
    copy.name = mesh.name
    group.add(copy)
  }
  return strToU8((materials ? 'mtllib tree.mtl\n' : '') + new OBJExporter().parse(group))
}
function collisionFiles(collision) {
  return collision ? { 'collision.json': strToU8(JSON.stringify(collision, null, 2)) } : {}
}
export async function obj(model, collision = null) {
  const tree = objSnapshot(model)
  const files = { ...collisionFiles(collision), ...(await objMaterials(tree)) }
  files['tree.obj'] = await objLevel(tree, model, files)
  return zipSync(files, { level: 1 })
}

// OBJ has one UV set. Give each painted patch its own diffuse material;
// the remaining faces keep their tiled maps and the snapshot's tint islands.
async function objLevel(tree, source, files, prefix = '') {
  if (!tree.recipe.paint) return objMesh(tree, true)
  const children = tree.children.slice()
  let mtl = strFromU8(files['tree.mtl'])
  for (const { target, original, painted, collars, albedo } of flatten(source)) {
    const i = children.findIndex((m) => m.name === target)
    const mesh = children[i]
    const rest = visibleGeometry(mesh.geometry)
    rest.setIndex(original.index)
    children[i] = { name: target, geometry: rest, material: mesh.material }
    const name = `${prefix}${target}-paint`
    const geometry = visibleGeometry(painted)
    geometry.setAttribute('uv', painted.attributes[collars ? 'uv2' : 'uv1'])
    children.push({ name, geometry, material: { name } })
    const blob = await png(canvasFrom(albedo, true, 'rgb'))
    files[`${name}.png`] = new Uint8Array(await blob.arrayBuffer())
    mtl += `\nnewmtl ${name}\nKd 1 1 1\nmap_Kd ${name}.png\n`
    if (target === 'leaf') {
      const alpha = await png(canvasFrom(albedo, true, 'height'))
      files[`${name}-opacity.png`] = new Uint8Array(await alpha.arrayBuffer())
      mtl += `d ${tree.recipe.leafOpacity ?? 1}\nmap_d ${name}-opacity.png\n`
    }
  }
  files['tree.mtl'] = strToU8(mtl)
  return objMesh({ children }, true)
}

// Serialize one level at a time. The editor retains the original tree, and
// each temporary mesh is released before creating the next one.
export async function lodBundle(renderer, tree, atlas, options = {}, progress = () => {}) {
  const plan = planTreeLODs(tree, options)
  const format = options.format ?? 'glb'
  const shared = format === 'glb-scenes'
  if (!shared && !['glb', 'gltf', 'obj'].includes(format)) throw Error('Unsupported mesh format')
  const base = format === 'obj' && plan.levels[0].factor === 1 ? objSnapshot(tree) : tree
  const collision = createTreeColliders(tree, options.collision ?? 'none')
  const files = { ...collisionFiles(collision), ...(format === 'obj' ? await objMaterials(base) : {}) }
  files['recipe.json'] = strToU8(JSON.stringify(plantProject(tree.recipe, options), null, 2))
  const scenes = []
  const materials = new Map()
  for (const level of plan.levels) {
    if (level.impostor) {
      if (!atlas || atlas.system !== level.impostor) throw Error('Missing matching atlas')
      Object.assign(files, await atlasEntries(renderer, atlas, tree.recipe))
      level.file = 'atlas.json'
      continue
    }
    progress(level.level + 1, plan.count)
    const model = level.factor === 1 ? base : createMeshLOD(tree, level.factor)
    try {
      if (shared) {
        const group = tree.recipe.paint?.layers.some((l) => l.visible && l.data)
          ? standaloneGroup(model, collision, materials)
          : exportGroup(model, collision, true, exportCutout(), materials)
        const scene = new T.Scene()
        scene.name = 'LOD' + level.level
        scene.add(group)
        level.file = 'model.glb'
        level.scene = scenes.length
        scenes.push(scene)
        continue
      }
      level.file = 'LOD' + level.level + '.' + format
      files[level.file] =
        format === 'obj'
          ? await objLevel(model, model === base ? tree : model, files, `LOD${level.level}-`)
          : format === 'glb'
            ? new Uint8Array(await glb(model, true, collision))
            : strToU8(await glb(model, false, collision))
    } finally {
      if (model !== base) model.dispose()
    }
  }
  if (shared) {
    // Separate glTF scenes let viewers show a single default mesh. Other
    // levels reuse exactly the same material, sampler and image resources.
    const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js')
    const binary = await new GLTFExporter().parseAsync(scenes, {
      binary: true,
      includeCustomExtensions: true,
    })
    files['model.glb'] = new Uint8Array(binary)
  }
  files['lod.json'] = strToU8(
    JSON.stringify(
      {
        version: 1,
        units: 'percent-screen-height',
        ...(collision && { collision: 'collision.json' }),
        format,
        bounds: [...tree.bounds.min, ...tree.bounds.max],
        ...plan,
      },
      null,
      2,
    ),
  )
  return zipSync(files, { level: format === 'glb' || shared ? 0 : 1 })
}
