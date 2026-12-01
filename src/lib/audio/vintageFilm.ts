/**
 * Audio-reaktive „Analogfilm“-Effekte (Vintage / Archivmaterial): reine
 * Berechnung ohne DOM. Der Look besteht aus sieben einzeln schaltbaren
 * Effekten (FILM_EFFECT_NAMES), jeder mit eigener Audio-Quelle und Intensität. Liefert die Parameter, die der Overlay-Zeichner
 * (canvasObjects/vintageFilmOverlay) und die Filter-Builder lesen.
 *
 * Der Grund-Look (ausgeblichene Sepia-Farben, Vignette, Körnung, ein Kratzer)
 * ist bei aktiviertem Effekt immer sichtbar; die Musik verstärkt Körnung,
 * Kratzer, Staub, Flackern und das Bildstand-Wackeln. Auf einem Beat kommt
 * ein kurzer Schmutz-/Licht-Stoß hinzu.
 *
 * Zufall ist an die Zeit gebunden (Film-Bildrate 18 fps), damit Kratzer und
 * Staub wie echtes Filmmaterial pro Filmbild wechseln und ein Bild nicht in
 * jedem Render-Frame neu würfelt.
 *
 * @module audio/vintageFilm
 */

/** Filmbilder pro Sekunde (Stummfilm-Kadenz) */
export const VINTAGE_FILM_FPS = 18
/** Dauer, über die ein Kratzer an ähnlicher Stelle bleibt (ms) */
export const VINTAGE_SCRATCH_HOLD_MS = 900

/** Ergebnis der Berechnung (alle Werte endlich und begrenzt) */
export interface VintageFilmValues {
  /** Gesamtstärke 0–1 (Grund-Look + Musik) */
  vintageAmount: number
  /** Helligkeit in % für den Filter (Flackern) */
  vintageFlicker: number
  /** Deckkraft der Körnung 0–1 */
  vintageGrain: number
  /** Anzahl Kratzer */
  vintageScratches: number
  /** Anzahl Staubkörner */
  vintageDust: number
  /** Stärke der Vignette 0–1 */
  vintageVignette: number
  /** Licht-Stoß auf dem Beat 0–1 */
  vintageFlash: number
  /** Bildstand-Wackeln in px */
  vintageWeaveX: number
  vintageWeaveY: number
  /** Zufalls-Seed je Filmbild */
  vintageSeed: number
  /** Zufalls-Seed je Kratzer-Abschnitt (wechselt langsamer) */
  vintageScratchSeed: number
}

/**
 * Deterministischer Zufallsgenerator (mulberry32).
 * @param {number} seed - beliebige ganze Zahl
 * @returns {() => number} liefert Werte in [0, 1)
 */
export function seededRandom(seed: number): () => number {
  let a = (seed | 0) ^ 0x9e3779b9
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0)

/**
 * Berechnet die Effektwerte.
 * @param {number} level - normierter Pegel 0–1 (schon mit Intensität verrechnet)
 * @param {number} time - Zeitstempel in ms
 * @param {number} beatEnv - Beat-Hüllkurve 0–1 (springt auf dem Beat hoch)
 */
export function calculateVintageFilm(
  level: number,
  time: number,
  beatEnv: number,
): VintageFilmValues {
  const l = clamp01(level)
  const env = clamp01(beatEnv)
  const t = Number.isFinite(time) ? time : 0
  const frame = Math.floor((t * VINTAGE_FILM_FPS) / 1000)
  const rand = seededRandom(frame)

  const amount = clamp01(0.45 + 0.55 * l)
  // Flackern: zufällige Helligkeit je Filmbild, Ausschlag wächst mit dem Pegel
  const flickerSpan = 0.05 + 0.13 * l + 0.08 * env
  const flicker = 100 + (rand() - 0.5) * 2 * flickerSpan * 100 + env * 6
  // Bildstand: kleines Ruckeln, stärker auf dem Beat
  const weave = 0.4 + 1.6 * l + 3 * env
  const weaveX = (rand() - 0.5) * weave * 0.6
  const weaveY = (rand() - 0.5) * 2 * weave

  return {
    vintageAmount: amount,
    vintageFlicker: Math.max(70, Math.min(125, flicker)),
    vintageGrain: clamp01(0.18 + 0.24 * l + 0.08 * env),
    vintageScratches: Math.round(2 + l * 5 + env * 2),
    vintageDust: Math.round(8 + l * 22 + env * 25),
    vintageVignette: clamp01(0.5 + 0.25 * l + 0.1 * env),
    vintageFlash: clamp01(env * env * 0.35),
    vintageWeaveX: weaveX,
    vintageWeaveY: weaveY,
    vintageSeed: frame,
    vintageScratchSeed: Math.floor(t / VINTAGE_SCRATCH_HOLD_MS),
  }
}

