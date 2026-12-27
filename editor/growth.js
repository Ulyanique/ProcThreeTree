import { growthDefaults, growthLimits, growthSettings, soils, terrain } from '../src/growth-settings.js'
import { waterCapacity, sources } from '../src/studies/sources.js'
import { simulateGrowth } from '../src/growth.js'
import { choice, slider } from './controls.js'
import { svg } from './icons.js'
import './growth.css'

const choices = (list) => Object.keys(list).map((key) => [key, key[0].toUpperCase() + key.slice(1)])
const iconButton = (icon, name) => `<button title="${name}" aria-label="${name}">${svg(icon)}</button>`

export function growthFromURL(params) {
  if (!params.has('age')) return
  const site = {}
  for (const key of Object.keys(growthDefaults)) {
    if (params.has(key)) site[key] = growthLimits[key] ? Number(params.get(key)) : params.get(key)
  }
  try {
    return growthSettings(site)
  } catch {
    // Malformed shared URLs should still open the original specimen.
    return undefined
  }
}

// A local draft keeps the history snapshots and worker inputs immutable.
// Forests share the site controls but rebuild their model pool only on edits.
export function growthPanel(root, target, { change, begin, commit, forest = false }) {
  const panel = document.createElement('section')
  panel.className = 'growth'
  const id = forest ? 'forestGrowth' : 'growth'
  panel.innerHTML = `<button class="growthToggle" role="switch" id="${id}" aria-checked="${!!target.growth}">
    ${svg('Sprout')}Tree growth<span></span></button><div class="site"></div>`
  root.append(panel)
  const toggle = panel.firstElementChild,
    site = panel.lastElementChild
  const draft = { ...(target.growth ?? growthDefaults) }
  site.hidden = !target.growth
  let token = 0,
    playing = false,
    play,
    chart,
    speed
  function pause() {
    token++
    playing = false
    if (play) {
      play.innerHTML = svg('Play') + 'Grow'
      play.setAttribute('aria-pressed', 'false')
    }
  }
  function update() {
    const ref = waterCapacity[draft.soil]
    storage.textContent = 'Model water store · ' + soils[draft.soil].capacity + ' mm at full rooting. '
    if (ref) {
      const a = document.createElement('a')
      a.href = sources.soil[1]
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
      a.style.color = 'var(--accent)'
      a.textContent = 'FAO · ' + ref.join('–') + ' mm per metre of ' + draft.soil
      storage.append(a, '. Root depth is unspecified.')
    } else storage.append('No matching soil texture in the FAO table.')
    if (!chart || !target.growth) return
    const data = simulateGrowth(target, { history: true })
    chart.title =
      'Estimated base diameter ' +
      (200 * data.radius).toFixed(1) +
      ' cm · Soil moisture ' +
      Math.round(data.moisture * 100) +
      '%'
    const end = Math.max(50, Math.ceil(draft.age / 50) * 50)
    const points = data.years.map(({ year, height }) => [
      (year / end) * 260,
      40 - (36 * height) / (target.height * 1.1),
    ])
    const [x, y] = points.at(-1)
    chart.innerHTML = `<div><strong>${data.stage}</strong><span>${Math.round(data.vigour * 100)}% vigour</span></div>
      <svg viewBox="0 0 264 44" role="img" aria-label="Height growth over ${draft.age} years">
        <path d="M0 40H260 M0 22H260 M0 4H260" stroke="var(--line)" stroke-width="1"/>
        <path d="M0 40L${points.join(' ')}V40Z" fill="currentColor" opacity=".1"/>
        <path d="M0 40L${points.join(' ')}" fill="none" stroke="currentColor" stroke-width="1.8"/>
        <circle cx="${x}" cy="${y}" r="3" fill="currentColor"/>
      </svg>
      <div><span>${data.height.toFixed(2)} m · +${(data.increment * 100).toFixed(1)} cm/yr</span><span>${end} yr</span></div>`
  }
  function submit(done, playback = false) {
    target.growth = growthSettings(draft)
    update()
    return change(done, playback)
  }
  toggle.onclick = () => {
    pause()
    begin?.()
    site.hidden = !site.hidden
    toggle.setAttribute('aria-checked', String(!site.hidden))
    if (site.hidden) {
      delete target.growth
      change(true)
    } else {
      appendHabitat()
      submit(true)
    }
  }
  function value(label, key, unit = '') {
    return slider(
      site,
      label,
      key,
      1,
      unit,
      draft,
      growthLimits[key],
      (v, done) => {
        pause()
        if (done && draft[key] !== v) begin?.()
        draft[key] = v
        submit(done)
      },
      begin,
      commit,
    )
  }
  function menu(label, key, list) {
    choice(site, label, draft[key], choices(list), (v) => {
      pause()
      begin?.()
      draft[key] = v
      submit(true)
    })
  }
  if (!forest) {
    chart = document.createElement('div')
    chart.className = 'growthChart'
    site.append(chart)
  }
  const showAge = value('Age', 'age', 'yr')
  if (!forest) {
    const controls = document.createElement('div')
    controls.className = 'timeControls'
    controls.innerHTML = `${iconButton('RotateCcw', 'Return to year one')}<button class="advance" id="playGrowth"></button>
    <select aria-label="Years per step"><option value="1">1 yr / step</option><option value="5">5 yr / step</option><option value="10">10 yr / step</option></select>`
    site.append(controls)
    const [restart, advance, interval] = controls.children
    play = advance
    speed = interval
    restart.onclick = () => {
      pause()
      begin()
      draft.age = 1
      showAge()
      submit(true)
    }
    play.onclick = async () => {
      if (playing) return pause()
      begin()
      const run = ++token
      playing = true
      play.innerHTML = svg('Pause') + 'Pause'
      play.setAttribute('aria-pressed', 'true')
      if (draft.age === growthLimits.age[1]) draft.age = 1 - Number(speed.value)
      // At most one tree build per step. Slow machines wait for the previous
      // mesh and both materials, without accumulating a queue of old ages.
      while (run === token && panel.isConnected) {
        draft.age = Math.min(growthLimits.age[1], draft.age + Number(speed.value))
        showAge()
        await submit(true, true)
        if (draft.age === growthLimits.age[1] || run !== token) break
        await new Promise((resolve) => setTimeout(resolve, 500))
      }
      if (run === token) pause()
    }
    pause()
  }
  menu('Soil', 'soil', soils)
  const storage = document.createElement('p')
  site.append(storage)
  let habitatRequested = false
  async function appendHabitat() {
    if (forest || !target.species || habitatRequested) return
    habitatRequested = true
    try {
      const { studyReference } = await import('../src/studies/index.js')
      const habitat = studyReference(target.species).habitat
      if (!habitat || !site.isConnected) return
      if (site.hidden) {
        habitatRequested = false
        return
      }
      const ranks = ['light', 'moisture', 'nutrients'].filter((key) => habitat[key] != null)
      if (!ranks.length) return
      const p = document.createElement('p')
      const a = document.createElement('a')
      a.href = sources.habitat[1]
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
      a.style.color = 'var(--accent)'
      a.textContent = 'European site indicators'
      p.append(
        a,
        ' · ' +
          ranks.map((k) => k + ' ' + habitat[k] + '/' + (k === 'moisture' ? 12 : 9)).join(' · ') +
          '. These ranks describe habitat and do not convert directly to slider values.',
      )
      site.append(p)
    } catch {
      habitatRequested = false
    }
  }
  menu('Terrain', 'terrain', terrain)
  value('Water / week', 'water', 'mm')
  value('Sunlight', 'sunlight', '%')
  value('Light direction', 'sunAngle', '°')
  value('Soil fertility', 'fertility', '%')
  value('Wind exposure', 'wind', '%')
  const help = document.createElement('p')
  help.textContent = forest
    ? 'Applies to tree models only. Ground relief and spacing stay fixed.'
    : 'Height and radius below set the adult baseline. The curve estimates seasonal growth from year one.'
  site.append(help)
  update()
  if (!site.hidden) appendHabitat()
  return {
    pause,
    update,
    get playing() {
      return playing
    },
  }
}
