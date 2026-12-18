import * as T from 'three'
import { vertex, trace, display } from './shaders.js'
export { defaults, groundNames, skyNames } from './options.js'

function pass(fragmentShader, additive = false) {
  const material = new T.ShaderMaterial({
    glslVersion: T.GLSL3,
    vertexShader: vertex,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
    blending: additive ? T.CustomBlending : T.NoBlending,
    blendEquation: T.AddEquation,
    blendSrc: T.OneFactor,
    blendDst: T.OneFactor,
  })
  const mesh = new T.Mesh(new T.PlaneGeometry(2, 2), material)
  mesh.frustumCulled = false
  return mesh
}
function texture(data) {
  const tex = new T.DataTexture(data, 2048, data.length / 8192, T.RGBAFormat, T.FloatType)
  tex.needsUpdate = true
  return tex
}
function set(mesh, values) {
  const uniforms = mesh.material.uniforms
  for (const [key, value] of Object.entries(values)) {
    if (!uniforms[key]) uniforms[key] = { value }
    else uniforms[key].value = value
  }
}

// Accumulate linear radiance and a sample counter per pixel. Each pass covers
// a strip of the image so edits and camera movements can interrupt a sample.
export function createTracer(renderer, tree, data) {
  const gl = renderer.getContext()
  if (
    !renderer.extensions.has('EXT_color_buffer_float') &&
    !renderer.extensions.has('EXT_color_buffer_half_float')
  )
    throw Error('Path tracing needs floating-point render targets.')
  const buffers = [data.boxes, data.faces, data.attributes]
  if (buffers.some((a) => a.length / 8192 > renderer.capabilities.maxTextureSize))
    throw Error('Tree exceeds GPU texture limits. Lower the mesh detail.')
  const [boxes, faces, attributes] = buffers.map(texture)
  const gather = pass(trace, true),
    output = pass(display)
  const target = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false })
  const size = new T.Vector2(),
    canvasSize = new T.Vector2()
  set(gather, {
    boxes,
    faces,
    attributes,
    bark: data.bark,
    vertices: data.vertices,
    nodeCount: data.nodeCount,
    resolution: size,
    iteration: 0,
    epsilon: Math.max(0.00001, (tree.parameters ?? tree.recipe).height * 0.000004),
  })
  set(output, { accumulation: target.texture, canvasSize, exposure: 1 })
  let count = 0,
    row = 0,
    fence = null,
    rows = 4
  function reset(camera, settings, light, panorama) {
    count = row = 0
    renderer.getDrawingBufferSize(canvasSize)
    size
      .copy(canvasSize)
      .multiplyScalar(
        Math.min(
          1,
          (settings.resolution || renderer.capabilities.maxTextureSize) /
            Math.max(canvasSize.x, canvasSize.y),
        ),
      )
      .round()
      .max(new T.Vector2(1, 1))
    target.setSize(size.x, size.y)
    rows = Math.max(1, Math.min(rows, Math.ceil(12000 / size.x)))
    camera.updateMatrixWorld()
    const { bark, leaf } = tree.maps
    set(gather, {
      camWorld: camera.matrixWorld,
      invProj: camera.projectionMatrixInverse,
      barkColor: bark.albedo,
      barkNormal: bark.normal,
      barkORM: bark.orm,
      leafColor: leaf.albedo,
      leafOpacity: tree.recipe.leafOpacity ?? 1,
      graphUnlit: !!tree.recipe.shader?.output?.unlit,
      leafNormal: leaf.normal,
      leafORM: leaf.orm,
      panorama: panorama ?? leaf.albedo,
      skyMode: settings.skyMode,
      floorMode: settings.floorMode,
      skyRotation: (settings.skyRotation * Math.PI) / 180,
      groundPower: settings.groundPower,
      bounces: settings.bounces,
      transmission: settings.transmission,
      indirect: settings.indirect,
      skyPower: light.sky * 0.58,
      sunPower: light.power,
      sunSize: Math.sin((settings.sunSize * Math.PI) / 180),
      sunDir: new T.Vector3().setFromSphericalCoords(
        1,
        ((90 - light.elevation) * Math.PI) / 180,
        (light.angle * Math.PI) / 180,
      ),
    })
    target.scissorTest = false
    renderer.setRenderTarget(target)
    const oldColor = renderer.getClearColor(new T.Color()),
      alpha = renderer.getClearAlpha()
    renderer.setClearColor(0, 0)
    renderer.clear()
    renderer.setClearColor(oldColor, alpha)
    renderer.setRenderTarget(null)
  }
  function show(camera, settings) {
    set(output, { exposure: 2 ** settings.exposure, denoise: settings.denoise })
    renderer.render(output, camera)
  }
  function advance(camera, settings) {
    if (fence) {
      const status = gl.clientWaitSync(fence, 0, 0)
      if (status === gl.TIMEOUT_EXPIRED) {
        rows = Math.max(1, Math.floor(rows * 0.72))
        return false
      }
      gl.deleteSync(fence)
      fence = null
      if (status === gl.WAIT_FAILED) throw Error('GPU could not finish a path tracing pass.')
      rows = Math.min(size.y, Math.ceil(rows * 1.36))
    }
    if (count >= settings.samples) return false
    set(gather, { iteration: count })
    target.scissorTest = true
    target.scissor.set(0, row, size.x, Math.min(size.y - row, rows))
    const auto = renderer.autoClear
    try {
      renderer.autoClear = false
      renderer.setRenderTarget(target)
      renderer.render(gather, camera)
    } finally {
      renderer.setRenderTarget(null)
      renderer.autoClear = auto
    }
    row += rows
    const complete = row >= size.y
    if (complete) {
      row = 0
      count++
      show(camera, settings)
    }
    fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    gl.flush()
    return complete
  }
  function dispose() {
    if (fence) gl.deleteSync(fence)
    for (const t of [boxes, faces, attributes, target]) t.dispose()
    for (const mesh of [output, gather]) {
      mesh.material.dispose()
      mesh.geometry.dispose()
    }
  }
  return {
    reset,
    advance,
    dispose,
    show,
    get samples() {
      return count
    },
    get dimensions() {
      return size.x + ' × ' + size.y
    },
    get progress() {
      return count + row / size.y
    },
  }
}