/** Einzel-Effekte des Analogfilm-Looks (Reihenfolge = Anzeige im Panel) */
export const FILM_EFFECT_NAMES = Object.freeze([
  'filmFade',
  'filmGrain',
  'filmScratches',
  'filmDust',
  'filmFlicker',
  'filmVignette',
  'filmWeave',
] as const)

export type FilmEffectName = (typeof FILM_EFFECT_NAMES)[number]

/** Früherer Sammel-Effekt (PR #951); wird beim Laden auf die Einzel-Effekte verteilt */
export const LEGACY_VINTAGE_EFFECT = 'vintageFilm'

export function isFilmEffect(name: string): name is FilmEffectName {
  return (FILM_EFFECT_NAMES as readonly string[]).includes(name)
}

/**
 * Berechnet die Werte EINES Einzel-Effekts. Jeder Effekt hat seinen eigenen
 * Pegel (eigene Quelle/Intensität) und liefert nur seine Felder, damit die
 * Effekte unabhängig schaltbar sind.
 */
export function calculateFilmEffect(
  name: FilmEffectName,
  level: number,
  time: number,
  beatEnv: number,
): Partial<VintageFilmValues> {
  const v = calculateVintageFilm(level, time, beatEnv)
  switch (name) {
    case 'filmFade':
      return { vintageAmount: v.vintageAmount }
    case 'filmGrain':
      return { vintageGrain: v.vintageGrain, vintageSeed: v.vintageSeed }
    case 'filmScratches':
      return {
        vintageScratches: v.vintageScratches,
        vintageSeed: v.vintageSeed,
        vintageScratchSeed: v.vintageScratchSeed,
      }
    case 'filmDust':
      return { vintageDust: v.vintageDust, vintageSeed: v.vintageSeed }
    case 'filmFlicker':
      return {
        vintageFlicker: v.vintageFlicker,
        vintageFlash: v.vintageFlash,
        vintageSeed: v.vintageSeed,
      }
    case 'filmVignette':
      return { vintageVignette: v.vintageVignette }
    case 'filmWeave':
      return { vintageWeaveX: v.vintageWeaveX, vintageWeaveY: v.vintageWeaveY }
  }
}

/**
 * Führt die Werte aller aktiven Einzel-Effekte zu einem Objekt zusammen
 * (für Filter und Overlay). null, wenn kein Analogfilm-Effekt aktiv ist.
 */
export function mergeFilmValues(
  fx: Record<string, Partial<VintageFilmValues> | null | undefined> | null | undefined,
): Partial<VintageFilmValues> | null {
  if (!fx) return null
  let merged: Partial<VintageFilmValues> | null = null
  for (const name of FILM_EFFECT_NAMES) {
    const values = fx[name]
    if (values) merged = Object.assign(merged ?? {}, values)
  }
  return merged
}

/** Minimal-Form eines Effekt-Eintrags für die Migration */
interface LooseEffect {
  enabled?: unknown
  intensity?: unknown
  source?: unknown
  [extra: string]: unknown
}

/**
 * Verteilt den früheren Sammel-Effekt `vintageFilm` in-place auf die
 * Einzel-Effekte (gleiche Intensität und Quelle) und entfernt ihn.
 * Bereits vorhandene Einzel-Effekte bleiben unverändert, wenn sie aktiv sind.
 * @returns {boolean} true, wenn migriert wurde
 */
export function migrateVintageFilm(effects: unknown): boolean {
  if (!effects || typeof effects !== 'object') return false
  const map = effects as Record<string, LooseEffect | undefined>
  if (!Object.prototype.hasOwnProperty.call(map, LEGACY_VINTAGE_EFFECT)) return false
  const legacy = map[LEGACY_VINTAGE_EFFECT]
  delete map[LEGACY_VINTAGE_EFFECT]
  if (!legacy || !legacy.enabled) return true
  const intensity = typeof legacy.intensity === 'number' ? legacy.intensity : 70
  const source = typeof legacy.source === 'string' && legacy.source ? legacy.source : null
  for (const name of FILM_EFFECT_NAMES) {
    if (map[name]?.enabled) continue
    map[name] = { ...map[name], enabled: true, intensity, source }
  }
  return true
}

/**
 * CSS-Filter-Fragment: ausgeblichene, warme Farben (filmFade) und
 * Flacker-Helligkeit (filmFlicker), jeweils nur wenn der Wert vorliegt.
 * @returns {string} mit führendem Leerzeichen je Fragment, '' ohne Werte
 */
export function vintageFilterFragment(
  values: { vintageAmount?: number; vintageFlicker?: number } | null | undefined,
): string {
  if (!values) return ''
  let filter = ''
  if (typeof values.vintageAmount === 'number') {
    const a = clamp01(values.vintageAmount)
    filter += ` sepia(${Math.round(35 + 40 * a)}%) saturate(${Math.round(85 - 30 * a)}%) contrast(${Math.round(104 + 10 * a)}%)`
  }
  if (typeof values.vintageFlicker === 'number') {
    filter += ` brightness(${Math.round(values.vintageFlicker)}%)`
  }
  return filter
}
