import { readFileSync, writeFileSync } from 'node:fs'
const read = (path) => readFileSync(path, 'utf8')
const offline = 'dist/offline/'
const result = read(offline + 'index.html')
  .replace(
    /<link rel="stylesheet" crossorigin href="([^"]+)">/,
    (_, path) => '<style>' + read(offline + path) + '</style>',
  )
  .replace(
    /<script type="module" crossorigin src="([^"]+)"><\/script>/,
    (_, path) =>
      '<script type="module">' + read(offline + path).replace(/<\/script/gi, '<\\/script') + '</script>',
  )
const licenses = [
  'three',
  'lucide',
  'fflate',
  '@comfyorg/fbx-exporter-three',
  '@fontsource-variable/inter',
  '@fontsource/ibm-plex-mono',
]
  .map((name) => name + '\n' + read('node_modules/' + name + '/LICENSE'))
  .join('\n')
const notices =
  '\n<!--\n' +
  [
    read('LICENSE'),
    read('src/studies/NOTICE.md'),
    read('editor/tree-prompt/NOTICE.md'),
    read('editor/tree-prompt/LICENSE-2.0.txt'),
    licenses,
  ]
    .join('\n')
    .replaceAll('--', '- -') +
  '\n-->'
writeFileSync('dist/index.html', read('dist/index.html') + notices)
writeFileSync('dist/TreeGen.html', result + notices)
