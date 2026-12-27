// Normalize query-string values once, before they reach recipe and workspace state.
// Keep the existing key names and accepted values stable for shared project links.
export function parseLaunchOptions(params, { details, planeLayouts, shaderPresets }) {
  const view = params.get('view')
  const profile = params.get('profile')
  const planes = params.get('planes')
  const requestedSeed = params.get('seed')
  const shader = params.get('shader')
  const detail = params.get('detail')

  return {
    view,
    focus: params.get('focus'),
    species: params.get('species'),
    collection: params.get('collection'),
    profile: ['mobile', 'game'].includes(profile) ? profile : undefined,
    planes: Object.hasOwn(planeLayouts, planes) ? planes : undefined,
    seed: view !== 'forest' && /^\d{1,6}$/.test(requestedSeed) ? Number(requestedSeed) : undefined,
    shader: Object.hasOwn(shaderPresets, shader) ? shader : undefined,
    detail: details.includes(detail) ? detail : undefined,
  }
}
