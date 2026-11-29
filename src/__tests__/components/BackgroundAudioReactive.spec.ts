// @vitest-environment jsdom
// „Audio-Reaktiv“ der Hintergrundfarbe (Canvas-Steuerung): Überschrift der
// Presets, Speicherplätze, Gradient-Effekt passend zum Typ und der Hinweis,
// wenn ein Bild oder Video die Farbe verdeckt.
import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { computed, nextTick, reactive, ref } from 'vue'
import BackgroundAudioReactive from '../../components/canvas-control/background/BackgroundAudioReactive.vue'
import {
  BACKGROUND_EFFECT_NAMES,
  createAudioReactiveConfig,
} from '../../lib/audio/audioReactiveConfig'
import { AUDIO_SLOT_COUNT } from '../../lib/audioReactiveSlots'
import de from '../../lib/i18n/de'

const c = de.canvasControl
let wrapper: VueWrapper | null = null

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

function makeBg(state: { gradient?: boolean; type?: string; image?: boolean; video?: boolean }) {
  const selected = ref(0)
  const filled = ref([false, true, false, false, false])
  return {
    gradientEnabled: ref(state.gradient ?? false),
    gradientType: ref(state.type ?? 'radial'),
    hasImageBackground: computed(() => state.image ?? false),
    hasVideoBackground: computed(() => state.video ?? false),
    bgAudioReactive: reactive(createAudioReactiveConfig(BACKGROUND_EFFECT_NAMES)),
    activeBgAudioPreset: ref<string | null>(null),
    bgAudioRevision: ref(0),
    hasSavedBgAudioSettings: computed(() => filled.value[selected.value] === true),
    selectedBgAudioSlot: selected,
    filledBgAudioSlots: filled,
    selectBgAudioSlot: vi.fn((i: number) => (selected.value = i)),
    setBgAudioEnabled: vi.fn(),
    setBgAudioProperty: vi.fn(),
    setBgEffectEnabled: vi.fn(),
    setBgEffectIntensity: vi.fn(),
    setBgEffectSource: vi.fn(),
    toggleBgAudioPreset: vi.fn(),
    clearBgAudioPreset: vi.fn(),
    saveBgAudioSettings: vi.fn(),
    applyBgAudioSettings: vi.fn(),
  }
}

async function mountPanel(state: Parameters<typeof makeBg>[0] = {}) {
  const bg = makeBg(state)
  bg.bgAudioReactive.enabled = true
  wrapper = mount(BackgroundAudioReactive, {
    attachTo: document.body,
    global: { provide: { bgSettings: bg } },
  })
  await nextTick()
  await nextTick()
  return bg
}

const text = () => (document.body.textContent ?? '').replace(/\s+/g, ' ')
const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!

describe('BackgroundAudioReactive', () => {
  it('nennt die Presets „Hintergrund-Presets“ und bietet fünf Speicherplätze', async () => {
    const bg = await mountPanel()
    expect(text()).toContain(c.audioPresets)
    expect(text()).not.toContain(de.foto.presets)

    const slots = [...document.querySelectorAll<HTMLButtonElement>('.slot-btn')]
    expect(slots).toHaveLength(AUDIO_SLOT_COUNT)
    expect(button(de.foto.apply).disabled).toBe(true)
    slots[1]!.click()
    await nextTick()
    expect(bg.selectBgAudioSlot).toHaveBeenCalledWith(1)
    expect(button(de.foto.apply).disabled).toBe(false)
  })

  it('zeigt ohne Gradient keine Gradient-Effekte', async () => {
    await mountPanel()
    expect(text()).not.toContain(c.gradientEffects)
  })

  it('bietet beim radialen Gradient nur „Gradient-Puls“ an', async () => {
    await mountPanel({ gradient: true, type: 'radial' })
    expect(text()).toContain(c.gradientPulse)
    expect(text()).not.toContain(c.gradientRotation)
  })

  it('bietet beim linearen Gradient nur „Gradient-Rotation“ an', async () => {
    const bg = await mountPanel({ gradient: true, type: 'linear' })
    expect(text()).toContain(c.gradientRotation)
    expect(text()).not.toContain(c.gradientPulse)
    bg.gradientType.value = 'radial'
    await nextTick()
    await nextTick()
    expect(text()).toContain(c.gradientPulse)
    expect(text()).not.toContain(c.gradientRotation)
  })

  it('weist darauf hin, wenn ein Bild oder Video die Farbe verdeckt', async () => {
    await mountPanel()
    expect(text()).not.toContain(c.audioReactiveCoveredHint)
    wrapper?.unmount()
    await mountPanel({ image: true })
    expect(text()).toContain(c.audioReactiveCoveredHint)
    wrapper?.unmount()
    await mountPanel({ video: true })
    expect(text()).toContain(c.audioReactiveCoveredHint)
  })
})
