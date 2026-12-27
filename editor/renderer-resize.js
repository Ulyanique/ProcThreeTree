// Resize the drawing buffer only when its physical dimensions or pixel ratio changed.
export function resizeRenderer(renderer, width, height, pixelRatio) {
  const pixelChanged = renderer.getPixelRatio() !== pixelRatio
  if (pixelChanged) renderer.setPixelRatio(pixelRatio)

  const sizeChanged =
    pixelChanged ||
    renderer.domElement.width !== Math.round(width * pixelRatio) ||
    renderer.domElement.height !== Math.round(height * pixelRatio)
  if (sizeChanged) renderer.setSize(width, height, false)
  return sizeChanged
}

export function shouldRenderAfterResize(sizeChanged, { hidden, hasTree, designerActive }) {
  return sizeChanged && !hidden && (hasTree || designerActive)
}
