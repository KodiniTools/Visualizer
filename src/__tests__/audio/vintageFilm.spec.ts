import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  EFFECT_NAMES,
  EFFECT_CATEGORIES,
  calculateEffectValue,
  getMotionOffset,
  resetBeatPulseEnvelope,
} from '../../lib/audio/AudioReactiveEffects'
import {
  FILM_EFFECT_NAMES,
  calculateFilmEffect,
  calculateVintageFilm,
  mergeFilmValues,
  migrateVintageFilm,
  seededRandom,
  vintageFilterFragment,
  VINTAGE_FILM_FPS,
} from '../../lib/audio/vintageFilm'
import { computeAudioReactiveValues } from '../../lib/audio/audioReactiveEngine'
import { stub } from '../helpers/canvasStubs'
import {
  AUDIO_REACTIVE_PRESETS,
  AUDIO_REACTIVE_PRESET_LIST,
  TEXT_EFFECT_NAMES,
  TICKER_EFFECT_NAMES,
  createAudioReactiveConfig,
  ensureAudioReactiveConfig,
  applyAudioReactivePreset,
} from '../../lib/audio/audioReactiveConfig'
import { SHAPE_EFFECT_NAMES } from '../../lib/shapes/shapeAudio'
import { buildAudioFilterString, applyMotionOffsets } from '../../lib/multiImage/drawSteps'
import {
  applyAudioReactiveFilters,
  drawAudioReactiveOverlays,
} from '../../lib/canvasManager/rendering/audioReactiveDraw'
import { drawVintageFilm } from '../../lib/canvasObjects/vintageFilmOverlay'
import {
  setAudioAnalysisData as setAudioData,
  type AudioAnalysisData,
} from '../../lib/audio/audioAnalysisData'
import de from '../../lib/i18n/de'
import en from '../../lib/i18n/en'

const setAudioAnalysisData = (data: Partial<AudioAnalysisData> | null) =>
  setAudioData(data as AudioAnalysisData | null)

/** Minimaler 2D-Kontext, der Aufrufe mitschreibt */
function mockCtx() {
  const calls: string[] = []
  const ctx = {
    filter: 'none',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    shadowBlur: 0,
    shadowColor: '',
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    fillStyle: '' as unknown,
    strokeStyle: '' as unknown,
    lineWidth: 1,
    save: vi.fn(() => calls.push('save')),
    restore: vi.fn(() => calls.push('restore')),
    beginPath: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(() => calls.push('clip')),
    arc: vi.fn(() => calls.push('arc')),
    fill: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    stroke: vi.fn(() => calls.push('stroke')),
    translate: vi.fn(),
    fillRect: vi.fn(() => calls.push('fillRect')),
    strokeRect: vi.fn(),
    createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    createPattern: vi.fn(() => null),
  }
  return { ctx: ctx as unknown as CanvasRenderingContext2D, raw: ctx, calls }
}

