import { install as playback } from './scene-play.js'
import { install as animation } from './scene-animator.js'
import { install as lighting } from './scene-lighting.js'
import { install as materials } from './scene-materials.js'
import { bakeMaterial } from './scene-materials-bake.js'
import { install as blueprints } from './scene-blueprints.js'
import { install as wind } from './scene-wind.js'
import { install as publish } from './scene-export.js'
import { install as roots } from './scene-root-network.js'
import { install as rocks } from './scene-rocks.js'
import { install as wood } from './scene-wood.js'
import runtime from './scene-blueprints-runtime.js?raw'
import windSource from '../src/wind.js?raw'
import zoneSource from './scene-wind.js?raw'
import lightingSource from './scene-lighting-bake.js?raw'
import grassSource from './scene-grass-shader.js?raw'
import mipsSource from '../src/foliage-mips.js?raw'
import { shaderEditor } from './shader/editor.js'

const $ = (id) => document.getElementById(id)

export function sceneComponents(ctx) {
  const menu = $('objectMenu')
  let point
  function show(x, y, p) {
    if (!ctx.editable()) return
    point = p
    menu.showPopover()
    menu.style.left = Math.max(0, Math.min(x, innerWidth - menu.offsetWidth - 4)) + 'px'
    menu.style.top = Math.max(0, Math.min(y, innerHeight - menu.offsetHeight - 4)) + 'px'
  }
  // Browsers dispatch contextmenu on either press or release. Wait for
  // pointerup to distinguish a click from an orbit on both platforms.
  let rightPress
  ctx.canvas.addEventListener('pointerdown', (e) => {
    rightPress =
      e.button === 2 && ctx.editable()
        ? { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false }
        : null
  })
  ctx.canvas.addEventListener('pointermove', (e) => {
    if (
      rightPress?.id === e.pointerId &&
      Math.hypot(e.clientX - rightPress.x, e.clientY - rightPress.y) > 4
    )
      rightPress.moved = true
  })
  ctx.canvas.addEventListener('pointercancel', () => {
    rightPress = null
  })
  ctx.canvas.addEventListener('pointerup', (e) => {
    if (e.button !== 2 || rightPress?.id !== e.pointerId) return
    const press = rightPress
    rightPress = null
    if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) <= 4 && ctx.editable())
      show(e.clientX, e.clientY, ctx.ground(e) ?? ctx.controls.target.clone())
  })
  ctx.canvas.addEventListener('contextmenu', (e) => {
    if (!ctx.editable()) return
    e.preventDefault()
    if (e.button === 2 && e.pointerType !== 'touch') return
    show(e.clientX, e.clientY, ctx.ground(e) ?? ctx.controls.target.clone())
  })
  $('sceneHierarchy').oncontextmenu = (e) => {
    if (e.target.matches('input')) return
    e.preventDefault()
    show(e.clientX, e.clientY, ctx.controls.target.clone())
  }
  $('addObject').onclick = () => {
    const rect = $('addObject').getBoundingClientRect()
    show(rect.left, rect.bottom, ctx.controls.target.clone())
  }
  ctx.menu = (name, add) => {
    const button = document.createElement('button')
    button.textContent = name
    button.setAttribute('role', 'menuitem')
    button.onclick = () => {
      menu.hidePopover()
      if (ctx.current().objects.length >= 2048) return ctx.notify('Maximum 2048 objects.')
      add(point.clone().clampScalar(-16384, 16384))
    }
    menu.append(button)
  }
  function mount(name, install) {
    const inspector = document.createElement('div'),
      toolbar = document.createElement('div')
    inspector.id = 'component-' + name
    toolbar.id = 'toolbar-' + name
    $('sceneComponents').append(inspector)
    $('sceneActions').append(toolbar)
    return install({ ...ctx, inspector, toolbar })
  }
  const play = mount('play', playback)
  const lights = mount('lights', lighting)
  const winds = mount('wind', wind)
  const animator = mount('animator', animation)
  const scripts = mount('scripts', blueprints)
  ctx.shaderEditor = shaderEditor
  const surfaces = mount('materials', materials)
  ctx.baked = lights.baked
  ctx.sources = {
    wind: windSource,
    zones: zoneSource,
    lighting: lightingSource,
    grass: grassSource,
    mips: mipsSource,
  }
  ctx.templates = null
  ctx.loadTemplates = async () => {
    if (ctx.templates) return ctx.templates
    const entries = Object.entries(
      // Non-eager: the ~250 KB of engine templates ship as separate files and load
      // only when a scene is exported for an engine.
      import.meta.glob('./engines/templates/*', { query: '?raw', import: 'default' }),
    )
    ctx.templates = Object.fromEntries(
      await Promise.all(entries.map(async ([path, load]) => [path.split('/').pop(), await load()])),
    )
    return ctx.templates
  }
  ctx.bakeMaterial = bakeMaterial
  ctx.runtimeSource = `(() => {\n${runtime.replace(/^export /gm, '')}\nreturn createRuntime\n})()`
  const exporter = mount('export', publish)
  const modules = [
    play,
    lights,
    winds,
    animator,
    scripts,
    surfaces,
    exporter,
    mount('roots', roots),
    mount('rocks', (options) => rocks({ ...options, placeRocks: ctx.placeProp })),
    mount('wood', wood),
  ]
  return {
    play,
    lights,
    surfaces,
    refresh() {
      for (const mod of modules) mod.refresh()
    },
    tick(time, dt) {
      for (const mod of modules) mod.tick?.(time, dt)
    },
    exit() {
      menu.hidePopover()
      for (const mod of modules) mod.exit?.()
    },
  }
}
