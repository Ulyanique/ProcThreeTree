// Resolve URL-driven workspace mode without DOM access so deep-link behavior is testable.
export function initialPresentation({
  launch,
  recipe,
  profile,
  surfaceRoots,
  rules,
  assetKind,
  floweringShape,
  fruitShape,
  organShape,
  supportsSurfaceRoots,
}) {
  let nextRecipe = { ...recipe }
  let tab = 'shape'
  let barkView = false
  let plantFocus = false

  if (launch.view === 'path') tab = 'scene'
  if (launch.view === 'lod') tab = 'imp'

  if (launch.focus === 'flower' && assetKind[nextRecipe.species] === 'flower' && profile === 'full') {
    nextRecipe.detail = 'closeup'
    plantFocus = 'bloom'
  }
  if (launch.focus === 'frond' && assetKind[nextRecipe.species] === 'fern' && profile === 'full') {
    nextRecipe.detail = 'closeup'
    plantFocus = 'frond'
  }
  if (
    assetKind[nextRecipe.species] === 'tree' &&
    profile === 'full' &&
    !['bark', 'join'].includes(launch.view)
  ) {
    const focus = launch.focus
    if (
      focus === 'foliage' ||
      (focus === 'bloom' && floweringShape(organShape(nextRecipe))) ||
      (focus === 'fruit' && fruitShape(organShape(nextRecipe)))
    ) {
      nextRecipe.detail = 'closeup'
      plantFocus = focus === 'foliage' ? 'leaf' : 'organ'
    }
  }
  if (['bark', 'join'].includes(launch.view) && !nextRecipe.planes && !nextRecipe.asset) {
    tab = 'mat'
    barkView = launch.view
    nextRecipe = rules({ ...nextRecipe, detail: 'closeup', barkResolution: 1024 })
  }
  if (
    launch.view === 'roots' &&
    assetKind[nextRecipe.species] === 'tree' &&
    supportsSurfaceRoots(nextRecipe.species, nextRecipe.habit)
  ) {
    barkView = 'roots'
    nextRecipe = rules({
      ...nextRecipe,
      surfaceRoots: surfaceRoots?.trim() && Number.isFinite(+surfaceRoots) ? +surfaceRoots : 0.8,
    })
  }

  return { recipe: nextRecipe, tab, barkView, plantFocus }
}
