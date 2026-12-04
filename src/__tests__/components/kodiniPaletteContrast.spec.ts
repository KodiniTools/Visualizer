// @vitest-environment node
/**
 * Kontrast der Visualizer-Palette (MP3-Konverter-Farbschema, kodini-visualizer-phase1.css).
 * Prüft in Hell und Dunkel, dass Knopfbeschriftungen und Texte auf allen Flächen
 * WCAG AA (4,5:1) erreichen: Beschriftung auf Akzentknöpfen (auch Hover), Text,
 * Text 2, gedämpfter Text, Links und Akzent als Textfarbe auf Panels.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const SRC = join(dirname(fileURLToPath(import.meta.url)), '../..')
const css = readFileSync(join(SRC, 'styles/kodini-visualizer-phase1.css'), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
)

function tokens(match: (selector: string) => boolean): Record<string, string> {
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!match(m[1]!.replace(/\s+/g, ' ').trim())) continue
    const out: Record<string, string> = {}
    for (const d of m[2]!.matchAll(/(--[a-z0-9-]+)\s*:\s*(#[0-9a-f]{6})\s*;/gi)) {
      out[d[1]!] = d[2]!.toLowerCase()
    }
    return out
  }
  return {}
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

const isLight = (s: string) => s.includes("[data-theme='light']")
const themes = {
  dunkel: tokens((s) => s.startsWith('#app-container') && !isLight(s)),
  hell: tokens((s) => isLight(s) && s.includes('#app-container')),
}

const SURFACES = ['--ds-surface-0', '--ds-surface-1', '--ds-surface-2', '--ds-surface-3']
const TEXTS = ['--ds-text', '--ds-text-2', '--ds-text-3', '--ds-link']

describe.each(Object.entries(themes))('Palette %s', (_name, t) => {
  it('enthält alle geprüften Tokens', () => {
    for (const k of [...SURFACES, ...TEXTS, '--ds-accent', '--ds-accent-hover', '--ds-on-accent']) {
      expect(t[k], k).toMatch(/^#[0-9a-f]{6}$/)
    }
  })

  it('Beschriftung auf Akzentknöpfen (normal und Hover) ≥ 4,5:1', () => {
    expect(contrast(t['--ds-on-accent']!, t['--ds-accent']!)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(t['--ds-on-accent']!, t['--ds-accent-hover']!)).toBeGreaterThanOrEqual(4.5)
  })

  it.each(TEXTS)('%s auf allen Flächen ≥ 4,5:1', (text) => {
    for (const s of SURFACES) {
      expect(contrast(t[text]!, t[s]!), `${text} auf ${s}`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('Akzent als Textfarbe auf Seite und Panels ≥ 4,5:1', () => {
    for (const s of ['--ds-surface-0', '--ds-surface-1', '--ds-surface-2']) {
      expect(contrast(t['--ds-accent']!, t[s]!), s).toBeGreaterThanOrEqual(4.5)
    }
  })
})
