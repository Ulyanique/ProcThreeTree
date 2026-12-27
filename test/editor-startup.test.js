import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const [html, app, themes, themePicker, startupCss, upstream] = await Promise.all([
  readFile(new URL('../editor/index.html', import.meta.url), 'utf8'),
  readFile(new URL('../editor/app.js', import.meta.url), 'utf8'),
  readFile(new URL('../editor/themes.css', import.meta.url), 'utf8'),
  readFile(new URL('../editor/themes.js', import.meta.url), 'utf8'),
  readFile(new URL('../editor/startup.css', import.meta.url), 'utf8'),
  readFile(new URL('../scripts/check-upstream.js', import.meta.url), 'utf8'),
])

test('initial load has a standalone accessible status until the first rebuild settles', () => {
  assert.match(html, /id="startupLoader" role="status" aria-live="polite"/)
  assert.match(html, /href="\.\/startup\.css"/)
  assert.match(html, /Preparing your workspace/)
  assert.match(startupCss, /#startupLoader\[hidden\]\s*\{\s*display:\s*none;/)
  assert.match(app, /const finishStartup = \(\) => \{[\s\S]*?loader\.hidden = true/)
  assert.match(app, /rebuild\(true\)/)
  assert.match(app, /busy\(false\)\s*finishStartup\(\)/)
})

test('all existing theme IDs remain available but resolve to grayscale UI tokens', () => {
  assert.match(themePicker, /\['light', 'Grove', 'light'\]/)
  assert.match(themePicker, /\['christmas', 'Christmas', 'light', 'season'\]/)
  assert.match(
    themes,
    /:root\[data-theme\],\s*\.themeSample\[data-theme\]\s*\{[\s\S]*?--accent: #303030;/,
  )
  assert.match(themes, /:root\.dark\[data-theme\]\s*\{[\s\S]*?--accent: #e0e0e0;/)
  assert.match(
    themes,
    /:root\[data-theme='christmas'\] #stage:not\(\[data-env\]\)[\s\S]*?linear-gradient\(#161616/,
  )
  assert.match(themes, /:root\[data-theme\] #snow,[\s\S]*?filter: grayscale\(1\)/)
})

test('upstream checker is report-only and does not apply changes', () => {
  assert.match(upstream, /SamG-Coder\/ProcThreeTree\.git/)
  assert.match(upstream, /fetch/)
  assert.match(upstream, /never merges, cherry-picks, or applies changes/)
  assert.doesNotMatch(upstream, /git', '(?:merge|cherry-pick|rebase)/)
})
