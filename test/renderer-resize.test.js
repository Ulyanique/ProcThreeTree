import test from 'node:test'
import assert from 'node:assert/strict'
import { resizeRenderer, shouldRenderAfterResize } from '../editor/renderer-resize.js'

function fakeRenderer(width, height, pixelRatio) {
  return {
    width,
    height,
    pixelRatio,
    sizeCalls: 0,
    domElement: { width: Math.round(width * pixelRatio), height: Math.round(height * pixelRatio) },
    getPixelRatio() {
      return this.pixelRatio
    },
    setPixelRatio(ratio) {
      this.pixelRatio = ratio
      this.domElement.width = Math.round(this.width * ratio)
      this.domElement.height = Math.round(this.height * ratio)
    },
    setSize(nextWidth, nextHeight, updateStyle) {
      this.width = nextWidth
      this.height = nextHeight
      this.domElement.width = Math.round(nextWidth * this.pixelRatio)
      this.domElement.height = Math.round(nextHeight * this.pixelRatio)
      this.sizeCalls++
      assert.equal(updateStyle, false)
    },
  }
}

test('renderer resize skips redundant drawing-buffer resets', () => {
  const renderer = fakeRenderer(320, 200, 1)
  assert.equal(resizeRenderer(renderer, 320, 200, 1), false)
  assert.equal(renderer.sizeCalls, 0)

  assert.equal(resizeRenderer(renderer, 400, 240, 1), true)
  assert.equal(renderer.sizeCalls, 1)
  assert.equal(renderer.domElement.width, 400)
  assert.equal(renderer.domElement.height, 240)
})

test('pixel-ratio changes resize the buffer even when the CSS viewport is unchanged', () => {
  const renderer = fakeRenderer(320, 200, 1)
  assert.equal(resizeRenderer(renderer, 320, 200, 2), true)
  assert.equal(renderer.pixelRatio, 2)
  assert.equal(renderer.sizeCalls, 1)
  assert.equal(renderer.domElement.width, 640)
  assert.equal(renderer.domElement.height, 400)
})

test('only visible, already-initialized scenes paint immediately after a resize', () => {
  assert.equal(
    shouldRenderAfterResize(true, { hidden: false, hasTree: true, designerActive: false }),
    true,
  )
  assert.equal(
    shouldRenderAfterResize(true, { hidden: false, hasTree: false, designerActive: true }),
    true,
  )
  assert.equal(
    shouldRenderAfterResize(false, { hidden: false, hasTree: true, designerActive: false }),
    false,
  )
  assert.equal(
    shouldRenderAfterResize(true, { hidden: true, hasTree: true, designerActive: false }),
    false,
  )
  assert.equal(
    shouldRenderAfterResize(true, { hidden: false, hasTree: false, designerActive: false }),
    false,
  )
})
