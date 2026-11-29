// @vitest-environment jsdom
// Speicherplätze für „Speichern“/„Anwenden“ im Fenster „Audio-Reaktiv (Text)“
// und die Überschrift „Text-Presets“.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick, reactive, ref } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import {
  AUDIO_SLOT_COUNT,
  IMAGE_AUDIO_SLOT_KEYS,
  TEXT_AUDIO_SLOT_KEYS,
  loadAudioSlots,
} from '../../lib/audioReactiveSlots'
import {
  createTextAudioReactiveConfig,
  type TextAudioReactiveConfig,
} from '../../lib/audio/audioReactiveConfig'
import de from '../../lib/i18n/de'
import type { CanvasManagerRef, SelectedTextRef } from '../../composables/types'
import type { TextObject } from '../../lib/textManager/types'
import { stub } from '../helpers/canvasStubs'

const makeText = (id: string, overrides: Partial<TextAudioReactiveConfig> = {}) =>
  stub<TextObject>(
    reactive({ id, audioReactive: createTextAudioReactiveConfig({ enabled: true, ...overrides }) }),
  )
const arOf = (text: TextObject) => text.audioReactive as TextAudioReactiveConfig

async function setup(text: TextObject) {
  vi.resetModules()
  const { useAudioReactiveText } = await import('../../composables/useAudioReactiveText')
  const selected = ref(text) as unknown as SelectedTextRef
  const canvasManager = ref({ redrawCallback: vi.fn() }) as unknown as CanvasManagerRef
  return { selected, api: useAudioReactiveText(selected, canvasManager, null) }
}

describe('useAudioReactiveText – Speicherplätze', () => {
  beforeEach(() => localStorage.clear())

  it('starts with five empty slots', async () => {
    const { api } = await setup(makeText('t1'))
    expect(api.filledAudioSlots.value).toEqual(Array(AUDIO_SLOT_COUNT).fill(false))
    expect(api.selectedAudioSlot.value).toBe(0)
    expect(api.hasAudioEffectsPreset.value).toBe(false)
  })

  it('takes the former single text preset over as slot 1', async () => {
    localStorage.setItem(
      TEXT_AUDIO_SLOT_KEYS.legacy,
      JSON.stringify(createTextAudioReactiveConfig({ source: 'mid', threshold: 20 })),
    )
    const target = makeText('t1')
    const { api } = await setup(target)
    expect(api.filledAudioSlots.value[0]).toBe(true)
    api.loadAudioEffectsPreset()
    expect(arOf(target).source).toBe('mid')
    expect(arOf(target).threshold).toBe(20)
  })

  it('saves and applies per slot and remembers the selection', async () => {
    const a = makeText('a', { source: 'treble', threshold: 30 })
    const { api, selected } = await setup(a)
    api.selectAudioSlot(2)
    api.saveAudioEffectsPreset()
    expect(api.filledAudioSlots.value).toEqual([false, false, true, false, false])

    const b = makeText('b')
    selected.value = b
    api.selectAudioSlot(0)
    expect(api.hasAudioEffectsPreset.value).toBe(false)
    api.loadAudioEffectsPreset()
    expect(arOf(b).source).toBe('bass')

    api.selectAudioSlot(2)
    api.loadAudioEffectsPreset()
    expect(arOf(b).source).toBe('treble')
    expect(arOf(b).threshold).toBe(30)

    const stored = loadAudioSlots(TEXT_AUDIO_SLOT_KEYS)
    expect(stored.selected).toBe(2)
    expect(stored.slots[2]?.source).toBe('treble')
  })

  it('keeps text slots apart from image slots and ignores invalid indices', async () => {
    const { api } = await setup(makeText('t1'))
    api.selectAudioSlot(9)
    api.selectAudioSlot(-1)
    expect(api.selectedAudioSlot.value).toBe(0)
    api.saveAudioEffectsPreset()
    expect(localStorage.getItem(IMAGE_AUDIO_SLOT_KEYS.slots)).toBe(null)
    expect(loadAudioSlots().slots.every((s) => s === null)).toBe(true)
  })
})

describe('TextAudioReactivePanel – Speicherplätze und Überschrift', () => {
  let wrapper: VueWrapper | null = null

  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })
  afterEach(() => {
    wrapper?.unmount()
    wrapper = null
    document.body.innerHTML = ''
  })

  it('shows "Text-Presets" and five slots; "Anwenden" follows the chosen slot', async () => {
    vi.resetModules()
    const { default: Panel } = await import(
      '../../components/text-manager/TextAudioReactivePanel.vue'
    )
    wrapper = mount(Panel, {
      attachTo: document.body,
      props: { selectedText: makeText('t1') },
      global: { provide: { canvasManager: ref({ redrawCallback: vi.fn() }) } },
    })
    await nextTick()
    await nextTick()
    const text = document.body.textContent ?? ''
    expect(text).toContain(de.textManager.effectPresets)
    expect(text).not.toContain(de.foto.presets)

    const slots = () => [...document.querySelectorAll<HTMLButtonElement>('.slot-btn')]
    const button = (label: string) =>
      [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!
    expect(slots()).toHaveLength(AUDIO_SLOT_COUNT)
    expect(button(de.foto.apply).disabled).toBe(true)

    slots()[3]!.click()
    await nextTick()
    button(de.foto.save).click()
    await nextTick()
    expect(slots()[3]!.getAttribute('aria-pressed')).toBe('true')
    expect(button(de.foto.apply).disabled).toBe(false)

    slots()[1]!.click()
    await nextTick()
    expect(button(de.foto.apply).disabled).toBe(true)
  })
})
