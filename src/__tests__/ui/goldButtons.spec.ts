// @vitest-environment node
/**
 * Gefüllte Gold-Buttons: Hellgold nach Kodinitools-Home #568 / Alarmtool #119
 * (src/design-system/kodini-gold-buttons.css). Dunkel: Schrift #2a1a04.
 * Hell: weisse Schrift mit 1-px-Kontur #2a1a04, Rahmen #7a5218.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = join(__dirname, '..', '..', '..')
const css = readFileSync(join(ROOT, 'src/design-system/kodini-gold-buttons.css'), 'utf8')
const main = readFileSync(join(ROOT, 'src/main.ts'), 'utf8')

function luminance(hex: string): number {
  const channel = (i: number): number => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

/** Token-Werte eines Theme-Blocks (erster Block = Dunkel/Standard, zweiter = Hell). */
function block(selector: string): Record<string, string> {
  const start = css.indexOf(selector)
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('\n}', start))
  const out: Record<string, string> = {}
  for (const m of body.matchAll(/(--btn-gold-[\w-]+):\s*([^;]+);/g)) out[m[1]!] = m[2]!.trim()
  return out
}
const dark = block(":root,\n[data-theme='dark']")
const light = block("[data-theme='light'] {")
const stops = (t: Record<string, string>, kind: '' | 'hover-' | 'active-') =>
  [1, 2, 3].map((n) => t[`--btn-gold-${kind}${n}`]!)

describe('Hellgold-Buttons', () => {
  it('wird direkt nach den Tokens geladen', () => {
    expect(main).toContain("import './design-system/kodini-gold-buttons.css'")
  })

  it('Goldstufen wie Home #568 / Alarmtool #119', () => {
    expect(stops(dark, '')).toEqual(['#f1deba', '#e3c798', '#d3ab6f'])
    expect(stops(light, '')).toEqual(['#f7e8c9', '#ecd6ae', '#dcba85'])
    expect(stops(dark, 'hover-')).toEqual(['#e6cca0', '#d8b37a', '#cc9e5c'])
    expect(stops(light, 'hover-')).toEqual(['#efdcb6', '#e0c290', '#d2a96b'])
  })

  it.each(['', 'hover-', 'active-'] as const)(
    'Dunkel %s: Schrift #2a1a04 erreicht auf jeder Stufe ≥ 6,8:1',
    (kind) => {
      expect(dark['--btn-gold-text']).toBe('#2a1a04')
      for (const s of stops(dark, kind)) expect(contrast('#2a1a04', s)).toBeGreaterThanOrEqual(6.8)
    },
  )

  it.each(['', 'hover-', 'active-'] as const)(
    'Hell %s: Kontur #2a1a04 gegen Gold ≥ 6,8:1, Weiss gegen Kontur ≥ 16:1',
    (kind) => {
      expect(light['--btn-gold-text']).toBe('#ffffff')
      for (const s of stops(light, kind)) expect(contrast('#2a1a04', s)).toBeGreaterThanOrEqual(6.8)
      expect(contrast('#ffffff', '#2a1a04')).toBeGreaterThanOrEqual(16)
    },
  )

  it('Hell: geschlossene 8-fache Kontur, Rahmen #7a5218 ≥ 6,3:1 gegen helle Seiten', () => {
    expect(light['--btn-gold-contour']!.match(/var\(--btn-gold-ink\)/g)).toHaveLength(8)
    expect(light['--btn-gold-border']).toBe('#7a5218')
    for (const page of ['#f6f5f1', '#fafafa', '#ffffff'])
      expect(contrast('#7a5218', page)).toBeGreaterThanOrEqual(6.3)
    expect(dark['--btn-gold-contour']).toBe('none')
  })

  it('Fokusring je Theme ≥ 3:1 gegen die Seite', () => {
    expect(contrast(light['--btn-gold-focus']!, '#ffffff')).toBeGreaterThanOrEqual(3)
    expect(contrast(dark['--btn-gold-focus']!, '#0a1324')).toBeGreaterThanOrEqual(3)
    expect(css).toMatch(/:focus-visible \{\s*outline: 3px solid var\(--btn-gold-focus\);/)
  })

  it('Gedrückt, Deaktiviert und Kontrastmodus sind definiert', () => {
    expect(css).toContain(":active:not(:disabled, [aria-disabled='true'])")
    expect(css).toContain("):is(:disabled, [aria-disabled='true'])")
    expect(css).toMatch(
      /@media \(forced-colors: active\)[\s\S]*border-color: ButtonText;\s*text-shadow: none;/,
    )
  })

  it('deckt Primärbuttons, Seiten-CTAs und aktive Auswahlknöpfe ab', () => {
    for (const selector of [
      '.kt-btn-gold',
      '.ui-button--primary',
      '.ui-icon-button--primary',
      '.landing-page .lp-btn-hero',
      '.blog-page .nav-cta',
      '.internal-landing .btn-primary',
      '.handoff-banner__accept',
      '.btn-screenshot',
      '.preset-btn.active',
      '.visualizer-btn.active',
      '.source-btn.active',
    ])
      expect(css).toContain(selector)
    expect(css).toContain('background-image: var(--btn-gold-bg);')
    expect(css).toContain('text-shadow: var(--btn-gold-contour);')
  })
})
