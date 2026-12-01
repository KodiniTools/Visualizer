/**
 * Zeichnet den „Analogfilm“-Look über eine bereits gezeichnete Fläche
 * (Bild, Video, Hintergrund, Kachel): Körnung, Staub, Fussel, Kratzer,
 * Vignette und einen kurzen Licht-Stoß auf dem Beat.
 *
 * Die Werte stammen aus audio/vintageFilm (calculateVintageFilm). Alles wird
 * auf das Rechteck geclippt; Filter/Schatten des Bildes wirken nicht auf das
 * Overlay, die Deckkraft (globalAlpha) der Ebene schon.
 *
 * @module canvasObjects/vintageFilmOverlay
 */
import type { EffectValues } from '../audio/AudioReactiveEffects'
import { seededRandom } from '../audio/vintageFilm'
import type { Rect } from './geometry'

/** Kantenlänge einer Körnungs-Kachel in px */
const GRAIN_TILE = 160
/** Anzahl vorberechneter Körnungs-Kacheln (wechseln je Filmbild) */
const GRAIN_VARIANTS = 4

let grainTiles: HTMLCanvasElement[] | null = null
let grainUnavailable = false

/** Erzeugt einmalig graue Rausch-Kacheln (null ohne Canvas-Unterstützung). */
function getGrainTiles(): HTMLCanvasElement[] | null {
  if (grainTiles || grainUnavailable) return grainTiles
  try {
    if (typeof document === 'undefined') throw new Error('no document')
    const tiles: HTMLCanvasElement[] = []
    for (let v = 0; v < GRAIN_VARIANTS; v++) {
      const c = document.createElement('canvas')
      c.width = GRAIN_TILE
      c.height = GRAIN_TILE
      const g = c.getContext('2d')
      if (!g || typeof g.createImageData !== 'function') throw new Error('no 2d context')
      const img = g.createImageData(GRAIN_TILE, GRAIN_TILE)
      const rand = seededRandom(1000 + v)
      for (let i = 0; i < img.data.length; i += 4) {
        // um Mittelgrau verteilt → „overlay“ hellt/dunkelt gleichmäßig
        const n = 128 + (rand() + rand() - 1) * 110
        img.data[i] = n
        img.data[i + 1] = n
        img.data[i + 2] = n
        img.data[i + 3] = 255
      }
      g.putImageData(img, 0, 0)
      tiles.push(c)
    }
    grainTiles = tiles
  } catch {
    grainUnavailable = true
  }
  return grainTiles
}

/** Nur für Tests: Körnungs-Cache zurücksetzen. */
export function resetVintageGrainCache(): void {
  grainTiles = null
  grainUnavailable = false
}

function drawGrain(ctx: CanvasRenderingContext2D, b: Rect, v: EffectValues, rand: () => number) {
  const alpha = v.vintageGrain ?? 0
  if (alpha <= 0.01 || typeof ctx.createPattern !== 'function') return
  const tiles = getGrainTiles()
  if (!tiles) return
  const tile = tiles[Math.abs(v.vintageSeed ?? 0) % tiles.length] as HTMLCanvasElement
  const pattern = ctx.createPattern(tile, 'repeat')
  if (!pattern) return
  const ox = Math.floor(rand() * GRAIN_TILE)
  const oy = Math.floor(rand() * GRAIN_TILE)
  ctx.save()
  ctx.globalCompositeOperation = 'overlay'
  ctx.globalAlpha *= alpha
  ctx.translate(b.x - ox, b.y - oy)
  ctx.fillStyle = pattern
  ctx.fillRect(ox, oy, b.width, b.height)
  ctx.restore()
}

