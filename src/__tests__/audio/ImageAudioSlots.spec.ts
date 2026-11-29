// @vitest-environment jsdom
// Speicherplätze für „Speichern“/„Anwenden“ im Fenster „Audio-Reaktiv (Bild)“.
import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  AUDIO_SLOT_COUNT,
  AUDIO_SLOTS_KEY,
  LEGACY_AUDIO_SLOT_KEY,
  loadAudioSlots,
  saveAudioSlots,
} from '../../lib/audioReactiveSlots'
import type { FotoImageObject } from '../../lib/fotoManager'

function makeAr(source: string) {
  return {
    enabled: true,
    source,
    easing: 'linear',
    beatBoost: 1,
    smoothing: 50,
    phase: 0,
    gain: 1,
    effects: { hue: { enabled: true, intensity: 42, source: null } },
  }
}
const image = (id: string, source: string) =>
  ({ id, fotoSettings: { audioReactive: makeAr(source) } }) as unknown as FotoImageObject
const arOf = (img: FotoImageObject) =>
  (img as unknown as { fotoSettings: { audioReactive: ReturnType<typeof makeAr> } }).fotoSettings
    .audioReactive

describe('audioReactiveSlots', () => {
  beforeEach(() => localStorage.clear())

  it('returns empty slots without stored data', () => {
    const state = loadAudioSlots()
    expect(state.selected).toBe(0)
    expect(state.slots).toHaveLength(AUDIO_SLOT_COUNT)
    expect(state.slots.every((s) => s === null)).toBe(true)
  })

  it('takes the former single slot over as slot 1', () => {
    localStorage.setItem(LEGACY_AUDIO_SLOT_KEY, JSON.stringify(makeAr('mid')))
    const state = loadAudioSlots()
    expect(state.slots[0]?.source).toBe('mid')
    expect(state.slots[1]).toBe(null)
  })

  it('round-trips and prefers the new format over the legacy slot', () => {
    localStorage.setItem(LEGACY_AUDIO_SLOT_KEY, JSON.stringify(makeAr('mid')))
    const state = loadAudioSlots()
    state.slots[2] = makeAr('treble') as never
    state.selected = 2
    expect(saveAudioSlots(state)).toBe(true)
    const again = loadAudioSlots()
    expect(again.selected).toBe(2)
    expect(again.slots[2]?.source).toBe('treble')
    expect(again.slots[0]?.source).toBe('mid')
  })

  it('tolerates broken data', () => {
    localStorage.setItem(AUDIO_SLOTS_KEY, '{not json')
    expect(loadAudioSlots().slots.every((s) => s === null)).toBe(true)
    localStorage.setItem(
      AUDIO_SLOTS_KEY,
      JSON.stringify({ selected: 99, slots: ['x', null, [1], makeAr('bass')] }),
    )
    const state = loadAudioSlots()
    expect(state.selected).toBe(0)
    expect(state.slots).toHaveLength(AUDIO_SLOT_COUNT)
    expect(state.slots[0]).toBe(null)
    expect(state.slots[2]).toBe(null)
    expect(state.slots[3]?.source).toBe('bass')
  })
})

describe('useImageAudioReactive – Speicherplätze', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.resetModules()
  })

  async function setup() {
    const { useImageAudioReactive } = await import('../../composables/useImageAudioReactive')
    const fotoManager = { value: { initializeImageSettings: () => {} } }
    return useImageAudioReactive(
      fotoManager as unknown as Parameters<typeof useImageAudioReactive>[0],
    )
  }

  it('saves into the selected slot and applies it to another image', async () => {
    const api = await setup()
    const a = image('a', 'treble')
    const b = image('b', 'bass')
    api.currentActiveImage.value = a
    api.saveAudioReactiveSettings() // Platz 1
    api.selectAudioSlot(1)
    expect(api.hasSavedAudioSettings.value).toBe(false)
    arOf(a).source = 'mid'
    api.saveAudioReactiveSettings() // Platz 2
    expect(api.filledAudioSlots.value).toEqual([true, true, false, false, false])

    api.currentActiveImage.value = b
    api.applyAudioReactiveSettings()
    expect(arOf(b).source).toBe('mid')
    api.selectAudioSlot(0)
    api.applyAudioReactiveSettings()
    expect(arOf(b).source).toBe('treble')
    // Kopie, keine geteilte Referenz
    arOf(b).source = 'volume'
    expect(api.savedAudioReactiveSettings.value?.source).toBe('treble')
  })

  it('keeps slots and selection across a reload', async () => {
    const api = await setup()
    api.currentActiveImage.value = image('a', 'treble')
    api.selectAudioSlot(3)
    api.saveAudioReactiveSettings()

    vi.resetModules()
    const reloaded = await setup()
    expect(reloaded.selectedAudioSlot.value).toBe(3)
    expect(reloaded.hasSavedAudioSettings.value).toBe(true)
    expect(reloaded.filledAudioSlots.value[3]).toBe(true)
  })

  it('ignores invalid slot numbers and does nothing without an image or saved settings', async () => {
    const api = await setup()
    api.selectAudioSlot(-1)
    api.selectAudioSlot(AUDIO_SLOT_COUNT)
    api.selectAudioSlot(1.5)
    expect(api.selectedAudioSlot.value).toBe(0)
    api.currentActiveImage.value = null
    api.saveAudioReactiveSettings()
    expect(api.hasSavedAudioSettings.value).toBe(false)
    const img = image('a', 'treble')
    api.currentActiveImage.value = img
    api.applyAudioReactiveSettings()
    expect(arOf(img).source).toBe('treble')
  })
})