describe('vintageFilm – Berechnung', () => {
  it('seededRandom ist deterministisch und liegt in [0,1)', () => {
    const a = seededRandom(42)
    const b = seededRandom(42)
    for (let i = 0; i < 50; i++) {
      const v = a()
      expect(v).toBe(b())
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
  })

  it('Grund-Look ist auch bei Stille sichtbar, Musik verstärkt ihn', () => {
    const quiet = calculateVintageFilm(0, 10_000, 0)
    const loud = calculateVintageFilm(1, 10_000, 0)
    expect(quiet.vintageAmount).toBeGreaterThan(0.3)
    expect(loud.vintageAmount).toBe(1)
    expect(loud.vintageGrain).toBeGreaterThan(quiet.vintageGrain)
    expect(loud.vintageScratches).toBeGreaterThan(quiet.vintageScratches)
    expect(loud.vintageDust).toBeGreaterThan(quiet.vintageDust)
    expect(quiet.vintageScratches).toBeGreaterThanOrEqual(1)
  })

  it('Beat gibt Staub-/Licht-Stoß', () => {
    const off = calculateVintageFilm(0.5, 10_000, 0)
    const beat = calculateVintageFilm(0.5, 10_000, 1)
    expect(beat.vintageDust).toBeGreaterThan(off.vintageDust)
    expect(beat.vintageFlash).toBeGreaterThan(0)
    expect(off.vintageFlash).toBe(0)
  })

  it('Zufall wechselt je Filmbild, nicht je Render-Frame', () => {
    const frameMs = 1000 / VINTAGE_FILM_FPS
    const t0 = 50 * frameMs + 1
    const same = calculateVintageFilm(0.5, t0 + 5, 0)
    expect(calculateVintageFilm(0.5, t0, 0)).toEqual(same)
    expect(calculateVintageFilm(0.5, t0 + frameMs, 0).vintageSeed).toBe(same.vintageSeed + 1)
  })

  it('bleibt bei ungültigen Eingaben endlich und begrenzt', () => {
    for (const [l, t, e] of [
      [NaN, NaN, NaN],
      [-5, -1, -3],
      [9, 1e12, 9],
    ] as const) {
      const v = calculateVintageFilm(l, t, e)
      for (const value of Object.values(v)) expect(Number.isFinite(value)).toBe(true)
      expect(v.vintageFlicker).toBeGreaterThanOrEqual(70)
      expect(v.vintageFlicker).toBeLessThanOrEqual(125)
      expect(v.vintageAmount).toBeLessThanOrEqual(1)
    }
  })

  it('Filter-Fragment: ausgeblichen, warm, mit Flacker-Helligkeit', () => {
    const f = vintageFilterFragment({ vintageAmount: 1, vintageFlicker: 92 })
    expect(f).toMatch(/^ sepia\(\d+%\) saturate\(\d+%\) contrast\(\d+%\) brightness\(92%\)$/)
    expect(vintageFilterFragment({ vintageFlicker: 92 })).toBe(' brightness(92%)')
    expect(vintageFilterFragment({ vintageAmount: 1 })).not.toContain('brightness')
    expect(vintageFilterFragment(null)).toBe('')
    expect(vintageFilterFragment({})).toBe('')
  })
})

describe('Analogfilm – Einzel-Effekte in der Effekt-Engine', () => {
  beforeEach(() => {
    resetBeatPulseEnvelope()
    setAudioAnalysisData(null)
  })
  afterEach(() => {
    resetBeatPulseEnvelope()
    setAudioAnalysisData(null)
  })

  it('sieben einzeln schaltbare Bild-Effekte, kein Sammel-Effekt mehr', () => {
    expect(FILM_EFFECT_NAMES).toHaveLength(7)
    for (const name of FILM_EFFECT_NAMES) expect(EFFECT_NAMES).toContain(name)
    expect(EFFECT_CATEGORIES.film).toEqual([...FILM_EFFECT_NAMES])
    expect(EFFECT_NAMES).not.toContain('vintageFilm')
  })

  it('jeder Effekt liefert nur seine eigenen Werte', () => {
    const keys = (name: string) => Object.keys(calculateEffectValue(name, 0.6, 20_000)).sort()
    expect(keys('filmFade')).toEqual(['vintageAmount'])
    expect(keys('filmGrain')).toEqual(['vintageGrain', 'vintageSeed'])
    expect(keys('filmScratches')).toEqual(['vintageScratchSeed', 'vintageScratches', 'vintageSeed'])
    expect(keys('filmDust')).toEqual(['vintageDust', 'vintageSeed'])
    expect(keys('filmFlicker')).toEqual(['vintageFlash', 'vintageFlicker', 'vintageSeed'])
    expect(keys('filmVignette')).toEqual(['vintageVignette'])
    expect(keys('filmWeave')).toEqual(['vintageWeaveX', 'vintageWeaveY'])
  })

  it('jeder Effekt folgt seinem eigenen Pegel', () => {
    const quiet = calculateEffectValue('filmScratches', 0, 20_000)
    const loud = calculateEffectValue('filmScratches', 1, 20_000)
    expect(loud.vintageScratches!).toBeGreaterThan(quiet.vintageScratches!)
    expect(calculateEffectValue('filmFade', 0.6, 20_000).vintageAmount).toBeCloseTo(
      0.45 + 0.55 * 0.6,
    )
  })

  it('reagiert auf den Beat', () => {
    const before = calculateEffectValue('filmDust', 0.5, 20_000)
    setAudioAnalysisData({ isBeat: true, beatIntensity: 1 })
    const onBeat = calculateEffectValue('filmDust', 0.5, 20_001)
    expect(onBeat.vintageDust!).toBeGreaterThan(before.vintageDust!)
  })

  it('mergeFilmValues führt nur aktive Effekte zusammen', () => {
    expect(mergeFilmValues({ hue: {} })).toBeNull()
    expect(mergeFilmValues(null)).toBeNull()
    const merged = mergeFilmValues({
      filmGrain: calculateFilmEffect('filmGrain', 0.5, 1000, 0),
      filmVignette: calculateFilmEffect('filmVignette', 0.5, 1000, 0),
    })
    expect(Object.keys(merged!).sort()).toEqual(['vintageGrain', 'vintageSeed', 'vintageVignette'])
  })

  it('Bildwackeln fließt in die Bewegung ein', () => {
    const v = { vintageWeaveX: 1.5, vintageWeaveY: -2 }
    expect(getMotionOffset(v)).toEqual({ x: 1.5, y: -2 })
    const b = applyMotionOffsets({ x: 10, y: 10, width: 5, height: 5 }, { filmWeave: v })
    expect(b).toMatchObject({ x: 11.5, y: 8 })
  })

  it('Filter: Ausbleichen und Flackern wirken getrennt', () => {
    const fade = { filmFade: calculateFilmEffect('filmFade', 0.5, 1000, 0) }
    const flicker = { filmFlicker: calculateFilmEffect('filmFlicker', 0.5, 1000, 0) }
    expect(buildAudioFilterString(fade)).toContain('sepia(')
    expect(buildAudioFilterString(fade)).not.toContain('brightness(')
    expect(buildAudioFilterString(flicker)).toMatch(/^ brightness\(\d+%\)$/)
    expect(buildAudioFilterString({ filmGrain: calculateFilmEffect('filmGrain', 1, 0, 0) })).toBe(
      '',
    )
    const { ctx } = mockCtx()
    applyAudioReactiveFilters(ctx, { hasEffects: true, effects: fade })
    expect(ctx.filter).toContain('sepia(')
  })

  it('wird bei Formen, Texten und Lauftext nicht angeboten', () => {
    for (const name of FILM_EFFECT_NAMES) {
      expect(SHAPE_EFFECT_NAMES).not.toContain(name)
      expect(TEXT_EFFECT_NAMES).not.toContain(name)
      expect(TICKER_EFFECT_NAMES).not.toContain(name)
    }
  })

  it('Standard-Konfiguration und Preset „Vintage“ schalten alle sieben', () => {
    const fresh = createAudioReactiveConfig()
    for (const name of FILM_EFFECT_NAMES) {
      expect(fresh.effects[name]).toEqual({ enabled: false, intensity: 70, source: null })
    }
    expect(AUDIO_REACTIVE_PRESET_LIST.map((p) => p.id)).toContain('vintage')
    const ar = createAudioReactiveConfig()
    ar.effects.scale!.enabled = true
    expect(applyAudioReactivePreset(ar, 'vintage')).toBe(true)
    for (const name of FILM_EFFECT_NAMES) {
      expect(ar.effects[name]).toMatchObject({ enabled: true, intensity: 75 })
    }
    expect(ar.effects.scale!.enabled).toBe(false)
    expect(AUDIO_REACTIVE_PRESETS.vintage!.source).toBe('volume')
  })

  it('hat Namen in DE und EN', () => {
    for (const name of FILM_EFFECT_NAMES) {
      expect(de.foto.effectNames[name]).toBeTruthy()
      expect(en.foto.effectNames[name]).toBeTruthy()
    }
    expect(de.foto.filmEffects).toBe('Analogfilm (Vintage)')
    expect(en.foto.filmEffects).toBe('Vintage Film (Analog)')
  })
})

describe('Analogfilm – Übernahme des früheren Sammel-Effekts', () => {
  it('aktiver Sammel-Effekt schaltet alle Einzel-Effekte mit Intensität und Quelle', () => {
    const effects: Record<string, { enabled: boolean; intensity: number; source: string | null }> =
      { vintageFilm: { enabled: true, intensity: 55, source: 'midOnset' } }
    expect(migrateVintageFilm(effects)).toBe(true)
    expect(effects.vintageFilm).toBeUndefined()
    for (const name of FILM_EFFECT_NAMES) {
      expect(effects[name]).toEqual({ enabled: true, intensity: 55, source: 'midOnset' })
    }
  })

  it('ausgeschalteter Sammel-Effekt wird nur entfernt', () => {
    const effects: Record<string, unknown> = {
      vintageFilm: { enabled: false, intensity: 70, source: null },
    }
    expect(migrateVintageFilm(effects)).toBe(true)
    expect(effects).toEqual({})
  })

  it('ohne Sammel-Effekt passiert nichts; ungültige Eingaben sind sicher', () => {
    const effects = { filmGrain: { enabled: true, intensity: 20, source: null } }
    expect(migrateVintageFilm(effects)).toBe(false)
    expect(effects.filmGrain.intensity).toBe(20)
    expect(migrateVintageFilm(null)).toBe(false)
    expect(migrateVintageFilm('x')).toBe(false)
  })

  it('bereits aktive Einzel-Effekte behalten ihre Werte', () => {
    const effects: Record<string, { enabled: boolean; intensity: number; source: string | null }> =
      {
        vintageFilm: { enabled: true, intensity: 55, source: null },
        filmGrain: { enabled: true, intensity: 20, source: 'treble' },
      }
    migrateVintageFilm(effects)
    expect(effects.filmGrain).toEqual({ enabled: true, intensity: 20, source: 'treble' })
    expect(effects.filmDust).toMatchObject({ enabled: true, intensity: 55 })
  })

  it('ensureAudioReactiveConfig und die Engine migrieren gespeicherte Einstellungen', () => {
    const saved = {
      enabled: true,
      effects: { vintageFilm: { enabled: true, intensity: 60, source: null } },
    }
    const ar = ensureAudioReactiveConfig(saved)
    expect(ar.effects.vintageFilm).toBeUndefined()
    expect(ar.effects.filmScratches).toMatchObject({ enabled: true, intensity: 60 })

    const raw = {
      enabled: true,
      source: 'bass',
      effects: { vintageFilm: { enabled: true, intensity: 60, source: null } },
    }
    const values = computeAudioReactiveValues(raw, raw, stub({ bass: 200, mid: 0, treble: 0 }))
    expect(Object.keys(values!.effects).sort()).toEqual([...FILM_EFFECT_NAMES].sort())
  })
})

describe('vintageFilm – Overlay', () => {
  const rect = { x: 10, y: 20, width: 400, height: 300 }

  it('zeichnet geclippt Kratzer, Staub und Vignette und stellt den Kontext wieder her', () => {
    const { ctx, raw, calls } = mockCtx()
    raw.filter = 'blur(2px)'
    drawVintageFilm(ctx, rect, calculateVintageFilm(1, 5000, 1))
    expect(calls).toContain('clip')
    expect(calls).toContain('stroke')
    expect(calls).toContain('arc')
    expect(raw.createRadialGradient).toHaveBeenCalled()
    expect(calls.filter((c) => c === 'save').length).toBe(
      calls.filter((c) => c === 'restore').length,
    )
    expect(calls[calls.length - 1]).toBe('restore')
  })

  it('zeichnet nichts ohne Werte oder bei leerer Fläche', () => {
    const { ctx, calls } = mockCtx()
    drawVintageFilm(ctx, rect, null)
    drawVintageFilm(ctx, rect, {})
    drawVintageFilm(ctx, { x: 0, y: 0, width: 0, height: 10 }, calculateVintageFilm(1, 0, 0))
    expect(calls).toEqual([])
  })

  it('ist für dasselbe Filmbild identisch (kein Flimmern pro Render-Frame)', () => {
    const v = calculateVintageFilm(0.7, 12_345, 0.3)
    const a = mockCtx()
    const b = mockCtx()
    drawVintageFilm(a.ctx, rect, v)
    drawVintageFilm(b.ctx, rect, v)
    expect(a.raw.arc.mock.calls).toEqual(b.raw.arc.mock.calls)
    expect(a.raw.moveTo.mock.calls).toEqual(b.raw.moveTo.mock.calls)
  })

  it('wird bei Hintergrund/Kachel/Video über drawAudioReactiveOverlays gezeichnet', () => {
    const { ctx, raw, calls } = mockCtx()
    drawAudioReactiveOverlays(
      ctx,
      {
        hasEffects: true,
        effects: { filmDust: calculateFilmEffect('filmDust', 0.5, 3000, 0) },
      },
      0,
      0,
      200,
      100,
    )
    expect(calls).toContain('clip')
    expect(calls).toContain('arc')
    expect(raw.lineTo).not.toHaveBeenCalled() // Kratzer sind aus
  })

  it('nur Filter-/Bewegungs-Effekte zeichnen kein Overlay', () => {
    const { ctx, calls } = mockCtx()
    drawVintageFilm(ctx, rect, {
      ...calculateFilmEffect('filmFade', 1, 0, 0),
      ...calculateFilmEffect('filmWeave', 1, 0, 0),
    })
    expect(calls).toEqual([])
  })

  it('wirft nicht, wenn der Kontext fehlschlägt', () => {
    const { ctx, raw } = mockCtx()
    raw.arc.mockImplementation(() => {
      throw new Error('boom')
    })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(() => drawVintageFilm(ctx, rect, calculateVintageFilm(1, 0, 1))).not.toThrow()
    expect(raw.restore).toHaveBeenCalled()
    warn.mockRestore()
  })
})
