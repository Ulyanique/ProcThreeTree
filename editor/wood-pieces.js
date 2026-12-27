import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { endGrain, splitWood } from './wood-cut.js'
import { ageWood } from './wood-age.js'
import { settleWood } from './wood-physics.js'
import { logProfile } from './wood-profile.js'
import { randomStream } from './scene-terrain.js'

const up = new T.Vector3(0, 1, 0)
const centerOf = (ring) => ring.reduce((p, v) => p.add(v), new T.Vector3()).divideScalar(ring.length)

// Sample the real surface instead of balancing round wood on empty box corners.
function woodSupports(group, trunk) {
  const directions = [up, up.clone().negate()]
  for (let i = 0; i < 40; i++) {
    const y = (i + 0.5) / 20 - 1
    const r = Math.sqrt(1 - y * y)
    directions.push(new T.Vector3(r * Math.cos(i * 2.4), y, r * Math.sin(i * 2.4)))
  }
  const points = directions.map(() => new T.Vector3())
  const maxima = directions.map(() => -Infinity)
  const p = new T.Vector3()
  for (const mesh of group.children) {
    if (mesh.userData.woodKind === 'leaves') continue
    const positions = mesh.geometry.attributes.position
    for (let i = 0; i < positions.count; i++) {
      p.fromBufferAttribute(positions, i)
      for (let j = 0; j < directions.length; j++) {
        const dot = p.dot(directions[j])
        if (dot > maxima[j]) {
          maxima[j] = dot
          points[j].copy(p)
        }
      }
    }
  }
  // Limbs give way under the weight of the trunk. Treated as rigid, their tips hold a felled
  // crown metres above the ground.
  if (trunk) {
    const half = trunk.size.toArray()
    const { long } = trunk
    const u = (long + 1) % 3,
      v = (long + 2) % 3
    const width = Math.max(half[u], half[v])
    for (const point of points) {
      const at = point.toArray()
      const reach = Math.hypot(at[u], at[v])
      if (reach > width) {
        const give = (width + (reach - width) * 0.22) / reach
        at[u] *= give
        at[v] *= give
      }
      at[long] = Math.min(half[long], Math.max(-half[long], at[long]))
      point.fromArray(at)
    }
  }
  return [...new Map(points.map((p) => [p.toArray().join(), p])).values()]
}

export function piece(group, name, fixed = false, parent, local = false) {
  const box = new T.Box3().setFromObject(group, true)
  const position = box.getCenter(new T.Vector3())
  const halfSize = box.getSize(new T.Vector3()).multiplyScalar(0.5)
  const crown = group.children.some((m) => m.userData.woodKind === 'leaves')
  let trunk
  // A crown-sized OBB balances on the stump forever. Approximate the trunk
  // for inter-piece contacts and inertia, retaining the full crown for ground.
  if (local && !group.userData.fallen) {
    // Wrap the box around the wood that was cut, not the branches around it.
    const { geometry } = group.children.findLast((m) => m.userData.woodKind === 'end')
    geometry.computeBoundingBox()
    const normal = new T.Vector3().fromBufferAttribute(geometry.attributes.normal, 0).toArray()
    const long = [0, 1, 2].reduce((a, b) => (Math.abs(normal[b]) > Math.abs(normal[a]) ? b : a))
    const [low, high, capLow, capHigh] = [
      box.min,
      box.max,
      geometry.boundingBox.min,
      geometry.boundingBox.max,
    ].map((v) => v.toArray())
    const limbed = [0, 1, 2].some(
      (i) => i !== long && high[i] - low[i] > 1.8 * Math.max(0.02, capHigh[i] - capLow[i]),
    )
    if (limbed) {
      if (normal[long] < 0) low[long] = capLow[long]
      else high[long] = capHigh[long]
      const half = (high[long] - low[long]) / 2
      for (const i of [0, 1, 2]) {
        if (i === long) continue
        const size = Math.min(half * 0.3, capHigh[i] - capLow[i]) / 2
        const middle = (capLow[i] + capHigh[i]) / 2
        low[i] = middle - size
        high[i] = middle + size
      }
      position.fromArray(low.map((v, i) => (v + high[i]) / 2))
      halfSize.fromArray(low.map((v, i) => (high[i] - v) / 2))
      trunk = { size: halfSize, long }
    }
  } else if (crown || group.userData.fallen) {
    const section = group.children.findLast((m) => m.userData.woodKind === 'end')
    if (section) {
      const cut = new T.Box3().setFromObject(section, true)
      if (
        group.userData.fallen ||
        (cut.max.y - cut.min.y < halfSize.y * 0.3 && cut.max.y < position.y)
      ) {
        position.x = (cut.min.x + cut.max.x) / 2
        position.z = (cut.min.z + cut.max.z) / 2
        halfSize.x = Math.min(halfSize.y * 0.3, (cut.max.x - cut.min.x) / 2)
        halfSize.z = Math.min(halfSize.y * 0.3, (cut.max.z - cut.min.z) / 2)
        trunk = { size: halfSize, long: 1 }
        // Jagged faces interlock. Keep the collision proxy above the tallest
        // splinter so initial overlap doesn't launch the crown upwards.
        if (group.userData.fallen) {
          halfSize.y = Math.max(halfSize.y * 0.65, position.y - cut.max.y)
        }
      }
    }
  }
  for (const mesh of group.children) mesh.geometry.translate(-position.x, -position.y, -position.z)
  const quaternion = parent?.quaternion.clone() ?? new T.Quaternion()
  if (parent) position.applyQuaternion(quaternion).add(parent.position)
  return {
    group,
    name,
    fixed,
    ...(parent?.damage && { damage: parent.damage }),
    halfSize,
    position,
    quaternion,
    supports: woodSupports(group, trunk),
  }
}

