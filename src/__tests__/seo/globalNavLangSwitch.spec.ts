// @vitest-environment node
/**
 * Sprachumschalter der globalen SSI-Navigation: Die aktive Sprache ist wie in
 * den anderen Tools hellgold gefüllt (Kodini 14.12.2026, Werte wie Home #568).
 * Ohne diese Regel greift --accent-color der Navigation (blau).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const template = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')

describe('globale Navigation: aktive Sprache', () => {
  const all = [...template.matchAll(/([^{}]*\.global-nav-lang-btn\.active[^{}]*)\{([^}]*)\}/g)]
  const base = all.filter(
    (rule) => !rule[1]!.includes(':hover') && !rule[2]!.includes('ButtonText'),
  )
  const dark = base.filter((rule) => !rule[1]!.includes('data-theme'))
  const light = base.filter((rule) => rule[1]!.includes('data-theme="light"'))
  const hover = all.filter((rule) => rule[1]!.includes(':hover'))

  it('eine Regel je Theme (Dunkel als Standard, Hell per data-theme)', () => {
    expect(dark).toHaveLength(1)
    expect(light).toHaveLength(1)
  })

  it('Dunkel: Hellgold mit dunkler Schrift #2a1a04, erzwungen', () => {
    const body = dark[0]![2]!
    expect(body).toMatch(
      /background:\s*#e3c798 linear-gradient\(180deg, #f1deba 0%, #e3c798 45%, #d3ab6f 100%\)\s*!important/,
    )
    expect(body).toMatch(/color:\s*#2a1a04\s*!important/)
  })

  it('Hell: Hellgold, weisse Schrift mit Kontur #2a1a04 und Rahmen #7a5218', () => {
    const body = light[0]![2]!
    expect(body).toMatch(
      /background:\s*#ecd6ae linear-gradient\(180deg, #f7e8c9 0%, #ecd6ae 45%, #dcba85 100%\)\s*!important/,
    )
    expect(body).toMatch(/color:\s*#ffffff\s*!important/)
    expect(body).toMatch(/border-color:\s*#7a5218\s*!important/)
    expect(body.match(/#2a1a04/g)).toHaveLength(8)
  })

  it('Kontrastmodus: Kontur aus, Rahmen ButtonText', () => {
    expect(all.some((r) => /text-shadow:\s*none[\s\S]*ButtonText/.test(r[2]!))).toBe(true)
  })

  it('Hover zeigt je Theme den dunkleren Verlauf', () => {
    expect(hover).toHaveLength(2)
    expect(hover.map((h) => h[2]).join(' ')).toMatch(/#e6cca0 0%, #d8b37a 45%, #cc9e5c 100%/)
    expect(hover.map((h) => h[2]).join(' ')).toMatch(/#efdcb6 0%, #e0c290 45%, #d2a96b 100%/)
  })

  it('die allgemeine Farbregel der Navigation nimmt den Sprachknopf aus', () => {
    expect(template).toMatch(/\.global-nav \*:not\([^{]*:not\(\.global-nav-lang-btn\)/)
  })
})
