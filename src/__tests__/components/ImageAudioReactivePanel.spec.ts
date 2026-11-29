// @vitest-environment jsdom
// Fenster „Audio-Reaktiv (Bild)“: Hinweis ohne ausgewähltes Bild, Speicherplätze
// und Abgleich der Anzeige nach Preset-Klicks.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick, ref } from 'vue'
import ImageAudioReactivePanel from '../../components/ImageAudioReactivePanel.vue'
import { useImageAudioReactive } from '../../composables/useImageAudioReactive'
import { useToastStore } from '../../stores/toastStore'
import { AUDIO_SLOT_COUNT } from '../../lib/audioReactiveSlots'
import { createAudioReactiveConfig } from '../../lib/audio/audioReactiveConfig'
import { setLocale } from '../../lib/i18n'
import de from '../../lib/i18n/de'
import type { FotoImageObject } from '../../lib/fotoManager'

let wrapper: VueWrapper | null = null
const state = useImageAudioReactive()

const tick = async () => {
  await nextTick()
  await nextTick()
}
const text = () => wrapper!.element.parentElement!.textContent!.replace(/\s+/g, ' ')
const masterSwitch = () => {
  const label = [...document.querySelectorAll('label')].find(
    (l) => l.textContent!.trim() === de.foto.audioReactive,
  )!
  return (label.htmlFor ? document.getElementById(label.htmlFor) : label.querySelector('input'))!
}
const isOn = (el: HTMLElement) =>
  el instanceof HTMLInputElement && el.type === 'checkbox'
    ? el.checked
    : el.getAttribute('aria-checked') === 'true'
async function flip(el: HTMLElement) {
  if (el instanceof HTMLInputElement && el.type === 'checkbox') {
    el.checked = !el.checked
    el.dispatchEvent(new Event('change'))
  } else el.click()
  await tick()
}
const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent!.trim().endsWith(label))!

function makeImage(): FotoImageObject {
  return {
    id: 'img1',
    fotoSettings: { audioReactive: { ...createAudioReactiveConfig(), enabled: true } },
  } as unknown as FotoImageObject
}

async function mountPanel() {
  const host = document.createElement('div')
  document.body.appendChild(host)
  wrapper = mount(ImageAudioReactivePanel, {
    attachTo: host,
    global: {
      provide: { fotoManager: ref({ initializeImageSettings: () => {} }) },
    },
  })
  await tick()
  return wrapper
}

beforeEach(async () => {
  localStorage.clear()
  setActivePinia(createPinia())
  state.currentActiveImage.value = null
  state.activeAudioPreset.value = null
  await setLocale('de')
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

describe('ImageAudioReactivePanel', () => {
  it('shows a hint and refuses the switch while no image is selected', async () => {
    await mountPanel()
    expect(text()).toContain(de.foto.selectImageHint)

    await flip(masterSwitch())
    expect(isOn(masterSwitch())).toBe(false)
    const toasts = useToastStore().toasts
    expect(toasts).toHaveLength(1)
    expect(toasts[0]?.type).toBe('warning')
    expect(toasts[0]?.message).toBe(de.foto.selectImageFirst)
  })

  it('hides the hint and offers the storage slots once an image is selected', async () => {
    state.currentActiveImage.value = makeImage()
    await mountPanel()
    expect(text()).not.toContain(de.foto.selectImageHint)
    expect(isOn(masterSwitch())).toBe(true)
    expect(text()).toContain(de.foto.audioSlot)
    expect(document.querySelectorAll('.slot-btn')).toHaveLength(AUDIO_SLOT_COUNT)
    expect(text()).toContain(de.foto.audioGain)
    expect(de.foto.audioGain).not.toBe(de.foto.audioLevel)
  })

  it('second click on a preset keeps the switch on', async () => {
    const img = makeImage()
    state.currentActiveImage.value = img
    await mountPanel()
    button('Pulse').click()
    await tick()
    expect(state.activeAudioPreset.value).toBe('pulse')
    button('Pulse').click()
    await tick()
    expect(state.activeAudioPreset.value).toBe(null)
    expect(isOn(masterSwitch())).toBe(true)
    expect(
      (img as unknown as { fotoSettings: { audioReactive: { enabled: boolean } } }).fotoSettings
        .audioReactive.enabled,
    ).toBe(true)
  })

  it('saves to the chosen slot and enables "Anwenden" only for filled slots', async () => {
    state.currentActiveImage.value = makeImage()
    await mountPanel()
    const slots = () => [...document.querySelectorAll<HTMLButtonElement>('.slot-btn')]
    expect(button(de.foto.apply).disabled).toBe(true)
    slots()[2]!.click()
    await tick()
    expect(slots()[2]!.getAttribute('aria-pressed')).toBe('true')
    button(de.foto.save).click()
    await tick()
    expect(button(de.foto.apply).disabled).toBe(false)
    expect(slots()[2]!.title).toContain('belegt')
    slots()[0]!.click()
    await tick()
    expect(button(de.foto.apply).disabled).toBe(true)
  })
})