export function pickWood(ray, stage, tool) {
  return ray
    .intersectObject(stage)
    .find(
      ({ object }) =>
        object.visible &&
        object.material.visible &&
        (tool !== 'saw' || object.userData.woodKind !== 'leaves'),
    )
}

export function saw(item, point, normal, record) {
  const inverse = item.quaternion.clone().invert()
  const plane = new T.Plane().setFromNormalAndCoplanarPoint(
    normal.clone().applyQuaternion(inverse),
    point.clone().sub(item.position).applyQuaternion(inverse),
  )
  return separate(item, plane, record, false, point.clone().sub(item.position).applyQuaternion(inverse))
}

export function separate(item, plane, record, fractured = false, at = true) {
  const halves = splitWood(item.group, plane, fractured, at)
  if (!halves) return null
  const parts = halves.map((group) =>
    piece(group, fractured ? 'Fallen tree' : 'Cut wood', false, item, !!halves.at),
  )
  record?.([...plane.normal.toArray(), plane.constant], halves.at?.toArray())
  if (item.fixed || fractured) {
    const lower = fractured || parts[0].position.y >= parts[1].position.y ? parts[1] : parts[0]
    lower.fixed = true
    lower.name = 'Stump'
  }
  return parts
}

// Reuse actual growth rings and UVs instead of approximating the tree with cylinders.
export function harvest(tree, material, scale, sticks, length, count, ground = () => 0, transform) {
  const { attributes, lodGrids: grids, rigLinks } = tree.children[0].geometry
  const candidates = []
  const grain = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.83, name: 'End grain' })
  let offset = 0
  for (let i = 0; i < grids.length; i += 3) {
    const rows = grids[i],
      sides = grids[i + 1],
      level = grids[i + 2]
    const base = offset
    offset += (rows + 1) * (sides + 1)
    if (!rows || sides < 3 || (sticks ? level < 1 || level > 2 || rigLinks?.[i] < 0 : level !== 0))
      continue
    const ring = (row) =>
      Array.from({ length: sides }, (_, j) =>
        new T.Vector3()
          .fromBufferAttribute(attributes.position, base + row * (sides + 1) + j)
          .multiply(scale),
      )
    let start = 0
    let first = ring(0)
    for (let row = 1; row <= rows; row++) {
      const last = ring(row)
      const a = centerOf(first),
        b = centerOf(last)
      const size = a.distanceTo(b)
      if (size < length && row !== rows) continue
      const radius = a.distanceTo(first[0])
      if (size > Math.min(length * 0.35, 0.35) && radius > 0.003) {
        candidates.push({
          base,
          sides,
          first,
          last,
          start,
          row,
          direction: b.sub(a).normalize(),
          score: sticks ? (size * Math.min(radius, 0.06)) / Math.max(1, radius / 0.06) : radius,
        })
      }
      start = row
      first = last
    }
  }
  const pieces = []
  const rand = randomStream(tree.recipe.seed)
  const chips = randomStream(tree.recipe.seed ^ 0x5521)
  for (const section of candidates.sort((a, b) => b.score - a.score).slice(0, count)) {
    const { geometry, ends, sides, rings } = logProfile(attributes, section, scale, sticks, chips)
    const group = new T.Group()
    const bark = new T.Mesh(geometry, material)
    bark.userData.woodKind = 'bark'
    group.add(bark)
    for (const [i, ring] of ends.entries()) {
      const caps = endGrain([ring], up)
      if (!caps) continue
      const cap = new T.Mesh(caps[i], grain)
      cap.userData.woodKind = 'end'
      group.add(cap)
      caps[1 - i].dispose()
    }
    const item = piece(group, sticks ? 'Stick' : 'Log')
    // Sample the middle as well as the convex hull: bent sticks can rest
    // across a ridge with both ends overhanging the ground.
    const points = geometry.attributes.position
    for (let j = 0; j <= Math.min(6, rings); j++) {
      const ring = Math.round((j * rings) / Math.min(6, rings)) * (sides + 1)
      for (let k = 0; k < Math.min(12, sides); k++) {
        const vertex = ring + Math.floor((k * sides) / Math.min(12, sides))
        item.supports.push(new T.Vector3().fromBufferAttribute(points, vertex))
      }
    }
    item.quaternion.setFromEuler(new T.Euler(0, (rand() - 0.5) * 0.24, Math.PI / 2, 'YXZ'))
    pieces.push(transform ? transform(item) : item)
  }
  if (!pieces.length) throw Error('No suitable sections. Try a shorter length or a different tree.')
  // Lay out a loose windrow using each section's rotated footprint. No piece
  // starts above another, so moving the largest log won't leave a stack aloft.
  const bounds = pieces.map(({ halfSize, quaternion }) =>
    new T.Box3(halfSize.clone().negate(), halfSize.clone()).applyMatrix4(
      new T.Matrix4().makeRotationFromQuaternion(quaternion),
    ),
  )
  const gap = sticks ? 0.08 : 0.25
  let z = -bounds.reduce((sum, b) => sum + b.max.z - b.min.z + gap, 0) / 2
  pieces.forEach((p, i) => {
    const box = bounds[i]
    const x = (rand() - 0.5) * length * 0.6
    p.position.set(x, -Infinity, z - box.min.z + gap / 2)
    z += box.max.z - box.min.z + gap
    const v = new T.Vector3()
    for (const point of p.supports) {
      v.copy(point).applyQuaternion(p.quaternion)
      p.position.y = Math.max(p.position.y, ground(x + v.x, p.position.z + v.z) - v.y)
    }
    p.position.y += 0.15 + rand() * 0.25
  })
  return pieces
}

