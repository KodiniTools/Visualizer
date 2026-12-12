// @vitest-environment jsdom
// Standardwerte der Aufnahme-Einstellungen: Die MP4-Umwandlung auf dem Server
// (Upload der Aufnahme) ist ab Werk aus und startet nur nach aktiver Wahl.
import { describe, it, expect } from 'vitest'
import { defineComponent, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { useRecorderSettings } from '../../../composables/recorder/useRecorderSettings'

function setup() {
  setActivePinia(createPinia())
  let api: ReturnType<typeof useRecorderSettings> | undefined
  mount(
    defineComponent({
      setup() {
        api = useRecorderSettings({
          enableGifExport: ref(false),
          gifFps: ref(15),
          gifWidth: ref(480),
          enableHqExport: ref(false),
          hqFps: ref(30),
        })
        return () => null
      },
    }),
  )
  return api!
}

describe('useRecorderSettings – Standardwerte', () => {
  it('Auto-Konvertierung (Upload zum Server) ist ab Werk aus', () => {
    expect(setup().enableServerConversion.value).toBe(false)
  })

  it('MP4-Qualität bleibt „social“ für die manuelle Umwandlung', () => {
    expect(setup().conversionQuality.value).toBe('social')
  })
})
