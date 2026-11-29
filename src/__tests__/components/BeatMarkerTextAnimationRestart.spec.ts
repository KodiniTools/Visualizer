/**
 * Wiedergabe ab 0:00 spielt Text-Animationen neu ab (wie bei Formen), damit
 * ein beim Hinzufügen gestartetes Einblenden in der Aufnahme zu sehen ist.
 * Fortsetzen mitten im Track lässt den Stand unverändert.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { defineComponent, ref, nextTick } from 'vue'
import { mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { stub } from '../helpers/canvasStubs'
import { useBeatMarkers } from '../../composables/useBeatMarkers'
import { usePlayerStore } from '../../stores/playerStore'
import { useMarkerTransitionStore } from '../../stores/markerTransitionStore'
import type { TextObject } from '../../lib/textManager/types'

const Host = defineComponent({
  setup() {
    return useBeatMarkers(() => {})
  },
  template: '<div />',
})

let wrapper: VueWrapper
let playerStore: ReturnType<typeof usePlayerStore>
let text: TextObject

function playedText(): TextObject {
  return stub<TextObject>({
    id: 1,
    content: 'Hallo',
    opacity: 100,
    animation: {
      type: 'fade',
      fade: { enabled: true, duration: 1000, direction: 'in' },
      _state: { startTime: 111, isPlaying: true, currentIndex: 5, fadeStartTime: 222 },
    },
  })
}

beforeEach(async () => {
  setActivePinia(createPinia())
  localStorage.clear()
  playerStore = usePlayerStore()
  useMarkerTransitionStore().enabled = false
  playerStore.duration = 300
  playerStore.audioRef = stub({ currentTime: 0 })
  text = playedText()
  const cm = ref(stub({ textManager: { textObjects: [text] }, redrawCallback() {} }))
  wrapper = mount(Host, { global: { provide: { canvasManager: cm } } })
  await nextTick()
})

afterEach(() => wrapper?.unmount())

async function play(at: number) {
  playerStore.audioRef!.currentTime = at
  playerStore.currentTime = at
  playerStore.isPlaying = true
  await nextTick()
}

describe('Text-Animationen bei Wiedergabe-Start', () => {
  it('ab 0:00 beginnen alle Text-Animationen von vorn', async () => {
    await play(0)
    expect(text.animation!._state).toMatchObject({
      startTime: null,
      isPlaying: false,
      currentIndex: 0,
      fadeStartTime: null,
    })
  })

  it('Fortsetzen mitten im Track lässt die Animation weiterlaufen', async () => {
    await play(42)
    expect(text.animation!._state!.fadeStartTime).toBe(222)
  })
})