export function simulate(pieces, options = {}) {
  const bodies = pieces.map(({ position, quaternion, halfSize, fixed, supports, motion, fall }) => ({
    position: position.toArray(),
    quaternion: quaternion.toArray(),
    halfSize: halfSize.toArray(),
    fixed,
    supports,
    ...motion,
    fall,
  }))
  // Trees are tall, so a true one g reads as slow motion at this scale.
  options = { gravity: 22, ...options }
  let frames = settleWood(bodies, options)
  // Low limbs can spring a fractured crown upright. Try other seeded falls
  // only for the original crown/stump pair, never for a pile of cut pieces.
  if (pieces.length === 2 && pieces[0].group?.userData.fallen && !pieces[0].fixed && pieces[1].fixed) {
    const upright = (bake) => {
      const [x, , z] = bake.at(-1)[0].quaternion
      return 1 - 2 * (x * x + z * z)
    }
    for (let i = 1; i <= 3 && upright(frames) > 0.85; i++) {
      const attempt = settleWood(bodies, { ...options, seed: (options.seed ?? 1) + i })
      if (upright(attempt) < upright(frames)) frames = attempt
    }
  }
  return frames
}

export function showAge(item, years, seed) {
  const group = ageWood(item.group, years, seed, item.damage)
  if (item.damage) {
    group.userData.damage = item.damage
    for (const mesh of group.children) {
      if (mesh.userData.woodKind === 'leaves') continue
      const { fire, moisture } = item.damage
      if (fire) {
        // Roughness spreads the reflection; only specular intensity removes it.
        const char = new T.MeshPhysicalMaterial()
        const { defines } = char
        T.MeshStandardMaterial.prototype.copy.call(char, mesh.material)
        char.defines = defines
        char.specularIntensity = moisture
        mesh.material.dispose()
        mesh.material = char
      }
      mesh.material.roughness *= 1 - 0.64 * moisture
    }
  }
  group.name = item.name
  group.position.copy(item.position)
  group.quaternion.copy(item.quaternion)
  return group
}

// Flatten the posed pieces into a handful of draws. The editable session stays intact.
export async function woodGLB(groups, placement) {
  const inverse =
    placement &&
    new T.Matrix4()
      .makeRotationFromEuler(new T.Euler(...placement.rotation))
      .scale(new T.Vector3(...placement.scale))
      .invert()
  const batches = new Map()
  const result = new T.Group()
  result.name = 'Deadwood'
  for (const group of groups) {
    group.updateMatrix()
    const matrix = inverse ? group.matrix.clone().premultiply(inverse) : group.matrix
    for (const part of group.children) {
      const name = part.userData.exposedTimber ? 'Timber' : part.userData.woodKind
      const key = name + JSON.stringify(group.userData.damage)
      if (!batches.has(key)) batches.set(key, { name, material: part.material, geometries: [] })
      const geometry = part.geometry.clone().applyMatrix4(matrix)
      for (const name of Object.keys(geometry.attributes))
        if (!['position', 'normal', 'color', 'uv'].includes(name)) geometry.deleteAttribute(name)
      batches.get(key).geometries.push(geometry)
    }
  }
  try {
    for (const { name, material, geometries } of batches.values()) {
      const merged = mergeGeometries(geometries)
      if (!merged) throw Error('Incompatible piece attributes.')
      const mesh = new T.Mesh(merged, material)
      mesh.name = name
      result.add(mesh)
    }
    const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js')
    return new Uint8Array(await new GLTFExporter().parseAsync(result, { binary: true }))
  } finally {
    for (const { geometries } of batches.values()) for (const g of geometries) g.dispose()
    for (const mesh of result.children) mesh.geometry.dispose()
  }
}
