import { execFileSync } from 'node:child_process'

const upstreamUrl = 'https://github.com/SamG-Coder/ProcThreeTree.git'
const upstreamRef = 'refs/arena/upstream/HEAD'

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim()
}

execFileSync('git', ['fetch', '--quiet', '--no-tags', upstreamUrl, `+HEAD:${upstreamRef}`], {
  stdio: 'inherit',
})

const upstream = git(['rev-parse', '--short', upstreamRef])
const current = git(['rev-parse', '--short', 'HEAD'])
const comparison = git([
  'log',
  '--left-right',
  '--cherry-pick',
  '--format=%m%x09%h%x09%s',
  `HEAD...${upstreamRef}`,
])
const upstreamOnly = comparison.split('\n').filter((line) => line.startsWith('>\t'))
const localOnly = comparison.split('\n').filter((line) => line.startsWith('<\t'))

console.log(`Upstream: ${upstream}  Current checkout: ${current}`)
if (!upstreamOnly.length) {
  console.log('No upstream-only commits found relative to this checkout.')
} else {
  console.log(`\n${upstreamOnly.length} upstream commit(s) to review:`)
  for (const line of upstreamOnly) console.log('  ' + line.slice(2).replaceAll('\t', ' '))
}
if (localOnly.length)
  console.log(`\n${localOnly.length} local-only commit(s) are preserved in this checkout.`)
console.log('\nThis is a report only; it never merges, cherry-picks, or applies changes.')
