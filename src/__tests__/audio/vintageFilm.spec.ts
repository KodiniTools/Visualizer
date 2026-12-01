import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  EFFECT_NAMES,
  EFFECT_CATEGORIES,
  calculateEffectValue,
  getMotionOffset,
  resetBeatPulseEnvelope,
} from '../../lib/audio/AudioReactiveEffects'
import {
  calculateVintageFilm,
  seededRandom,
  vintageFilterFragment,
  VINTAGE_FILM_FPS,
} from '../../lib/audio/vintageFilm'
import {
  AUDIO_REACTIVE_PRESETS,
  AUDIO_REACTIVE_PRESET_LIST,
  TEXT_EFFECT_NAMES,
  TICKER_EFFECT_NAMES,
  createAudioReactiveConfig,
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
    expect(vintageFilterFragment(null)).toBe('')
    expect(vintageFilterFragment({})).toBe('')
  })
})

describe('vintageFilm – Einbindung in die Effekt-Engine', () => {
  beforeEach(() => {
    resetBeatPulseEnvelope()
    setAudioAnalysisData(null)
  })
  afterEach(() => {
    resetBeatPulseEnvelope()
    setAudioAnalysisData(null)
  })

  it('ist ein Bild-Effekt der Kategorie „visual“', () => {
    expect(EFFECT_NAMES).toContain('vintageFilm')
    expect(EFFECT_CATEGORIES.visual).toContain('vintageFilm')
  })

  it('calculateEffectValue liefert die Analogfilm-Werte', () => {
    const v = calculateEffectValue('vintageFilm', 0.6, 20_000)
    expect(v.vintageAmount).toBeCloseTo(0.45 + 0.55 * 0.6)
    expect(typeof v.vintageSeed).toBe('number')
  })

  it('reagiert auf den Beat', () => {
    const before = calculateEffectValue('vintageFilm', 0.5, 20_000)
    setAudioAnalysisData({ isBeat: true, beatIntensity: 1 })
    const onBeat = calculateEffectValue('vintageFilm', 0.5, 20_001)
    expect(onBeat.vintageFlash ?? 0).toBeGreaterThan(before.vintageFlash ?? 0)
  })

  it('Bildstand-Wackeln fließt in die Bewegung ein', () => {
    const v = { vintageWeaveX: 1.5, vintageWeaveY: -2 }
    expect(getMotionOffset(v)).toEqual({ x: 1.5, y: -2 })
    const b = applyMotionOffsets({ x: 10, y: 10, width: 5, height: 5 }, { vintageFilm: v })
    expect(b).toMatchObject({ x: 11.5, y: 8 })
  })

  it('Filter für Bilder und Hintergründe/Videos enthalten den Look', () => {
    const fx = { vintageFilm: calculateVintageFilm(0.5, 1000, 0) }
    expect(buildAudioFilterString(fx)).toContain('sepia(')
    const { ctx } = mockCtx()
    applyAudioReactiveFilters(ctx, { hasEffects: true, effects: fx })
    expect(ctx.filter).toContain('sepia(')
  })

  it('wird bei Formen, Texten und Lauftext nicht angeboten', () => {
    expect(SHAPE_EFFECT_NAMES).not.toContain('vintageFilm')
    expect(TEXT_EFFECT_NAMES).not.toContain('vintageFilm')
    expect(TICKER_EFFECT_NAMES).not.toContain('vintageFilm')
  })

  it('Standard-Konfiguration und Preset „Vintage“', () => {
    expect(createAudioReactiveConfig().effects.vintageFilm).toEqual({
      enabled: false,
      intensity: 70,
      source: null,
    })
    expect(AUDIO_REACTIVE_PRESET_LIST.map((p) => p.id)).toContain('vintage')
    const ar = createAudioReactiveConfig()
    ar.effects.scale!.enabled = true
    expect(applyAudioReactivePreset(ar, 'vintage')).toBe(true)
    expect(ar.effects.vintageFilm).toMatchObject({ enabled: true, intensity: 75 })
    expect(ar.effects.scale!.enabled).toBe(false)
    expect(AUDIO_REACTIVE_PRESETS.vintage!.source).toBe('volume')
  })

  it('hat Namen in DE und EN', () => {
    expect(de.foto.effectNames.vintageFilm).toBe('Analogfilm (Vintage)')
    expect(en.foto.effectNames.vintageFilm).toBe('Vintage Film (Analog)')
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
    const { ctx, calls } = mockCtx()
    drawAudioReactiveOverlays(
      ctx,
      { hasEffects: true, effects: { vintageFilm: calculateVintageFilm(0.5, 3000, 0) } },
      0,
      0,
      200,
      100,
    )
    expect(calls).toContain('clip')
    expect(calls).toContain('arc')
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
