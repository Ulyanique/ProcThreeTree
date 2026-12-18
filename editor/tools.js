import { shaderTools } from './shader/tools.js'
import { svg } from './icons.js'
import './tools.css'
import { limits, options, plantLimits } from '../src/rules.js'
import { integers } from '../src/designer.js'
import { natureLimits } from '../src/nature/catalog.js'
import { rockLimits } from '../src/rocks/catalog.js'
import { impostorLimits, impostorChoices, impostorSystems } from '../src/impostor-settings.js'
import { growthLimits, soils, terrain } from '../src/growth-settings.js'
import { deadStubLimits } from '../src/dead-stub-settings.js'
import { supportsDeadStubs } from './dead-stubs.js'
import { rootType } from '../src/root-growth.js'
import { siteStones, siteLimits, propKinds } from '../src/root-site.js'
import { createToolRegistry } from '../src/webmcp.js'
import { assetCatalog, assetVariants, findAssets } from '../src/catalog.js'

const choice = (values) => ({ type: typeof values[0], enum: values })
const number = (minimum, maximum, type = 'number') => ({ type, minimum, maximum })
const color = { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' }
const seed = number(0, 999999, 'integer')
const donor = {
  type: 'string',
  maxLength: 100,
  description: 'Native or exact name of a woody asset. Use lowercase native for reset.',
}

const fields = (source, fn) =>
  Object.fromEntries(Object.entries(source).map(([key, value]) => [key, fn(value, key)]))
const editable = {
  ...fields({ ...limits, ...natureLimits, ...rockLimits }, (_, key) => {
    const ranges = [limits, natureLimits, rockLimits].map((l) => l[key]).filter(Boolean)
    return number(
      Math.min(...ranges.map((r) => r[0])),
      Math.max(...ranges.map((r) => r[1])),
      integers.has(key) ? 'integer' : 'number',
    )
  }),
  ...fields(options, (vals) => choice(vals)),
  leafSource: donor,
  barkSource: donor,
  height: {
    ...number(0.001, 150),
    description:
      'Tree height in metres. Natural growth keeps the species leaf size and develops the crown. Base radius is independent.',
  },
  heightMode: {
    ...choice(options.heightMode),
    description:
      'Tree and shrub height response. Legacy scales canopies proportionally. Native gum blades keep their calibrated length in either mode.',
  },
  radius: number(0.002, limits.radius[1]),
  spread: number(0.01, 3),
  leaf: color,
  autumnColour: color,
  tips: color,
  bark: color,
  underside: color,
  variant: { type: 'string', maxLength: 40 },
  rootSite: {
    type: 'object',
    description:
      'Grow roots on a slope with optional support props. Metres, degrees, +Y up. A props list replaces the existing list. Set enabled to false to clear.',
    properties: {
      enabled: { type: 'boolean' },
      slope: number(0, 60),
      heading: number(0, 360),
      reach: number(0.3, 2.5),
      exposure: number(0, 1),
      branching: number(0, 1),
      props: {
        type: 'array',
        maxItems: siteLimits.props,
        items: {
          type: 'object',
          required: ['kind'],
          additionalProperties: false,
          properties: {
            kind: choice(propKinds),
            stone: choice(siteStones),
            name: { type: 'string', maxLength: 80 },
            seed,
            x: number(-200, 200),
            z: number(-200, 200),
            lift: number(-200, 200),
            width: number(0.001, 200),
            height: number(0.001, 200),
            depth: number(0.001, 200),
            pitch: number(-360, 360),
            yaw: number(-360, 360),
            roll: number(-360, 360),
            source: {
              type: 'object',
              description: 'For mesh only. Reuse packed geometry from an imported prop.',
              properties: { xyz: { type: 'string' }, tri: { type: 'string' } },
              required: ['xyz', 'tri'],
              additionalProperties: false,
            },
          },
        },
      },
    },
    additionalProperties: false,
  },
  deadStubs: {
    type: 'object',
    description: 'Broken branches on a generated trunk. Set amount to 0 to remove them.',
    properties: fields(deadStubLimits, ([lo, hi]) => number(lo, hi)),
    additionalProperties: false,
  },
}
function controls({ model }) {
  const item = assetCatalog.find((asset) => asset.name === model.species)
  return fields(
    Object.fromEntries(
      Object.entries(editable).filter(([key]) =>
        key === 'rootSite'
          ? model.habit !== 'uprooted' && !!rootType(model.species)
          : key === 'deadStubs'
            ? supportsDeadStubs(model)
            : Object.hasOwn(model, key) || key === 'variant',
      ),
    ),
    (schema, key) => {
      if (key === 'variant') return choice(item.variants)
      const range = plantLimits(model.species, key)
      if (range) return number(range[0], range[1], schema.type)
      return schema
    },
  )
}
const impostors = {
  system: choice(impostorSystems),
  grid: number(3, 13, 'integer'),
  tile: choice([32, 64, 96, 128, 192, 256, 384, 512, 768, 1024]),
  ...fields(impostorLimits, ([min, max, step]) => number(min, max, step === 1 ? 'integer' : 'number')),
  ...fields(impostorChoices, choice),
}
export function studioTools({
  themes,
  state,
  select,
  edit,
  preview,
  wind,
  grass,
  groundControls,
  impostor,
  forest,
  project,
  exportModel,
  getShader,
  setShader,
  lod,
  history,
}) {
  return createToolRegistry([
    ...shaderTools(getShader, setShader),
    {
      name: 'treegen_search',
      description:
        'Search the TreeGen catalogue by common name, botanical name, habitat or tags. Returns stable IDs. Use offset to page.',
      properties: {
        search: { type: 'string', maxLength: 120 },
        kind: choice([...Object.keys(assetVariants), 'bush']),
        limit: number(1, 30, 'integer'),
        offset: number(0, assetCatalog.length, 'integer'),
      },
      readOnly: true,
      run: async ({ search, kind, offset = 0, limit = 10 }) => {
        const { studyReference } = await import('../src/studies/index.js')
        const matches = findAssets({ search, kind })
        return {
          total: matches.length,
          offset,
          assets: matches.slice(offset, offset + limit).map(({ id, name, botanicalName, kind }) => ({
            id,
            name,
            botanicalName,
            kind,
            reference: studyReference(name).match,
          })),
        }
      },
    },
    {
      name: 'treegen_state',
      description:
        'Inspect the current view, recipe and wind. Set study to compare the base mesh with field references without editing it.',
      properties: { study: { type: 'boolean' } },
      readOnly: true,
      run: async ({ study } = {}) => {
        const result = state()
        if (study) {
          const { compareStudy } = await import('../src/studies/index.js')
          result.study = compareStudy(result.model)
        }
        return result
      },
    },
    {
      name: 'treegen_select',
      description:
        'Load an asset by ID from treegen_search in the model editor. This replaces the active model and can be undone.',
      properties: { id: number(0, assetCatalog.length - 1, 'integer'), seed },
      required: ['id'],
      run: ({ id, seed }, options) => select(assetCatalog[id], seed, options),
    },
    {
      name: 'treegen_edit',
      description:
        'Edit the selected model in one undo step. Use height in metres and six-digit hex colours. Limits depend on the species.',
      properties: editable,
      run: edit,
    },
    {
      name: 'treegen_controls',
      description:
        'Inspect edit fields, limits and variant choices for the current model. Use before treegen_edit.',
      readOnly: true,
      run: () => controls(state()),
    },
    {
      name: 'treegen_growth',
      description:
        'Simulate age and growing conditions on a tree. Set enabled false to remove the simulation.',
      properties: {
        ...fields(growthLimits, ([lo, hi]) => number(lo, hi, 'integer')),
        soil: choice(Object.keys(soils)),
        terrain: choice(Object.keys(terrain)),
        enabled: { type: 'boolean' },
      },
      run: ({ enabled = true, ...patch }, opts) => {
        const { model } = state()
        if (!assetCatalog.find((a) => a.name === model.species).isTree)
          throw Error('Select a tree first')
        return edit({ growth: enabled ? { ...model.growth, ...patch } : false }, opts)
      },
    },
    {
      name: 'treegen_impostor',
      description:
        'Configure the current model and bake a fresh impostor preview. Grid is the number of frames per side. Tile is pixels per frame.',
      properties: impostors,
      run: impostor,
    },
    {
      name: 'treegen_forest',
      description:
        'Generate a seeded forest in the editor from a catalogue search, or the current model if search and kind are omitted. Returns while generation runs. Check treegen_state before exporting.',
      properties: {
        seed,
        kind: choice(Object.keys(assetVariants)),
        search: { type: 'string', maxLength: 120 },
        count: number(1, 100000, 'integer'),
        preset: choice(['mobile', 'game', 'high']),
        speciesLimit: number(1, 6, 'integer'),
        variants: number(1, 3, 'integer'),
        spacing: number(0.6, 2),
        grouping: number(0, 1),
        variation: number(0, 1),
        relief: number(0, 1),
        trail: { type: 'boolean' },
      },
      run: forest,
    },
    {
      name: 'treegen_project',
      description:
        'Get the active TreeGen model or forest as a portable JSON recipe and a shareable editor link. No upload.',
      readOnly: true,
      run: project,
    },
    {
      name: 'treegen_lod',
      description:
        'Set the model detail profile, number of mesh levels and collider type. Return to the mesh preview.',
      properties: {
        profile: choice(['full', 'game', 'mobile']),
        count: number(1, 6, 'integer'),
        collision: choice(['none', 'trunk', 'branches']),
        format: choice(['glb', 'glb-scenes', 'gltf', 'obj']),
      },
      run: lod,
    },
    {
      name: 'treegen_history',
      description: 'Undo or redo one model edit using the editor history.',
      properties: { action: choice(['undo', 'redo']) },
      required: ['action'],
      run: history,
    },
    {
      name: 'treegen_export',
      description:
        'Prepare the export menu and highlight the requested download. The user makes the final choice in TreeGen. Use treegen_project for JSON.',
      properties: {
        format: choice([
          'glb',
          'gltf',
          'obj',
          'objFile',
          'engine',
          'nanite',
          'fbx',
          'usdz',
          'ply',
          'stl',
          'ptt',
          'leafTransforms',
          'bundle',
          'maps',
          'atlas',
          'rig',
          'shaderWind',
          'shaderGraph',
          'roblox',
          'snap',
          'forestBuffers',
          'forestGLB',
          'tileGLB',
          'tileMaps',
        ]),
      },
      required: ['format'],
      run: ({ format }) => exportModel(format),
    },
    {
      name: 'treegen_preview',
      description: 'Switch between mesh and baked impostor views of the active model.',
      properties: { view: choice(['mesh', 'impostor']) },
      required: ['view'],
      run: ({ view }, opts) => preview(view, opts),
    },
    {
      name: 'treegen_wind',
      description:
        'Control live shader wind on the model. Direction in degrees. Flutter moves leaf tips.',
      properties: {
        enabled: { type: 'boolean' },
        strength: number(0, 2),
        flutter: number(0, 2),
        flutterHz: number(0, 12),
        speed: number(0, 3),
        direction: number(0, 360),
      },
      run: wind,
    },
    {
      name: 'treegen_grass',
      description:
        'Design grass and soil tiles or set applyToForest to apply them to a ready forest. Export stays under user control.',
      properties: { ...groundControls, applyToForest: { type: 'boolean' } },
      run: grass,
    },
    {
      name: 'treegen_themes',
      description: 'List editor theme IDs, palettes and the current preference.',
      readOnly: true,
      run: themes.state,
    },
    {
      name: 'treegen_set_theme',
      description:
        'Set and remember the editor palette. System follows the device appearance. Leaves scene lighting and materials alone.',
      properties: { theme: choice(themes.state().choices.map((c) => c.id)) },
      required: ['theme'],
      run: ({ theme }) => {
        themes.select(theme)
        return themes.state()
      },
    },
  ])
}

export function connectStudio(api) {
  const registry = studioTools(api)
  window.treeGenStudio = Object.freeze({ list: registry.list, call: registry.call })
  const box = document.getElementById('webmcp')
  const status = document.getElementById('webmcpStatus')
  const $ = (id) => document.getElementById(id)
  const panel = $('browserTools')
  const search = $('toolFilter')
  const tools = registry.list()
  $('localTools').textContent =
    tools.length + ' tools are also available through window.treeGenStudio on this page.'
  const rows = tools.map((tool) => {
    const row = document.createElement('details')
    const title = document.createElement('summary')
    title.innerHTML =
      '<code>' +
      tool.name +
      '</code><small>' +
      (tool.annotations.readOnlyHint ? 'Read only' : 'Editor') +
      '</small>' +
      svg('ChevronDown')
    const summary = document.createElement('p'),
      schema = document.createElement('pre')
    summary.textContent = tool.description
    schema.textContent = JSON.stringify(tool.inputSchema, null, 2)
    row.append(title, summary, schema)
    $('toolList').append(row)
    return row
  })
  search.oninput = () => {
    for (const row of rows)
      row.hidden = !row.textContent.toLowerCase().includes(search.value.trim().toLowerCase())
  }
  $('openTools').onclick = $('projectTools').onclick = () => {
    $('projects').close()
    search.value = ''
    search.oninput()
    panel.showModal()
  }
  $('closeTools').onclick = () => panel.close()
  panel.onkeydown = (e) => e.stopPropagation()
  const context = document.modelContext ?? navigator.modelContext
  if (!context?.registerTool) {
    status.textContent = 'Unavailable in this browser'
    return
  }
  let stop
  async function connect() {
    box.disabled = true
    if (box.checked) {
      status.textContent = 'Connecting…'
      try {
        stop = await registry.register(context)
        status.textContent = registry.list().length + ' browser tools active'
      } catch {
        box.checked = false
        status.textContent = 'Could not register tools'
      }
    } else {
      stop?.()
      stop = null
      status.textContent = 'Browser tools off'
    }
    box.disabled = false
  }
  box.onchange = () => {
    try {
      localStorage.setItem('tree-webmcp', box.checked ? 'on' : 'off')
    } catch {}
    connect()
  }
  box.checked = true
  try {
    box.checked = localStorage.getItem('tree-webmcp') !== 'off'
  } catch {}
  const ready = connect()
  context.waitForToolsUntil?.(ready)
}
