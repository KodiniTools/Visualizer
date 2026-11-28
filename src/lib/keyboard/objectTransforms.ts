/**
 * Verschieben und Größe ändern per Pfeiltaste (relative Koordinaten 0–1).
 * Schrittweite in Pixeln: 5, mit Shift 20.
 */

const STEP_PX = 5
const FAST_STEP_PX = 20
const MIN_SIZE_PX = 10

// Richtung → Vorzeichen je Achse (x, y)
export type ArrowDirection = 'arrowup' | 'arrowdown' | 'arrowleft' | 'arrowright'

/** Objekt mit relativer Position/Größe (0–1) */
export interface RelObject {
  relX: number
  relY: number
  relWidth: number
  relHeight: number
  imageObject?: { width: number; height: number }
}

type CanvasSize = { width: number; height: number }
type ResizeEntry = ['width' | 'height', number]

const MOVE: Record<ArrowDirection, [number, number]> = {
  arrowup: [0, -1],
  arrowdown: [0, 1],
  arrowleft: [-1, 0],
  arrowright: [1, 0],
}

// Richtung → geänderte Seite + Vorzeichen; die andere Seite folgt dem Seitenverhältnis
const RESIZE: Record<ArrowDirection, ResizeEntry> = {
  arrowup: ['height', -1],
  arrowdown: ['height', 1],
  arrowleft: ['width', -1],
  arrowright: ['width', 1],
}

function relativeSteps(canvas: CanvasSize, fast: boolean) {
  const step = fast ? FAST_STEP_PX : STEP_PX
  return { x: step / canvas.width, y: step / canvas.height }
}

/** Objekt um einen Schritt verschieben. */
export function moveObject(
  obj: RelObject,
  direction: string,
  canvas: CanvasSize,
  fast = false,
): void {
  const delta = MOVE[direction as ArrowDirection] as [number, number] | undefined
  if (!delta) return
  const step = relativeSteps(canvas, fast)
  if (delta[0] < 0) obj.relX -= step.x
  else if (delta[0] > 0) obj.relX += step.x
  if (delta[1] < 0) obj.relY -= step.y
  else if (delta[1] > 0) obj.relY += step.y
}

/** Bild um einen Schritt vergrößern/verkleinern (Seitenverhältnis bleibt, min. 10 px). */
export function resizeImageObject(
  obj: RelObject & { imageObject: { width: number; height: number } },
  direction: string,
  canvas: CanvasSize,
  fast = false,
): void {
  const change = RESIZE[direction as ArrowDirection] as ResizeEntry | undefined
  const step = relativeSteps(canvas, fast)
  const aspectRatio = obj.imageObject.width / obj.imageObject.height

  if (change) {
    const [side, sign] = change
    if (side === 'height') {
      if (sign < 0) obj.relHeight -= step.y
      else obj.relHeight += step.y
      obj.relWidth = obj.relHeight * aspectRatio
    } else {
      if (sign < 0) obj.relWidth -= step.x
      else obj.relWidth += step.x
      obj.relHeight = obj.relWidth / aspectRatio
    }
  }

  const minSize = MIN_SIZE_PX / Math.min(canvas.width, canvas.height)
  if (obj.relWidth < minSize) obj.relWidth = minSize
  if (obj.relHeight < minSize) obj.relHeight = minSize
}

/** Text mit gemessenen Bounds und Schriftgröße (≤ 1 = relativ zur Canvas-Höhe) */
export interface RelTextObject extends RelObject {
  fontSize: number
}

const MIN_TEXT_FONT_PX = 8

/**
 * Text um einen Schritt vergrößern/verkleinern wie bei Bildern: Pfeil
 * hoch/runter ändert die Höhe, links/rechts die Breite um etwa 5 px (Shift 20 px).
 * Die Schriftgröße wird im selben Verhältnis skaliert (wie beim Ziehen am
 * Griff) und auf ganze Pixel gerundet, die Bounds folgen ihr. Die Position
 * (oben links) bleibt. Unter 8 px Schrift passiert nichts.
 */
export function resizeTextObject(
  obj: RelTextObject,
  direction: string,
  canvas: CanvasSize,
  fast = false,
): void {
  const change = RESIZE[direction as ArrowDirection] as ResizeEntry | undefined
  if (!change) return
  const widthPx = obj.relWidth * canvas.width
  const heightPx = obj.relHeight * canvas.height
  // Leerer oder ungemessener Text: kein Seitenverhältnis, nichts skalieren
  if (!(widthPx > 0) || !(heightPx > 0) || !(obj.fontSize > 0)) return

  const [side, sign] = change
  const step = fast ? FAST_STEP_PX : STEP_PX
  const current = side === 'height' ? heightPx : widthPx
  let newFontSize = obj.fontSize * ((current + sign * step) / current)
  if (obj.fontSize > 1) {
    // Pixel-Schriftgrößen ganzzahlig halten (Anzeige im Panel), mind. 1 px Änderung
    newFontSize = Math.round(newFontSize)
    if (newFontSize === obj.fontSize) newFontSize += sign
  }
  const fontPx = newFontSize <= 1 ? newFontSize * canvas.height : newFontSize
  if (!(newFontSize > 0) || fontPx < MIN_TEXT_FONT_PX) return

  // Bounds im selben Verhältnis wie die Schrift
  const scale = newFontSize / obj.fontSize
  obj.fontSize = newFontSize
  obj.relWidth *= scale
  obj.relHeight *= scale
}
