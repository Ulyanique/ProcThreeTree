import * as T from 'three'
import { createRootSite } from '../src/root-site.js'
import { generateMaps } from '../src/maps.js'
import { canvasMaterial, standaloneGroup } from './export.js'

const zAxis = new T.Vector3(0, 0, 1)
export function supportObjects(site, stoneMaps = new Map()) {
  const group = new T.Group()
  group.name = 'Site references'
  site.props.forEach(({ geometry, prop }, i) => {
    const stone = prop.kind === 'rock'
    const key = prop.stone + '/' + prop.seed
    if (stone && !stoneMaps.has(key))
      stoneMaps.set(key, generateMaps({ species: prop.stone, seed: prop.seed, resolution: 512 }))
    const maps = stoneMaps.get(key)
    const material = new T.MeshStandardMaterial({
      name: stone ? prop.stone : 'Support',
      color: stone ? 0xffffff : 0x929d9b,
      roughness: 0.94,
      side: T.DoubleSide,
      ...(maps
        ? { map: maps.albedo, normalMap: maps.normal, roughnessMap: maps.orm, aoMap: maps.orm }
        : {}),
      vertexColors: geometry.hasAttribute('color'),
      flatShading: prop.kind === 'mesh',
    })
    const mesh = new T.Mesh(geometry, material)
    mesh.name = 'Support ' + (i + 1) + ' ' + prop.name
    mesh.userData.siteIndex = i
    mesh.receiveShadow = mesh.castShadow = true
    group.add(mesh)
  })
  return group
}

export function placement(site) {
  return {
    units: 'metres',
    up: '+Y',
    origin: [0, 0, 0],
    order: 'column-major',
    ground: { normal: site.normal.toArray(), point: [0, -site.seat, 0] },
    props: site.props.map(({ matrix, prop }, index) => ({
      index,
      name: prop.name,
      kind: prop.kind,
      sourceToTree: matrix.toArray(),
      treeToSource: matrix.clone().invert().toArray(),
    })),
  }
}

// Standalone exporters still see just bark and foliage. Only the explicit
// assembly export adds reference meshes. Aligned export transforms vertices,
// including inverse-transpose normals, to handle rotated nonuniform scaling.
export async function siteGLB(model, sourceIndex = null) {
  const site = createRootSite(model.recipe.rootSite)
  const group = standaloneGroup(model)
  const layout = placement(site)
  try {
    if (sourceIndex != null) {
      const item = site.props[sourceIndex]
      if (item?.prop.kind !== 'mesh') throw Error('Select an imported prop.')
      const inverse = item.matrix.clone().invert()
      for (const mesh of group.children) {
        mesh.geometry = mesh.geometry.clone().applyMatrix4(inverse)
        mesh.geometry.computeBoundingBox()
      }
      group.userData.treegenPlacement = { ...layout, space: 'source', sourceIndex }
    } else {
      const supports = supportObjects(site)
      for (const child of supports.children)
        if (child.material.map) child.material = canvasMaterial(child.material)
      const box = new T.Box3().setFromObject(supports)
      for (const m of group.children) box.expandByObject(m)
      const size =
        2.35 *
        Math.max(1, Math.abs(box.min.x), Math.abs(box.min.z), Math.abs(box.max.x), Math.abs(box.max.z))
      const plane = new T.PlaneGeometry(size, size)
      plane.rotateX(-Math.PI / 2)
      const pos = plane.attributes.position
      for (let i = 0; i < pos.count; i++) pos.setY(i, site.floor(pos.getX(i), pos.getZ(i)))
      plane.computeVertexNormals()
      const ground = new T.Mesh(
        plane,
        new T.MeshStandardMaterial({ color: 0x868473, roughness: 1, side: T.DoubleSide }),
      )
      ground.name = 'Planting plane'
      supports.add(ground)
      group.add(supports)
      group.userData.treegenPlacement = { ...layout, space: 'tree' }
    }
    const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js')
    return await new GLTFExporter().parseAsync(group, { binary: true, includeCustomExtensions: true })
  } finally {
    site.dispose()
  }
}

export function sitePreview(scene, ground) {
  const mask = new T.Mesh(
    ground.shadow.geometry,
    new T.MeshBasicMaterial({
      colorWrite: false,
      side: T.DoubleSide,
      polygonOffset: true,
      polygonOffsetUnits: 8,
      polygonOffsetFactor: 1,
    }),
  )
  mask.name = 'Soil depth'
  mask.renderOrder = -5
  mask.visible = false
  scene.add(mask)
  const marker = new T.Box3Helper(new T.Box3(), 0x06ae83)
  marker.material.transparent = true
  marker.material.opacity = 0.72
  marker.visible = false
  scene.add(marker)
  let site,
    objects,
    selected = -1,
    active = false,
    key
  const stoneMaps = new Map()
  const home = [ground.grid, ground.shadow, ground.contact].map((o) => [
    o,
    o.position.clone(),
    o.quaternion.clone(),
  ])
  function highlight(index) {
    selected = index
    marker.visible = active && !!objects?.children[index]
    if (marker.visible) marker.box.setFromObject(objects.children[index], true)
  }
  function visible(show, force = false) {
    const enable = !!site && show
    if (enable === active && !force) return
    active = enable
    if (objects) objects.visible = active
    mask.visible = active
    for (const [o, pos, q] of home) {
      if (!active) {
        o.position.copy(pos)
        o.quaternion.copy(q)
      } else {
        o.position.set(0, -site.seat, 0).addScaledVector(site.normal, 0.001)
        o.quaternion.setFromUnitVectors(zAxis, site.normal)
      }
    }
    if (active) {
      mask.position.set(0, -site.seat, 0)
      mask.quaternion.copy(ground.grid.quaternion)
      ground.contact.position.set(0, site.seat > 0.01 ? -site.seat - 0.02 : 0.002, 0)
    }
    highlight(selected)
  }
  function update(model, show) {
    const config = model.recipe.rootSite
    const next = JSON.stringify(config)
    if (key === next) {
      for (const mesh of objects?.children ?? []) mesh.position.set(0, 0, 0)
      visible(show)
      return
    }
    key = next
    if (objects) {
      scene.remove(objects)
      for (const o of objects.children) o.material.dispose()
      site.dispose()
    }
    site = config ? createRootSite(config) : null
    const retained = new Set(site?.props.map(({ prop: p }) => p.stone + '/' + p.seed))
    for (const [id, maps] of stoneMaps)
      if (!retained.has(id)) {
        for (const texture of Object.values(maps)) texture.dispose()
        stoneMaps.delete(id)
      }
    objects = site ? supportObjects(site, stoneMaps) : null
    if (objects) scene.add(objects)
    visible(show, true)
  }
  function pick(ray) {
    if (!active) return null
    const hit = ray.intersectObjects(objects.children, false)[0]
    if (hit && hit.point.y >= site.floor(hit.point.x, hit.point.z) - 1e-4) return hit
    const point = ray.ray.intersectPlane(
      new T.Plane(site.normal, site.seat * site.normal.y),
      new T.Vector3(),
    )
    return point ? { point } : null
  }
  return {
    highlight,
    visible,
    update,
    pick,
    get site() {
      return site
    },
    get objects() {
      return objects
    },
  }
}
