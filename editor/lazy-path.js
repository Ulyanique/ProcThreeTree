const methods = ['prepare', 'frame', 'invalidate', 'release', 'snapshot', 'loadSky', 'pause', 'reset']

// Keep path tracing out of the startup chunk while preserving its synchronous editor-facing API.
export function createLazyPath({ defaults, loadPreview, createPreview }) {
  let engine = null
  let loading = null
  const path = { settings: { ...defaults } }

  for (const key of ['active', 'custom', 'running'])
    Object.defineProperty(path, key, { get: () => engine?.[key] ?? false })
  for (const method of methods) path[method] = (...args) => engine?.[method](...args)

  function load() {
    if (!loading) {
      loading = loadPreview()
        .then((preview) => {
          engine = createPreview(preview)
          Object.assign(engine.settings, path.settings)
          path.settings = engine.settings
          return engine
        })
        .catch((error) => {
          loading = null
          throw error
        })
    }
    return loading
  }

  return { path, load }
}
