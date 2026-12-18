import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'

const html = readFileSync('dist/index.html', 'utf8')
const script = /<script type="module" crossorigin src="([^"]+)"><\/script>/.exec(html)
const style = /<link rel="stylesheet" crossorigin href="([^"]+)">/.exec(html)
assert.ok(script && style, 'The web entry must reference its external JS and CSS bundles')

const assetPath = (url) => 'dist/' + url.replace(/^\.\//, '')
const jsPath = assetPath(script[1]),
  cssPath = assetPath(style[1])
assert.ok(existsSync(jsPath) && existsSync(cssPath), 'The web entry must resolve its JS and CSS assets')
const jsBytes = statSync(jsPath).size
const sourceImages = readdirSync('editor/images').filter((file) => file.endsWith('.webp')).length
const emittedAssets = new Set(readdirSync('dist/assets'))
const externalImages = [...emittedAssets].filter((file) => file.endsWith('.webp')).length
assert.ok(
  externalImages >= sourceImages,
  `Expected at least ${sourceImages} external gallery images, found ${externalImages}`,
)
const js = readFileSync(jsPath, 'utf8')
const imageRefs = [...js.matchAll(/new URL\(`([^`]+\.webp)`,import\.meta\.url\)\.href/g)].map(
  ([, file]) => file,
)
assert.ok(imageRefs.length >= sourceImages, 'The JS bundle must reference the full gallery')
assert.equal(
  imageRefs.filter((file) => !emittedAssets.has(file)).length,
  0,
  'Every external gallery URL must point to a built asset',
)
const inlineWebpCount = (js.match(/data:image\/webp;base64,/g) ?? []).length
assert.ok(
  inlineWebpCount <= 2,
  `Initial JavaScript embeds ${inlineWebpCount} WebP images; keep gallery thumbnails and bark textures external`,
)
assert.ok(
  !js.includes('text/javascript;charset=utf-8'),
  'The initial JavaScript embeds an inline worker blob; keep generation, forest and trace workers external',
)
assert.ok(
  !js.includes('data:application/octet-stream;base64'),
  'The initial JavaScript embeds the tree prompt model; keep the binary as an external asset',
)
const workerChunks = [...emittedAssets].filter(
  (file) => file.endsWith('.js') && file !== jsPath.split('/').pop(),
)
assert.ok(
  workerChunks.length >= 3,
  `Expected the generation, forest planning, baking and trace workers as separate bundles, found ${workerChunks.length}`,
)
const studyChunk = [...emittedAssets].find((file) => file.startsWith('studies-') && file.endsWith('.js'))
assert.ok(studyChunk, 'Detailed field observations must stay in their on-demand studies chunk')
const studyCode = readFileSync('dist/assets/' + studyChunk, 'utf8')
assert.ok(
  studyCode.includes('Abies alba\":{tallo:{heightM:28'),
  'The deferred studies chunk must contain the field observations',
)
assert.ok(
  !js.includes('Abies alba\":{tallo:{heightM:28'),
  'The initial JavaScript must not embed the field observation table',
)
for (const prefix of ['preview-', 'GLTFExporter-', 'USDZExporter-', 'PLYExporter-', 'STLExporter-'])
  assert.ok(
    [...emittedAssets].some((file) => file.startsWith(prefix) && file.endsWith('.js')),
    `Expected the on-demand ${prefix.slice(0, -1)} chunk`,
  )
assert.ok(
  jsBytes <= 4 * 1024 * 1024,
  `Initial JavaScript is ${jsBytes} bytes; keep it below the 4 MiB budget or split it further`,
)

console.log(
  `Web build: ${externalImages} external gallery images; initial JavaScript ${(jsBytes / 1048576).toFixed(2)} MiB.`,
)
