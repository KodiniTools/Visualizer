// @vitest-environment jsdom
// Übernahme-Banner: zeigt den Anzeigenamen des Absenders statt der internen Kennung.
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import HandoffBanner from '../../components/HandoffBanner.vue'
import de from '../../lib/i18n/de'
import en from '../../lib/i18n/en'
import type { HandoffPayload } from '../../lib/core/handoff'

function translator(dict: Record<string, unknown>) {
  return (key: string) =>
    key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], dict) as string
}

const payload = (source: string) =>
  ({
    source,
    images: [{ name: 'a.png', dataUrl: 'data:image/png;base64,AA' }],
  }) as unknown as HandoffPayload

describe('HandoffBanner', () => {
  it('nennt den Bildkonverter mit Namen (DE/EN)', () => {
    const w = mount(HandoffBanner, {
      props: { payload: payload('bildkonverter'), t: translator(de) },
    })
    expect(w.find('strong').text()).toBe('Bild aus Bildkonverter übernehmen?')
    const e = mount(HandoffBanner, {
      props: { payload: payload('bildkonverter'), t: translator(en) },
    })
    expect(e.find('strong').text()).toBe('Import image from Image Converter?')
  })

  it('unbekannte Absender ohne interne Kennung', () => {
    const w = mount(HandoffBanner, { props: { payload: payload('unknown'), t: translator(de) } })
    expect(w.find('strong').text()).toBe(de.handoff.titleGeneric)
  })

  it('Hinweistext nennt „Eigene Bilder“', () => {
    const w = mount(HandoffBanner, {
      props: { payload: payload('bildkonverter'), t: translator(de) },
    })
    expect(w.text()).toContain('„Eigene Bilder“')
  })
})
