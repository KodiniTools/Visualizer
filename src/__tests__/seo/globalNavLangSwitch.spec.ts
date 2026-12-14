// @vitest-environment node
/**
 * Sprachumschalter der globalen SSI-Navigation: Die aktive Sprache wird seit
 * 14.12.2026 nur zentral im Home-Partial gestylt (Kodinitools-Home
 * src/styles/nav-lang-switcher.css, Hellgold hell/dunkel). Der Visualizer
 * färbt sie nicht mehr selbst; die allgemeine Farbregel nimmt sie weiter aus.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const template = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')
const styleCss = readFileSync(resolve(process.cwd(), 'src/lib/style.css'), 'utf8')

describe('globale Navigation: aktive Sprache', () => {
  it('keine eigene Regel für die aktive Sprache (index.html, style.css)', () => {
    expect(template).not.toMatch(/\.global-nav-lang-btn\.active/)
    expect(styleCss).not.toMatch(/\.global-nav-lang-btn\.active/)
  })

  it('die allgemeine Farbregel der Navigation nimmt den Sprachknopf aus', () => {
    expect(template).toMatch(/\.global-nav \*:not\([^{]*:not\(\.global-nav-lang-btn\)/)
  })
})
