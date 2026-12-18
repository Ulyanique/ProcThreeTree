import * as T from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import TraceWorker from './worker.js?worker&inline'
import { traceInput } from './bvh.js'
import { createTracer } from './renderer.js'
import { defaults } from './options.js'

// A single viewport and WebGL context are shared with the interactive scene.
// Only geometry changes invalidate the worker's acceleration data.
export function pathPreview(renderer, camera, light, report, fail, redraw = () => {}) {
  let worker,
    geometry,
    tracer,
    panorama,
    resumeAt,
    stale = true,
    paused = false
  const settings = { ...defaults }
  function release() {
    worker?.terminate()
    worker = geometry = null
    tracer?.dispose()
    tracer = null
    paused = false
  }
  function prepare(tree) {
    const g = tree.children[0].geometry
    if (g === geometry) return
    release()
    geometry = g
    report('Building scene…', 0)
    try {
      if (renderer.capabilities.maxTextureSize < 2048) throw Error('This GPU cannot fit the scene.')
      if (tree.stats.triangles > 1500000)
        throw Error('Reduce detail or leaf density to trace this tree.')
      worker = new TraceWorker()
      worker.onmessage = ({ data }) => {
        if (geometry !== g) return
        worker.terminate()
        worker = null
        if (data.error) return fail(data.error)
        try {
          tracer = createTracer(renderer, tree, data)
          invalidate()
          redraw()
        } catch (error) {
          fail(error.message)
        }
      }
      worker.onerror = (e) => {
        e.preventDefault()
        if (geometry === g) fail('Unable to build the path tracing scene.')
      }
      worker.postMessage(traceInput(tree))
    } catch (error) {
      fail(error.message)
    }
  }
  function invalidate() {
    stale = true
    resumeAt = performance.now() + 125
    paused = false
    if (tracer) report('Preparing…', 0)
  }
  function progress() {
    const value = tracer.samples
    report(
      (paused ? 'Paused · ' : '') + value + ' / ' + settings.samples + ' spp · ' + tracer.dimensions,
      tracer.progress / settings.samples,
    )
  }
  function frame() {
    if (!tracer || paused || performance.now() < resumeAt) return
    try {
      if (stale) {
        tracer.reset(camera, settings, light, panorama)
        stale = false
        progress()
      }
      if (tracer.samples < settings.samples) {
        tracer.advance(camera, settings)
        progress()
      }
    } catch (error) {
      fail(error.message)
    }
  }
  function snapshot() {
    if (!tracer?.samples || stale) throw Error('Wait for one full path tracing sample.')
    tracer.show(camera, settings)
  }
  async function loadSky(file) {
    const url = URL.createObjectURL(file)
    try {
      const hdr = /\.hdr$/i.test(file.name)
      const tex = await (hdr ? new HDRLoader() : new T.TextureLoader()).loadAsync(url)
      if (
        tex.image.width > renderer.capabilities.maxTextureSize ||
        tex.image.height > renderer.capabilities.maxTextureSize
      ) {
        tex.dispose()
        throw Error('Panorama exceeds the maximum GPU texture size.')
      }
      if (!hdr) tex.colorSpace = T.SRGBColorSpace
      tex.wrapS = T.RepeatWrapping
      tex.minFilter = T.LinearFilter
      tex.generateMipmaps = false
      panorama?.dispose()
      panorama = tex
      settings.skyMode = 5
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  return {
    settings,
    prepare,
    frame,
    invalidate,
    release,
    snapshot,
    loadSky,
    get active() {
      return !!geometry
    },
    get custom() {
      return !!panorama
    },
    get running() {
      return !!tracer && !paused && (stale || tracer.samples < settings.samples)
    },
    pause() {
      if (!tracer || stale || !tracer.samples || tracer.samples === settings.samples) return
      paused = !paused
      // Resume accumulation without resetting the existing samples.
      if (!paused) redraw()
      progress()
    },
    reset() {
      Object.assign(settings, defaults)
    },
  }
}
