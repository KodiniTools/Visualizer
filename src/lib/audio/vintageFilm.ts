/**
 * Audio-reaktiver „Analogfilm“-Effekt (Vintage / Archivmaterial): reine
 * Berechnung ohne DOM. Liefert die Parameter, die der Overlay-Zeichner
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

/**
 * CSS-Filter-Fragment des Effekts (ausgeblichene, warme Farben + Flackern).
 * @returns {string} mit führendem Leerzeichen, '' ohne Werte
 */
export function vintageFilterFragment(
  values: { vintageAmount?: number; vintageFlicker?: number } | null | undefined,
): string {
  if (!values || typeof values.vintageAmount !== 'number') return ''
  const a = clamp01(values.vintageAmount)
  const sepia = Math.round(35 + 40 * a)
  const saturate = Math.round(85 - 30 * a)
  const contrast = Math.round(104 + 10 * a)
  const brightness = Math.round(values.vintageFlicker ?? 100)
  return ` sepia(${sepia}%) saturate(${saturate}%) contrast(${contrast}%) brightness(${brightness}%)`
}