function drawDust(ctx: CanvasRenderingContext2D, b: Rect, v: EffectValues, rand: () => number) {
  const count = Math.max(0, Math.min(80, Math.round(v.vintageDust ?? 0)))
  if (count === 0) return
  const unit = Math.max(0.6, Math.min(b.width, b.height) / 500)
  ctx.save()
  for (let i = 0; i < count; i++) {
    const x = b.x + rand() * b.width
    const y = b.y + rand() * b.height
    const r = (0.6 + rand() * rand() * 3) * unit
    // Schmutz auf der Kopie ist dunkel, auf dem Negativ hell
    const light = rand() < 0.3
    const a = 0.35 + rand() * 0.5
    ctx.fillStyle = light ? `rgba(255,250,235,${a.toFixed(3)})` : `rgba(18,12,6,${a.toFixed(3)})`
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  // gelegentlich ein Fussel (kurze, gebogene Haarlinie)
  if (rand() < 0.25 + (v.vintageAmount ?? 0) * 0.3) {
    const x = b.x + rand() * b.width
    const y = b.y + rand() * b.height
    const len = (12 + rand() * 30) * unit
    ctx.strokeStyle = `rgba(20,14,8,${(0.45 + rand() * 0.3).toFixed(3)})`
    ctx.lineWidth = Math.max(0.6, 0.8 * unit)
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.quadraticCurveTo(
      x + (rand() - 0.5) * len,
      y + (rand() - 0.5) * len,
      x + (rand() - 0.5) * len,
      y + (rand() - 0.5) * len,
    )
    ctx.stroke()
  }
  ctx.restore()
}

function drawScratches(ctx: CanvasRenderingContext2D, b: Rect, v: EffectValues) {
  const count = Math.max(0, Math.min(12, Math.round(v.vintageScratches ?? 0)))
  if (count === 0) return
  // Lage bleibt über mehrere Filmbilder ähnlich, Sichtbarkeit flackert je Bild
  const place = seededRandom(v.vintageScratchSeed ?? 0)
  const frame = seededRandom((v.vintageSeed ?? 0) * 31 + 7)
  const unit = Math.max(0.6, Math.min(b.width, b.height) / 600)
  ctx.save()
  for (let i = 0; i < count; i++) {
    const baseX = place()
    const startY = place() < 0.6 ? 0 : place() * 0.6
    const endY = Math.min(1, startY + 0.4 + place() * 0.6)
    const light = place() < 0.65
    if (frame() < 0.2) continue // Kratzer setzt kurz aus
    const x = b.x + (baseX + (frame() - 0.5) * 0.004) * b.width
    const a = 0.4 + frame() * 0.45
    ctx.strokeStyle = light ? `rgba(255,248,230,${a.toFixed(3)})` : `rgba(15,10,5,${a.toFixed(3)})`
    ctx.lineWidth = (0.6 + frame() * 1.1) * unit
    ctx.beginPath()
    const y0 = b.y + startY * b.height
    const y1 = b.y + endY * b.height
    const drift = (frame() - 0.5) * 3 * unit
    ctx.moveTo(x, y0)
    ctx.lineTo(x + drift, y1)
    ctx.stroke()
  }
  ctx.restore()
}

function drawFilmVignette(ctx: CanvasRenderingContext2D, b: Rect, v: EffectValues) {
  const strength = Math.min(0.85, v.vintageVignette ?? 0)
  if (strength <= 0.01 || typeof ctx.createRadialGradient !== 'function') return
  const cx = b.x + b.width / 2
  const cy = b.y + b.height / 2
  const grad = ctx.createRadialGradient(
    cx,
    cy,
    Math.min(b.width, b.height) * 0.3,
    cx,
    cy,
    Math.hypot(b.width, b.height) * 0.5,
  )
  grad.addColorStop(0, 'rgba(30,18,6,0)')
  grad.addColorStop(1, `rgba(30,18,6,${strength.toFixed(3)})`)
  ctx.fillStyle = grad
  ctx.fillRect(b.x, b.y, b.width, b.height)
}

function drawFlash(ctx: CanvasRenderingContext2D, b: Rect, v: EffectValues) {
  const flash = v.vintageFlash ?? 0
  if (flash <= 0.01) return
  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  ctx.globalAlpha *= flash
  ctx.fillStyle = 'rgb(255,236,200)'
  ctx.fillRect(b.x, b.y, b.width, b.height)
  ctx.restore()
}

/** Liegt mindestens ein gezeichneter Anteil vor (Filter/Wackeln zählen nicht)? */
function hasOverlay(v: EffectValues): boolean {
  return (
    (v.vintageGrain ?? 0) > 0.01 ||
    (v.vintageScratches ?? 0) >= 1 ||
    (v.vintageDust ?? 0) >= 1 ||
    (v.vintageVignette ?? 0) > 0.01 ||
    (v.vintageFlash ?? 0) > 0.01
  )
}

/**
 * Zeichnet den Analogfilm-Look über das Rechteck `b`.
 * Ohne gültige Werte passiert nichts. Fehler werden geloggt, nicht geworfen.
 */
export function drawVintageFilm(
  ctx: CanvasRenderingContext2D,
  b: Rect,
  values: EffectValues | null | undefined,
): void {
  if (!values || !hasOverlay(values)) return
  if (!(b.width > 0) || !(b.height > 0)) return
  const rand = seededRandom((values.vintageSeed ?? 0) * 7919 + 13)
  ctx.save()
  try {
    ctx.filter = 'none'
    ctx.shadowBlur = 0
    ctx.shadowColor = 'transparent'
    ctx.globalCompositeOperation = 'source-over'
    ctx.beginPath()
    ctx.rect(b.x, b.y, b.width, b.height)
    ctx.clip()
    drawFlash(ctx, b, values)
    drawGrain(ctx, b, values, rand)
    drawScratches(ctx, b, values)
    drawDust(ctx, b, values, rand)
    drawFilmVignette(ctx, b, values)
  } catch (e) {
    console.warn('[VintageFilm] Overlay error:', e)
  } finally {
    ctx.restore()
  }
}
