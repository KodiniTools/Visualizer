import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import LandingPage from '../../components/LandingPage.vue'
import { setLocale } from '../../lib/i18n'
import de from '../../lib/i18n/de'
import en from '../../lib/i18n/en'
import { Visualizers } from '../../lib/visualizers/index'
import { blogArticles } from '../../data/blogArticles'

// Landing-Texte (Kodini 17.12.2026): einheitliche Visualizer-Zahl, 3-Schritte-
// Anleitung zwischen Funktionen und FAQ, passende KodiniTools nach dem Blog.
const stubs = { AdminPanel: true, LoginModal: true }

let wrapper: VueWrapper

async function mountLanding() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: LandingPage },
      { path: '/app', component: { template: '<div />' } },
      { path: '/blog', component: { template: '<div />' } },
    ],
  })
  await router.push('/')
  await router.isReady()
  wrapper = mount(LandingPage, { global: { plugins: [router], stubs } })
  await flushPromises()
}

beforeEach(async () => {
  setActivePinia(createPinia())
  localStorage.clear()
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new Error('offline'))),
  )
  await setLocale('de')
  await mountLanding()
})

afterEach(() => {
  wrapper?.unmount()
  vi.unstubAllGlobals()
})

/** Alle Zahlen der Form „170+“ bzw. „Über 170“ aus einem Text. */
function claimedCounts(text: string): number[] {
  return [...text.matchAll(/(\d{2,3})\+|(?:über|over|Über) (\d{2,3})/g)].map((m) =>
    Number(m[1] ?? m[2]),
  )
}

describe('LandingPage – Visualizer-Zahl', () => {
  it('Landing und Blog-Karten nennen dieselbe Zahl, die der Katalog auch erfüllt', () => {
    const total = Object.keys(Visualizers).length
    const texts = [
      de.features.cards[0]?.title ?? '',
      en.features.cards[0]?.title ?? '',
      ...blogArticles.flatMap((a) => [a.title.de, a.title.en]),
    ]
    const counts = texts.flatMap(claimedCounts)
    expect(counts.length).toBeGreaterThanOrEqual(4)
    expect(new Set(counts).size).toBe(1)
    expect(counts[0]).toBeLessThanOrEqual(total)
  })
})

describe('LandingPage – Anleitung in drei Schritten', () => {
  it('steht zwischen Funktionen und FAQ und zeigt drei nummerierte Schritte', () => {
    const ids = wrapper.findAll('section').map((s) => s.attributes('id') ?? s.classes()[0])
    const features = ids.indexOf('features')
    const howTo = ids.indexOf('how-to')
    const faq = ids.indexOf('faq')
    expect(features).toBeGreaterThanOrEqual(0)
    expect(howTo).toBeGreaterThan(features)
    expect(faq).toBeGreaterThan(howTo)

    const steps = wrapper.findAll('#how-to .lp-step')
    expect(steps).toHaveLength(3)
    expect(steps.map((s) => s.find('.lp-step-number').text())).toEqual(['1', '2', '3'])
    expect(steps[0]?.find('h3').text()).toBe(de.howTo.steps[0]?.title)
  })

  it('wechselt mit der Sprache', async () => {
    await setLocale('en')
    await flushPromises()
    expect(wrapper.find('#lp-howto-title').text()).toBe(en.howTo.title)
    expect(wrapper.find('#how-to .lp-step h3').text()).toBe(en.howTo.steps[0]?.title)
  })
})

describe('LandingPage – passende KodiniTools', () => {
  it('verlinkt Audio-Normalizer, Audio-Schneider und Audio-Konverter nach dem Blog', async () => {
    const ids = wrapper.findAll('section').map((s) => s.attributes('id') ?? s.classes()[0])
    expect(ids.indexOf('lp-related')).toBeGreaterThan(ids.indexOf('blog'))

    const hrefs = () => wrapper.findAll('.lp-related-card').map((a) => a.attributes('href'))
    expect(hrefs()).toEqual([
      'https://kodinitools.com/audionormalisierer/',
      'https://kodinitools.com/audio-cutter/',
      'https://kodinitools.com/audiokonverter/',
    ])

    await setLocale('en')
    await flushPromises()
    expect(hrefs().every((h) => h?.endsWith('?lang=en'))).toBe(true)
  })
})

describe('LandingPage – ohne Icons und Symbole (Kodini 17.12.2026)', () => {
  it('enthält keine SVG-Icons, Pfeile oder Emojis', () => {
    // Ausnahme: Pause/Weiter-Knöpfe der Live-Vorschau sind Bedienelemente.
    const svgs = wrapper.findAll('svg').filter((svg) => !svg.element.closest('.hero-showcase'))
    expect(svgs).toHaveLength(0)
    expect(wrapper.find('.lp-feature-icon').exists()).toBe(false)
    const text = wrapper.text()
    expect(text).not.toMatch(/[→▶►]/)
    expect(text).not.toMatch(/\p{Extended_Pictographic}/u)
  })
})

describe('Landing-Texte – Typografie', () => {
  const landingTexts = (lang: typeof de | typeof en) =>
    JSON.stringify([
      lang.hero.tagline,
      lang.hero.subtitle,
      lang.features,
      lang.benefits,
      lang.howTo,
      lang.relatedTools,
      lang.faq,
      lang.cta,
    ])

  it('keine geraden Anführungszeichen und keine Bindestriche als Gedankenstrich', () => {
    for (const lang of [de, en]) {
      const text = landingTexts(lang)
      // JSON.stringify maskiert echte Anführungszeichen im Text als \"
      expect(text).not.toContain('\\"')
      expect(text).not.toContain(' - ')
    }
  })

  it('FAQ spricht beim Laden der Audiodatei nicht von „hochladen“', () => {
    const formats = de.faq.items[1]?.answer ?? ''
    expect(formats).not.toMatch(/hochladen/)
    expect(formats).toMatch(/laden/)
  })
})
