import { strToU8, zipSync } from 'fflate'
import { getForestBuffers } from '../../src/forest/buffers.js'
import { exportGroup } from '../export.js'
import { tangentSpace, visibleGeometry } from '../model-export.js'
import { exportCutout } from '../preferences.js'
import * as T from 'three'

export function meshletBundle(forest) {
  const files = {}
  let index = 0
  const manifest = JSON.stringify(
    { version: 1, plan: forest.plan, ...getForestBuffers(forest) },
    (_, value) => {
      if (!ArrayBuffer.isView(value)) return value
      const file = `buffers/${index++}.bin`
      files[file] = new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
      return { file, type: value.constructor.name, length: value.length, byteLength: value.byteLength }
    },
    forest.plan.instances.length > 4096 ? 0 : 2,
  )
  files['scene.json'] = strToU8(manifest)
  return zipSync(files, { level: 0 })
}

// Water in a wet bed sits on the ground as a child mesh.
function addGardenFeatures(source, mesh) {
  for (const child of source.children)
    if (child.visible && !child.material?.isShaderMaterial) mesh.add(child.clone(false))
}

// The studio extends its floor into the fog. Keep a little more than the
// planting radius, with the original heights, UV scale and contact shading.
function groundMesh(floor) {
  const { widthSegments: n } = floor.geometry.parameters
  const indices = floor.geometry.index.array
  const margin = Math.floor(n * 0.3)
  const faces = []
  for (let row = margin; row < n - margin; row++) {
    const start = (row * n + margin) * 6
    faces.push(...indices.subarray(start, start + (n - 2 * margin) * 6))
  }
  const geometry = visibleGeometry(floor.geometry, faces)
  // Standard materials lack the trail shader. Carry its mask as a warm
  // shift in the vertex colours without modifying the preview geometry.
  const { color, trail } = geometry.attributes
  for (let i = 0; i < trail.count; i++) {
    const v = trail.getX(i)
    color.setXYZ(
      i,
      color.getX(i) * (1 + 0.45 * v),
      color.getY(i) * (1 - 0.36 * v),
      color.getZ(i) * (1 - 0.42 * v),
    )
  }
  geometry.deleteAttribute('trail')
  const mesh = new T.Mesh(geometry, floor.material)
  mesh.name = 'Ground'
  const ground = exportGroup({ name: 'Landscape', recipe: {}, children: [mesh] }).children[0]
  addGardenFeatures(floor, ground)
  return ground
}

// The preview swaps distant meshes for impostors and can hide whole cells.
// Read the complete placement buffers and share them between bark and foliage.
export async function forestGLB(forest, { ground, progress } = {}) {
  const batches = new Map()
  for (const batch of forest.batches) {
    if (!batches.has(batch.model)) batches.set(batch.model, [])
    batches.get(batch.model).push(batch)
  }
  const group = new T.Group()
  group.name = 'TreeGen Forest'
  let done = 0,
    instances = 0
  for (const [model, cells] of batches) {
    const tree = forest.models[model]
    const count = cells.reduce((n, cell) => n + cell.matrices.length / 16, 0)
    if (!tree || !Number.isInteger(count)) throw Error('Invalid forest model or instance buffers')
    progress?.(++done, batches.size)
    await new Promise((resolve) => setTimeout(resolve, 0))
    const transforms = new T.InstancedBufferAttribute(new Float32Array(count * 16), 16)
    const tints = new T.InstancedBufferAttribute(new Float32Array(count * 3), 3)
    let offset = 0
    for (const { matrices, colours } of cells) {
      if (matrices.length % 16 || matrices.length !== colours.length * 4)
        throw Error('Incomplete forest instance data')
      transforms.array.set(matrices, offset * 16)
      // _COLOR_0 is a per-instance multiplier. Sunlit crowns can exceed 1.
      for (let i = 0; i < colours.length; i += 4)
        tints.setXYZ(offset++, colours[i], colours[i + 1], colours[i + 2])
    }
    instances += count
    const converted = exportGroup(tree, null, true, exportCutout())
    for (const part of converted.children) {
      // Supply the shared attributes directly instead of initialising a
      // second array of identity transforms for each mesh.
      const mesh = new T.InstancedMesh(part.geometry, part.material, 0)
      mesh.name = tree.recipe.species + ' ' + part.name
      mesh.count = count
      mesh.instanceMatrix = transforms
      if (part.name === 'leaf' || tree.recipe.asset === 'rock') mesh.instanceColor = tints
      group.add(mesh)
    }
  }
  if (!group.children.length || instances !== forest.plan.instances.length)
    throw Error('Forest buffers do not match the placement plan')
  if (ground?.geometry.attributes.trail) group.add(groundMesh(ground))
  // Give importers the same normal-map basis. The converted geometry may
  // share a normal buffer with the live model, so normalise a private copy.
  for (const { geometry } of group.children) {
    geometry.setAttribute('normal', geometry.attributes.normal.clone())
    tangentSpace(geometry)
  }
  if (ground && !ground.geometry.attributes.trail) group.add(gardenMesh(ground))
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js')
  return new GLTFExporter().parseAsync(group, { binary: true, includeCustomExtensions: true })
}
