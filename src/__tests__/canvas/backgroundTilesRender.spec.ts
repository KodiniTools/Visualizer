// @vitest-environment jsdom
/**
 * Kachel-Hintergrund: Deckkraft 0 % wird beachtet, ein neues Bild ersetzt ein
 * Kachel-Video, die Auswahl-Beschriftung folgt der Sprache.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { BackgroundRenderer } from '../../lib/canvasManager/rendering/BackgroundRenderer'
import { useBackgroundTilesStore } from '../../stores/backgroundTilesStore'
import { setLocale } from '../../lib/i18n'
import { stub, fakeImage } from '../helpers/canvasStubs'

beforeEach(async () => {
  localStorage.clear()
  setActivePinia(createPinia())
  vi.spyOn(console, 'log').mockImplementation(() => {})
  await setLocale('de')
})

/** Zeichnet die Kacheln und liefert globalAlpha je fillRect/drawImage sowie Texte. */
function render(store: ReturnType<typeof useBackgroundTilesStore>) {
  const fills: number[] = []
  const images: number[] = []
  const texts: string[] = []
  const ctx = {
    canvas: { width: 300, height: 100 },
    filter: 'none',
    globalAlpha: 1,
    shadowBlur: 0,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    save() {},
    restore() {},
    beginPath() {},
    clip() {},
    rect() {},
    setLineDash() {},
    strokeRect() {},
    measureText: () => ({ width: 10 }),
    fillText: (s: string) => texts.push(s),
    fillRect() {
      fills.push(ctx.globalAlpha)
    },
    drawImage() {
      images.push(ctx.globalAlpha)
    },
  }
  const manager = {
    backgroundTilesStore: store,
    isRecording: false,
    _getAudioReactiveValues: () => null,
    _applyAudioReactiveFilters() {},
  }
  new BackgroundRenderer(stub(manager)).drawBackgroundTiles(stub(ctx))
  return { fills, images, texts }
}

describe('Kachel-Hintergrund', () => {
  it('Deckkraft 0 % zeichnet Farbe und Bild unsichtbar statt voll deckend', () => {
    const store = useBackgroundTilesStore()
    store.setTilesEnabled(true)
    store.setTileCount(3)
    store.setTileBackgroundOpacity(0, 0)
    store.setTileImage(1, fakeImage({ width: 10, height: 10, complete: true }), 'data:x')
    store.updateTileImageSetting(1, 'opacity', 0)
    const { fills, images } = render(store)
    expect(fills[0]).toBe(0)
    expect(fills[1]).toBe(1)
    expect(images).toEqual([0])
  })

  it('ein neues Bild ersetzt das Video der Kachel', () => {
    const store = useBackgroundTilesStore()
    store.setTilesEnabled(true)
    const pause = vi.fn()
    const video = stub<HTMLVideoElement>({ pause, src: 'blob:v' })
    store.tiles[0]!.video = video
    store.tiles[0]!.videoSrc = 'blob:v'
    store.setTileImage(0, fakeImage(), 'data:img')
    expect(pause).toHaveBeenCalled()
    expect(store.tiles[0]!.video).toBe(null)
    expect(store.tiles[0]!.videoSrc).toBe(null)
    expect(store.tiles[0]!.imageSrc).toBe('data:img')
  })

  it('Auswahl-Beschriftung im Canvas folgt der Sprache', async () => {
    const store = useBackgroundTilesStore()
    store.setTilesEnabled(true)
    store.selectTile(1)
    expect(render(store).texts).toEqual(['Kachel 2'])
    await setLocale('en')
    expect(render(store).texts).toEqual(['Tile 2'])
  })
})
