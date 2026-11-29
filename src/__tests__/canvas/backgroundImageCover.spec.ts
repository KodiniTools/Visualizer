/**
 * Hintergrundbild und Workspace-Bild behalten ihr Seitenverhältnis (Cover wie
 * beim Video-Hintergrund) statt auf die Fläche gestreckt zu werden.
 */
import { describe, it, expect } from 'vitest'
import { BackgroundRenderer, coverRect } from '../../lib/canvasManager/rendering/BackgroundRenderer'
import { stub } from '../helpers/canvasStubs'

const img = (naturalWidth: number, naturalHeight: number) => ({ naturalWidth, naturalHeight })

/** Fake-Kontext, der drawImage- und rect-Aufrufe (Clip) aufzeichnet. */
function fakeCtx(width: number, height: number) {
  const draws: unknown[][] = []
  const rects: number[][] = []
  const ctx = {
    canvas: { width, height },
    globalAlpha: 1,
    filter: 'none',
    fillStyle: '',
    save() {},
    restore() {},
    translate() {},
    scale() {},
    beginPath() {},
    clip() {},
    fillRect() {},
    rect: (...a: number[]) => rects.push(a),
    drawImage: (...a: unknown[]) => draws.push(a.slice(1)),
  }
  return { ctx, draws, rects }
}

function renderer(manager: Record<string, unknown>) {
  return new BackgroundRenderer(
    stub({
      _getAudioReactiveValues: () => null,
      _applyAudioReactiveFilters() {},
      gradientSettings: { enabled: false },
      ...manager,
    }),
  )
}

describe('coverRect', () => {
  it('füllt den Rahmen proportional und zentriert', () => {
    expect(coverRect(200, 100, { x: 0, y: 0, width: 100, height: 100 })).toEqual({
      x: -50,
      y: 0,
      width: 200,
      height: 100,
    })
    expect(coverRect(100, 400, { x: 10, y: 20, width: 100, height: 100 })).toEqual({
      x: 10,
      y: -130,
      width: 100,
      height: 400,
    })
  })

  it('ohne gültige Maße bleibt der Rahmen', () => {
    const frame = { x: 1, y: 2, width: 30, height: 40 }
    expect(coverRect(0, 0, frame)).toEqual(frame)
    expect(coverRect(NaN, 10, frame)).toEqual(frame)
  })
})

describe('Hintergrundbild', () => {
  it('breites Bild auf quadratischem Canvas wird seitlich beschnitten, nicht gestreckt', () => {
    const { ctx, draws } = fakeCtx(100, 100)
    renderer({
      background: { type: 'background', imageObject: img(200, 100) },
    })._drawImageBackground(stub(ctx))
    expect(draws).toEqual([[-50, 0, 200, 100]])
  })

  it('Audio-Skalierung wirkt auf die Cover-Größe', () => {
    const { ctx, draws } = fakeCtx(100, 100)
    const r = renderer({
      background: { type: 'background', imageObject: img(100, 200) },
      _getAudioReactiveValues: () => ({ hasEffects: false, effects: { scale: { scale: 2 } } }),
    })
    r._drawImageBackground(stub(ctx))
    expect(draws).toEqual([[-50, -150, 200, 400]])
  })
})

describe('Workspace-Hintergrundbild', () => {
  it('wird im Workspace zugeschnitten und auf ihn begrenzt', () => {
    const { ctx, draws, rects } = fakeCtx(400, 300)
    const bounds = { x: 100, y: 50, width: 200, height: 100 }
    renderer({
      workspaceBackground: { imageObject: img(100, 100) },
      getWorkspaceBounds: () => bounds,
    })._drawWorkspaceImageBackground(stub(ctx))
    expect(rects).toEqual([[100, 50, 200, 100]])
    expect(draws).toEqual([[100, 0, 200, 200]])
  })
})
