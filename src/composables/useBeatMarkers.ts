import { ref, watch, onMounted, onUnmounted, inject, toRaw, type Ref } from 'vue'
import { useI18n } from '../lib/i18n'
import { usePlayerStore } from '../stores/playerStore'
import {
  useBeatMarkerStore,
  nextMarkerLabel,
  type BeatMarker,
  type BeatMarkerAction,
} from '../stores/beatMarkerStore'
import { useVisualizerStore } from '../stores/visualizerStore'
import { useBackgroundBridgeStore, type BackgroundSnapshot } from '../stores/backgroundBridgeStore'
import { useMarkerTransitionStore } from '../stores/markerTransitionStore'
import {
  useLayerPresetStore,
  parseLayerPresetRef,
  type LayerPreset,
} from '../stores/layerPresetStore'
import { formatTimePrecise, parseTimeInput, roundToHundredths } from '../utils/formatTime'
import { resolveBackgroundPreset } from '../utils/backgroundPresets'
import { useHistoryStore } from '../stores/historyStore'
import { getHistoryRecorder } from '../lib/history/historyRecorder'
import { useShapeStore, type Shape } from '../stores/shapeStore'
import { SHAPE_CATEGORIES, SHAPE_GALLERY } from '../lib/shapes/shapes'
import { useImageGallery } from './useImageGallery'
import { loadImageAnimation } from '../lib/imagePlacementSettings'
import { onMarkerTargetEdited, type MarkerTargetEdit } from '../lib/markerTargetEdits'
import {
  cloneImageAnimation,
  createImageAnimation,
  hasImageAnimation,
  type ImageTimedAnimation,
} from '../lib/canvasObjects/imageAnimation'
import {
  captureBackgroundImageDefaults,
  captureBaseBackground,
  discardBaseBackground,
  findGalleryImage,
  releaseVideoBackgrounds,
  resolveBackgroundImageDefaults,
  restoreBaseBackground,
  setBackgroundImageWithDefaults,
  type BackgroundImageDefaults,
  type BaseBackground,
} from '../lib/background/markerBackgroundImage'
import {
  captureBackgroundMediaDefaults,
  findGalleryVideo,
  loadMarkerVideo,
  resolveBackgroundMediaDefaults,
  isMarkerVideoLoop,
  setBackgroundVideoWithDefaults,
  type GalleryVideoEntry,
  type MarkerVideoRef,
} from '../lib/background/markerBackgroundVideo'
import type { TextObject } from '../lib/textManager/types'
import {
  imageDisplaySeconds,
  shapeDisplaySeconds,
  summarizeMarkerDuration,
  textDisplaySeconds,
  videoDisplaySeconds,
  type MarkerDurationSummary,
  type MarkerElementDuration,
} from '../lib/markerDuration'
import { seekTextAnimation } from '../lib/textManager/animation/seek'
import type { CanvasImage, MultiImageManager } from '../lib/multiImageManager'
import type { VideoManager, VideoObject } from '../lib/videoManager'
import {
  markerVideoDuck,
  useMarkerCanvasVideos,
  type CanvasVideoPlacement,
  type MarkerCanvasVideoAction,
} from './beatMarkers/useMarkerCanvasVideos'
import {
  markerTrackDuck,
  markerTrackOffset,
  markerTrackVolume,
  useMarkerAudioTracks,
  type MarkerAudioTrackAction,
} from './beatMarkers/useMarkerAudioTracks'
import { createPlayerDuck } from './beatMarkers/playerDuck'
import { reportVideoDuck } from '../lib/offlineExport/offlineDuckBridge'
import { getAudioEngine } from '../lib/audioEngineBridge'
import type { CanvasManagerRef } from './types'

// Marker-Hintergründe laden Bilder/Videos per Callback nach → Baseline nach
// dieser Zeit erneut übernehmen, damit sie nicht im nächsten Nutzer-Schritt landen.
const MARKER_MEDIA_SETTLE_MS = 3000
/** Standard-Lautstärke des Songs beim Ducking (%) */
const DEFAULT_DUCK_PERCENT = 30

/** Verweis eines Markers auf ein Galerie-Bild (kein Bildinhalt) */
export interface MarkerBackgroundImageRef {
  galleryId?: unknown
  name?: string
  defaults?: BackgroundImageDefaults | null
  /** Animation (Fade/Scale/Slide wie bei Texten) beim Einblenden des Bildes */
  timedAnimation?: ImageTimedAnimation | null
}

/** Felder der Marker-Aktion, die dieses Composable liest und schreibt */
export type MarkerAction = BeatMarkerAction & {
  visualizerVisible?: boolean
  /** Altes Feld (rückwärtskompatibel) */
  hideVisualizer?: boolean
  layerPreset?: Pick<LayerPreset, 'id' | 'name' | 'layers'> | null
  background?: BackgroundSnapshot | null
  backgroundKey?: string | null
  backgroundLabel?: string | null
  shapeId?: string | null
  shapeLabel?: string | null
  /** Platziertes Canvas-Bild, das zum Marker-Zeitpunkt erscheint */
  imageId?: CanvasImage['id'] | null
  imageLabel?: string | null
  backgroundImage?: MarkerBackgroundImageRef | null
  video?: MarkerVideoRef | null
} & MarkerCanvasVideoAction &
  MarkerAudioTrackAction

/** Optionen für useBeatMarkers */
export interface UseBeatMarkersOptions {
  /** Hochgeladene Videos (Video-Panel), wählbar als Marker-Video */
  videoGallery?: Ref<GalleryVideoEntry[]>
  /**
   * Platzieren eines hochgeladenen Videos auf dem Canvas (Video-Panel) –
   * für „Video auf Canvas“ mit einem Galerie-Eintrag.
   */
  canvasVideoPlacement?: CanvasVideoPlacement | null
}

/**
 * Beat-marker management for the sticky player bar: the add/edit form state,
 * marker CRUD, progress-bar positioning, and the watchers that trigger
 * visualizer/color changes as playback crosses markers.
 *
 * @param openMarkersPopover - opens the markers popover, so adding
 *   a marker (incl. via the "M" shortcut) reveals the form.
 * @param options.videoGallery - hochgeladene Videos (Video-Panel), wählbar als Marker-Video.
 * @param options.canvasVideoPlacement - legt hochgeladene Videos auf den Canvas (Video-Panel).
 */
/** Abspielkopf so nah an einem Marker gilt als „auf dem Marker“ (s) */
const SAME_POSITION_TOLERANCE = 0.05
/** Zwei Marker mit diesem Abstand liegen auf derselben Stelle (s) */
const SAME_TIME_TOLERANCE = 0.005

export function useBeatMarkers(
  openMarkersPopover: () => void,
  {
    videoGallery = ref<GalleryVideoEntry[]>([]),
    canvasVideoPlacement = null,
  }: UseBeatMarkersOptions = {},
) {
  const { t } = useI18n()
  const playerStore = usePlayerStore()
  const beatMarkerStore = useBeatMarkerStore()
  const visualizerStore = useVisualizerStore()
  const backgroundBridge = useBackgroundBridgeStore()
  const markerTransition = useMarkerTransitionStore()
  const layerPresetStore = useLayerPresetStore()
  const shapeStore = useShapeStore()
  const { imageGallery } = useImageGallery()
  // Marker-Aktionen während der Wiedergabe sind keine Nutzer-Bearbeitungen →
  // am globalen Undo/Redo-Verlauf vorbei ausführen.
  const historyRecorder = getHistoryRecorder(useHistoryStore())

  // Canvas-Manager (bereitgestellt von VisualizerApp). Wird für die
  // Text-Steuerung der Marker benötigt: Texte werden zum Marker-Zeitpunkt
  // eingeblendet. Kann null sein, solange der Canvas noch nicht bereit ist.
  const canvasManager = inject('canvasManager', ref(null)) as CanvasManagerRef
  // Platzierte Bilder (Foto-Panel) – für die Bild-Aktion der Marker
  const multiImageManager = inject('multiImageManager', ref(null)) as Ref<MultiImageManager | null>
  // Videos auf dem Canvas (Video-Panel) – für „Video auf Canvas“
  const videoManager = inject('videoManager', ref(null)) as Ref<VideoManager | null>
  // Ducking: Marker-Tracks und Marker-Videos senken den Haupt-Song gemeinsam
  // ab (der niedrigste Wert gilt)
  const playerDuck = createPlayerDuck((level) => getAudioEngine()?.setPlayerDuck(level))
  const canvasVideos = useMarkerCanvasVideos({
    setDuck: (level) => {
      playerDuck.set('videos', level)
      reportVideoDuck(level)
    },
    videoManager,
    videoGallery,
    markerActions: () => beatMarkerStore.markers.map((m) => m.action as MarkerAction),
    isPlaying: () => playerStore.isPlaying,
    placement: canvasVideoPlacement,
    formatLabel: (layer, name) =>
      `${t('videoPanel.videoLabel')} ${layer}${name ? ` — ${name}` : ''}`,
  })
  // Playlist-Track, der am Marker zusätzlich einsetzt (gemischt)
  const audioTracks = useMarkerAudioTracks({
    setDuck: (level) => playerDuck.set('tracks', level),
    playlist: () => playerStore.playlist,
    markers: () =>
      beatMarkerStore.markers.map((m) => ({
        id: m.id,
        time: m.time,
        action: m.action as MarkerAction,
      })),
  })

  const showMarkerPanel = ref(false)
  const editingMarkerId = ref<number | null>(null)
  const pendingMarkerTime = ref(0)
  const pendingMarkerTimeInput = ref('0:00.00')
  // Schrittweite des Zeit-Spinners in Sekunden (0.01 = langsam/fein, 1 = schnell/grob)
  const markerTimeStep = ref(0.01)
  const newMarkerVisualizer = ref('')
  const newMarkerColor = ref('#6ea8fe')
  const newMarkerChangeColor = ref(false)
  // Visualizer-Zustand, den dieser Marker erzwingt: true = anzeigen,
  // false = ausblenden (nur Hintergrund + Audio-Reaktiv). Immer wirksam.
  const newMarkerShowVisualizer = ref(true)
  // Ausgewählter Hintergrund pro Marker (Dropdown-Key, z.B. 'user:123' oder
  // 'builtin:neon-dark'; '' = kein Wechsel). Unabhängig vom Live-Hintergrund –
  // genau wie die Visualizer-Auswahl.
  const newMarkerBackgroundKey = ref('')
  // Ausgewählter Text pro Marker (Text-ID aus dem Text-Verzeichnis; '' = kein
  // Text). Der zugewiesene Text erscheint zum Marker-Zeitpunkt auf dem Canvas.
  const newMarkerTextId = ref<TextObject['id'] | ''>('')
  // Ausgewählte Form pro Marker (Form-ID aus „Formen & Symbole“; '' = keine).
  // Die Form erscheint zum Marker-Zeitpunkt auf dem Canvas.
  const newMarkerShapeId = ref<string | null>('')
  // Platziertes Bild pro Marker (Canvas-Bild-ID oder `gallery:<id>` für ein
  // neu zu platzierendes Galerie-Bild; '' = keins). Das Bild erscheint mit
  // seinen Einstellungen und Animationen zum Marker-Zeitpunkt.
  const newMarkerImageId = ref<CanvasImage['id'] | ''>('')
  // Hintergrund-Bild pro Marker (Galerie-Bild-ID; '' = kein Wechsel). Übernimmt
  // beim Auslösen Audio-Reaktiv und Format (Workspace/Normal) vom vorherigen
  // Hintergrund-Bild.
  // (Select liefert die numerische Galerie-ID)
  const newMarkerBgImageId = ref<number | string | null>('')
  // Video pro Marker (Video-Galerie-ID; '' = kein Video). Wird zum
  // Marker-Zeitpunkt Hintergrund und startet von vorne.
  const newMarkerVideoId = ref<number | string | null>('')
  // true = Video in Schleife, false = einmal abspielen; danach kehrt der
  // Hintergrund von vor dem Video zurück.
  const newMarkerVideoLoop = ref(true)
  // Video auf dem Canvas pro Marker (Canvas-Video-ID oder `gallery:<id>` für
  // ein hochgeladenes Video, das beim Speichern platziert wird; '' = keins).
  // Erscheint zum Marker-Zeitpunkt mit Einblend-Effekt und startet von vorn.
  const newMarkerCanvasVideoId = ref<VideoObject['id'] | ''>('')
  // Ducking: Song auf newMarkerCanvasVideoDuckLevel % absenken, solange das
  // Marker-Video mit Ton läuft (neue Marker: an)
  const newMarkerCanvasVideoDuck = ref(true)
  const newMarkerCanvasVideoDuckLevel = ref(DEFAULT_DUCK_PERCENT)
  // Playlist-Track (URL des Tracks, '' = keiner), der zum Marker-Zeitpunkt
  // zusätzlich zum laufenden Song einsetzt; Lautstärke in %, Start im Track in s
  const newMarkerAudioTrack = ref('')
  const newMarkerAudioVolume = ref(100)
  const newMarkerAudioOffset = ref(0)
  // Ducking: Song während des Tracks auf newMarkerAudioDuckLevel % absenken
  const newMarkerAudioDuck = ref(false)
  const newMarkerAudioDuckLevel = ref(DEFAULT_DUCK_PERCENT)
  // Animation des Hintergrund-Bildes; neue Marker übernehmen die im Foto-Panel
  // eingestellte „Animation beim Hinzufügen“
  const newMarkerBgImageAnimation = ref<ImageTimedAnimation>(createImageAnimation())
  // Animation für ein Galerie-Bild, das der Marker beim Speichern neu platziert
  // (Vorgabe: „Animation beim Hinzufügen“ aus dem Foto-Panel)
  const newMarkerPlacedImageAnimation = ref<ImageTimedAnimation>(createImageAnimation())
  const newMarkerLabel = ref('')

  // ══════════════════ Text-Steuerung über Marker ══════════════════
  // Gemerkte Original-Deckkraft der von Markern gesteuerten Texte. Beim Start
  // der Wiedergabe werden zugewiesene Texte ausgeblendet und erscheinen erst
  // zum jeweiligen Marker-Zeitpunkt; beim Zurücksetzen wird die ursprüngliche
  // Deckkraft wiederhergestellt.
  const markerTextOriginalOpacity = new Map<TextObject['id'], number>()

  /** Alle Text-Objekte des Canvas (stabil nach Erstellungsreihenfolge sortiert). */
  const orderedTextObjects = () => {
    const objs = canvasManager.value?.textManager?.textObjects || []
    return [...objs].sort((a, b) => (a.id > b.id ? 1 : a.id < b.id ? -1 : 0))
  }

  /** Runtime-Set der vom Canvas entfernten Texte, die ein Marker anzeigt. */
  const revealedTextIds = () => canvasManager.value?.textManager?.markerRevealedIds ?? null

  /**
   * Liste der Texte für das Marker-Dropdown (Nummer + Vorschau des Inhalts).
   * Spiegelt die Nummerierung des Text-Verzeichnisses wider – inklusive der
   * vom Canvas entfernten Texte (`offCanvas`), die im Verzeichnis bleiben.
   */
  const getMarkerTexts = () => {
    return orderedTextObjects().map((o, i) => ({
      id: o.id,
      number: i + 1,
      content: (o.content || '').replace(/\s+/g, ' ').trim().slice(0, 30),
      offCanvas: !!o.offCanvas,
    }))
  }

  /**
   * Aktuelle Bezeichnung eines Marker-Textes (Inhalt bzw. Nummer). Folgt
   * Änderungen am Text; null, wenn der Text nicht mehr existiert.
   */
  const getMarkerTextLabel = (id: TextObject['id'] | null | undefined) => {
    if (id === undefined || id === null || id === '') return null
    const txt = getMarkerTexts().find((tt) => tt.id === id)
    return txt ? txt.content || `#${txt.number}` : null
  }

  const findText = (id: TextObject['id']) => orderedTextObjects().find((o) => o.id === id) || null

  /** IDs aller Texte, die aktuell irgendeinem Marker zugewiesen sind. */
  const referencedTextIds = () => {
    const ids = new Set<TextObject['id']>()
    for (const m of beatMarkerStore.markers) {
      const tid = m.action?.textId
      if (tid !== undefined && tid !== null && tid !== '') ids.add(tid)
    }
    return ids
  }

  /**
   * Hat der Text eine eigene Anzeigedauer (mindestens ein aktiver Effekt mit
   * „Permanent anzeigen“ aus und ohne Loop)? Dann beendet seine Animation
   * die Anzeige, nicht der nächste Text-Marker.
   */
  const hasOwnDisplayEnd = (obj: TextObject) => {
    const a = obj.animation
    if (!a) return false
    return [a.typewriter, a.fade, a.scale, a.slide].some(
      (cfg) => !!cfg?.enabled && cfg.permanent === false && !cfg.loop,
    )
  }

  /**
   * Setzt den Animations-Zustand eines Textes vollständig zurück, sodass alle
   * Animationen (Typewriter, Fade, Scale, Slide) ab dem Marker-Zeitpunkt neu
   * abgespielt werden.
   */
  const restartTextAnimation = (obj: TextObject) => {
    if (!obj?.animation) return
    obj.animation._state = {
      startTime: null,
      isPlaying: false,
      currentIndex: 0,
      fadeStartTime: null,
      fadePhase: null,
      scaleStartTime: null,
      slideStartTime: null,
    }
  }

  /**
   * Blendet zu Beginn der Wiedergabe alle einem Marker zugewiesenen Texte aus,
   * damit sie erst zum jeweiligen Marker-Zeitpunkt erscheinen. Die
   * ursprüngliche Deckkraft wird gemerkt.
   */
  const activateTextMarkers = () => historyRecorder.absorb(() => activateTextMarkersNow())
  const activateTextMarkersNow = () => {
    const ids = referencedTextIds()
    if (ids.size === 0) return
    orderedTextObjects().forEach((o) => {
      if (!ids.has(o.id)) return
      if (!markerTextOriginalOpacity.has(o.id)) {
        markerTextOriginalOpacity.set(o.id, o.opacity ?? 100)
      }
      o.opacity = 0
    })
    canvasManager.value?.redrawCallback?.()
  }

  /**
   * Stellt die ursprüngliche Deckkraft aller von Markern gesteuerten Texte
   * wieder her (z.B. beim Deaktivieren der Marker oder beim Zurückspulen).
   */
  const restoreTextMarkers = () => historyRecorder.absorb(() => restoreTextMarkersNow())
  const restoreTextMarkersNow = () => {
    const revealed = revealedTextIds()
    if (revealed?.size) {
      revealed.clear()
      canvasManager.value?.redrawCallback?.()
    }
    if (markerTextOriginalOpacity.size === 0) return
    const objs = orderedTextObjects()
    for (const [id, op] of markerTextOriginalOpacity.entries()) {
      const o = objs.find((x) => x.id === id)
      if (o) o.opacity = op
    }
    markerTextOriginalOpacity.clear()
    canvasManager.value?.redrawCallback?.()
  }

  /**
   * Stellt die Deckkraft aller Texte wieder her, die keinem Marker mehr
   * zugewiesen sind (z.B. nach dem Löschen eines Markers oder dem Entfernen
   * der Text-Zuweisung).
   */
  const reconcileTextMarkers = () => historyRecorder.absorb(() => reconcileTextMarkersNow())
  const reconcileTextMarkersNow = () => {
    const revealed = revealedTextIds()
    if (revealed?.size) {
      const refs = referencedTextIds()
      for (const id of revealed) if (!refs.has(id)) revealed.delete(id)
    }
    if (markerTextOriginalOpacity.size === 0) return
    const ids = referencedTextIds()
    const objs = orderedTextObjects()
    let changed = false
    for (const id of [...markerTextOriginalOpacity.keys()]) {
      if (ids.has(id)) continue
      const o = objs.find((x) => x.id === id)
      if (o) o.opacity = markerTextOriginalOpacity.get(id) as number
      markerTextOriginalOpacity.delete(id)
      changed = true
    }
    if (changed) canvasManager.value?.redrawCallback?.()
  }

  /**
   * Wendet die Text-Aktion eines ausgelösten Markers an: Der zugewiesene Text
   * erscheint mit seinen Einstellungen auf dem Canvas (Deckkraft + Animation
   * neu starten), alle anderen von Markern gesteuerten Texte werden
   * ausgeblendet – außer Texten mit eigener Anzeigedauer: Die laufen nach
   * ihren Einstellungen (Anzeigedauer, Ausblenden) weiter.
   */
  const applyTextAction = (action: MarkerAction, restart = true) => {
    const tid = action?.textId
    if (tid === undefined || tid === null || tid === '') return
    const target = findText(tid)
    if (!target) return

    const ids = referencedTextIds()
    const revealed = revealedTextIds()
    orderedTextObjects().forEach((o) => {
      if (o.id === tid || !ids.has(o.id)) return
      // Text mit eigener Anzeigedauer läuft nach seinen Einstellungen aus
      // (bereits ausgeblendete Texte bleiben ausgeblendet).
      if (o.opacity !== 0 && hasOwnDisplayEnd(o)) return
      if (!markerTextOriginalOpacity.has(o.id)) {
        markerTextOriginalOpacity.set(o.id, o.opacity ?? 100)
      }
      o.opacity = 0
      revealed?.delete(o.id)
    })
    // Vom Canvas entfernter Text (nur noch im Verzeichnis): für die Wiedergabe
    // einblenden, ohne ihn dauerhaft auf den Canvas zurückzuholen.
    if (target.offCanvas) revealed?.add(tid)

    // Zieltext sichtbar machen: gemerkte Original-Deckkraft bevorzugen, sonst
    // die aktuelle (falls > 0) bzw. voll sichtbar.
    let visible = 100
    if (markerTextOriginalOpacity.has(tid)) {
      visible = markerTextOriginalOpacity.get(tid) as number
    } else if (target.opacity && target.opacity > 0) {
      visible = target.opacity
    }
    target.opacity = visible > 0 ? visible : 100
    if (restart) restartTextAnimation(target)
    canvasManager.value?.redrawCallback?.()
  }

  // ══════════════════ Formen-Steuerung über Marker ══════════════════
  // Wie bei Texten: Zugewiesene Formen (Formen & Symbole) werden beim Start der
  // Wiedergabe ausgeblendet und erscheinen erst zum jeweiligen Marker-Zeitpunkt.
  // Das Ausblenden ist reiner Laufzeit-Zustand im shapeStore (markerHiddenIds)
  // und gehört nicht zum Undo/Redo-Verlauf.

  /** Anzeigename einer Form (Galerie-Eintrag, sonst Formtyp) */
  const shapeDisplayName = (shape: Shape) =>
    SHAPE_GALLERY.some((g) => g.id === shape.galleryId)
      ? t(`shapes.items.${shape.galleryId}`)
      : shape.type

  /**
   * Liste der Formen für das Marker-Dropdown (Nummer in Einfüge-Reihenfolge
   * der Ebenen + Name; Emojis mit Zeichen, Formen mit Text mit Vorschau).
   */
  const getMarkerShapes = () =>
    shapeStore.shapes.map((s, i) => {
      const extra =
        s.type === 'emoji'
          ? String(s.emoji ?? '')
          : String(s.text ?? '')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 20)
      return { id: s.id, number: i + 1, name: shapeDisplayName(s), extra }
    })

  // Galerie-Einträge im Dropdown: Wert `gallery:<id>`; beim Speichern des
  // Markers wird daraus eine neue Form auf dem Canvas (Zeichenwerkzeuge
  // ausgenommen – sie fügen keine Form ein).
  const GALLERY_PREFIX = 'gallery:'

  /**
   * Galerie „Formen & Symbole“ für das Marker-Dropdown, nach Kategorien.
   */
  const getMarkerShapeGallery = () =>
    SHAPE_CATEGORIES.filter((c) => c !== 'draw')
      .map((category) => ({
        category,
        label: t(`shapes.categories.${category}`),
        items: SHAPE_GALLERY.filter((g) => g.category === category).map((g) => ({
          value: GALLERY_PREFIX + g.id,
          name:
            g.type === 'emoji' && g.preset?.emoji
              ? `${g.preset.emoji} ${t(`shapes.items.${g.id}`)}`
              : t(`shapes.items.${g.id}`),
        })),
      }))
      .filter((group) => group.items.length > 0)

  /** Canvas-Größe für neue Formen (Live-Canvas, sonst Bezugsgröße der Formen) */
  const shapeCanvasSize = () => {
    const c = canvasManager.value?.canvas
    if (c?.width && c?.height) return { width: c.width, height: c.height }
    const s = shapeStore.canvasSize
    return s.width && s.height ? s : { width: 1920, height: 1080 }
  }

  /**
   * Löst die Dropdown-Auswahl zu einer Form-ID auf. Ein Galerie-Eintrag legt
   * eine neue Form an (mittig, Standard-Stil; danach im Formen-Panel
   * bearbeitbar).
   */
  const resolveMarkerShapeSelection = (value: string | null | undefined): string | null => {
    if (value === '' || value === null || value === undefined) return null
    if (typeof value === 'string' && value.startsWith(GALLERY_PREFIX)) {
      const { width, height } = shapeCanvasSize()
      const shape = shapeStore.addShape(value.slice(GALLERY_PREFIX.length), width, height)
      if (!shape) return null
      shapeStore.selectShape(null)
      return shape.id
    }
    return value
  }

  /** IDs aller Formen, die aktuell irgendeinem Marker zugewiesen sind. */
  const referencedShapeIds = () => {
    const ids = new Set<string>()
    for (const m of beatMarkerStore.markers) {
      const sid = (m.action as MarkerAction | undefined)?.shapeId
      if (sid !== undefined && sid !== null && sid !== '') ids.add(sid)
    }
    return ids
  }

  /** Wiedergabe-Start: zugewiesene Formen bis zu ihrem Marker ausblenden. */
  const activateShapeMarkers = () => {
    // Einmalige Form-Animationen (Einblenden …) laufen ab Wiedergabe-Start neu
    shapeStore.restartAnimations()
    for (const id of referencedShapeIds()) shapeStore.setMarkerHidden(id, true)
  }

  /** Alle von Markern ausgeblendeten Formen wieder einblenden. */
  const restoreShapeMarkers = () => shapeStore.clearMarkerHidden()

  /** Formen einblenden, die keinem Marker mehr zugewiesen sind. */
  const reconcileShapeMarkers = () => {
    const ids = referencedShapeIds()
    for (const id of shapeStore.markerHiddenIds) {
      if (!ids.has(id)) shapeStore.setMarkerHidden(id, false)
    }
  }

  /**
   * Form-Aktion eines ausgelösten Markers: Die zugewiesene Form erscheint,
   * alle anderen von Markern gesteuerten Formen werden ausgeblendet. Ein
   * Marker ohne Form („Keine Form“) blendet alle Marker-Formen aus; Formen
   * ohne Marker-Zuweisung bleiben unberührt.
   */
  const applyShapeAction = (action: MarkerAction) => {
    const raw = action?.shapeId
    const sid =
      raw !== undefined && raw !== null && raw !== '' && shapeStore.shapes.some((s) => s.id === raw)
        ? raw
        : null
    for (const id of referencedShapeIds()) {
      shapeStore.setMarkerHidden(id, id !== sid)
    }
  }

  // ══════════════════ Platzierte Bilder über Marker ══════════════════
  // Wie bei Formen: Zugewiesene Canvas-Bilder werden beim Start der Wiedergabe
  // ausgeblendet und erscheinen zum Marker-Zeitpunkt mit ihren Einstellungen;
  // ihre Animationen (Fade/Scale/Slide, Einblend-Effekt) starten dabei neu.
  // Das Ausblenden ist Laufzeit-Zustand im MultiImageManager (markerHiddenIds).

  const IMAGE_GALLERY_PREFIX = 'gallery:'

  /** Frei platzierte Bilder (ohne Slideshow-Bilder) mit ihrer Ebenen-Nummer */
  const placedImages = () =>
    (multiImageManager.value?.images ?? [])
      .map((img, i) => ({ img, layer: i + 1 }))
      .filter(({ img }) => img.type === 'image' && !img.isSlideshowImage)

  /** Name des Galerie-Bildes, aus dem ein Canvas-Bild stammt ('' = unbekannt) */
  const placedImageName = (img: CanvasImage) =>
    imageGallery.value.find((g) => g.img === img.imageObject)?.name ?? ''

  /**
   * Platzierte Bilder für das Marker-Dropdown (Ebene wie in „Bilder auf
   * Canvas“, Name aus der Galerie, ob Animationen eingestellt sind).
   */
  const getMarkerCanvasImages = () =>
    placedImages().map(({ img, layer }) => ({
      id: img.id,
      layer,
      name: placedImageName(img),
      animated: hasImageAnimation(img.timedAnimation),
    }))

  /** Eigene Galerie-Bilder, die der Marker beim Speichern neu platziert */
  const getMarkerImageGallery = () =>
    imageGallery.value.map((g, i) => ({
      value: `${IMAGE_GALLERY_PREFIX}${g.id}`,
      number: i + 1,
      name: g.name,
    }))

  /**
   * Löst die Dropdown-Auswahl zu einer Canvas-Bild-ID auf. Ein Galerie-Eintrag
   * wird jetzt platziert – mit der „Animation beim Hinzufügen“ aus dem
   * Foto-Panel – und lässt sich danach wie jedes Bild bearbeiten.
   */
  const resolveMarkerImageSelection = (
    value: CanvasImage['id'] | '' | null | undefined,
  ): CanvasImage['id'] | null => {
    if (value === '' || value === null || value === undefined) return null
    if (typeof value === 'string' && value.startsWith(IMAGE_GALLERY_PREFIX)) {
      const mim = multiImageManager.value
      const galleryId = value.slice(IMAGE_GALLERY_PREFIX.length)
      const entry = imageGallery.value.find((g) => String(g.id) === galleryId)
      if (!mim || !entry?.img) return null
      const placed = mim.addImage(entry.img, {
        timedAnimation: cloneImageAnimation(newMarkerPlacedImageAnimation.value),
      })
      mim.setSelectedImage(null)
      return placed?.id ?? null
    }
    return placedImages().some(({ img }) => img.id === value) ? value : null
  }

  /**
   * Platziertes Canvas-Bild zur Dropdown-Auswahl (null bei Galerie-Eintrag
   * oder unbekannter ID). Das Marker-Formular bearbeitet dessen Animationen
   * direkt – dieselben Einstellungen wie im Foto-Panel.
   */
  const getMarkerCanvasImage = (id: CanvasImage['id'] | '' | null | undefined) => {
    if (id === '' || id === null || id === undefined) return null
    return placedImages().find(({ img }) => img.id === id)?.img ?? null
  }

  /** Anzeigename eines Canvas-Bildes in der Marker-Liste */
  const markerImageLabel = (id: CanvasImage['id']) => {
    const entry = placedImages().find(({ img }) => img.id === id)
    if (!entry) return null
    const name = placedImageName(entry.img)
    return `${t('common.layer')} ${entry.layer}${name ? ` — ${name}` : ''}`
  }

  /** IDs aller Canvas-Bilder, die aktuell irgendeinem Marker zugewiesen sind. */
  const referencedImageIds = () => {
    const ids = new Set<CanvasImage['id']>()
    for (const m of beatMarkerStore.markers) {
      const iid = (m.action as MarkerAction | undefined)?.imageId
      if (iid !== undefined && iid !== null && iid !== '') ids.add(iid)
    }
    return ids
  }

  /** Wiedergabe-Start: zugewiesene Bilder bis zu ihrem Marker ausblenden. */
  const activateImageMarkers = () => {
    const mim = multiImageManager.value
    if (!mim) return
    for (const id of referencedImageIds()) mim.setMarkerHidden(id, true)
    mim.redrawCallback?.()
  }

  /** Alle von Markern ausgeblendeten Bilder wieder einblenden. */
  const restoreImageMarkers = () => multiImageManager.value?.clearMarkerHidden()

  /** Bilder einblenden, die keinem Marker mehr zugewiesen sind. */
  const reconcileImageMarkers = () => {
    const mim = multiImageManager.value
    if (!mim) return
    const ids = referencedImageIds()
    for (const id of mim.markerHiddenIds) {
      if (!ids.has(id)) mim.setMarkerHidden(id, false)
    }
  }

  /**
   * Hat das Bild eine eigene Anzeigedauer (mindestens ein aktiver Effekt mit
   * „Permanent anzeigen“ aus und ohne Loop)? Dann beendet seine Animation
   * die Anzeige, nicht der nächste Bild-Marker (wie bei Texten).
   */
  const hasOwnImageDisplayEnd = (img: CanvasImage) => {
    const a = img.timedAnimation
    if (!a) return false
    return [a.fade, a.scale, a.slide].some(
      (cfg) => !!cfg?.enabled && cfg.permanent === false && !cfg.loop,
    )
  }

  /**
   * Bild-Aktion eines ausgelösten Markers: Das zugewiesene Bild erscheint und
   * spielt seine Animationen von vorn ab, alle anderen von Markern
   * gesteuerten Bilder werden ausgeblendet – außer sichtbaren Bildern mit
   * eigener Anzeigedauer: Die laufen nach ihren Einstellungen (Anzeigedauer,
   * Ausblenden) weiter, beide Bilder sind dann gleichzeitig zu sehen. Ein
   * Marker ohne Bild blendet die übrigen Marker-Bilder aus (wie bei Formen);
   * Bilder ohne Marker bleiben unberührt.
   */
  const applyImageAction = (action: MarkerAction, restart = true) => {
    const mim = multiImageManager.value
    if (!mim) return
    const raw = action?.imageId
    const iid =
      raw !== undefined && raw !== null && raw !== '' && mim.images.some((i) => i.id === raw)
        ? raw
        : null
    for (const id of referencedImageIds()) {
      if (id === iid) {
        mim.setMarkerHidden(id, false)
        continue
      }
      // Bild mit eigener Anzeigedauer läuft nach seinen Einstellungen aus
      // (bereits ausgeblendete Bilder bleiben ausgeblendet).
      const img = mim.images.find((i) => i.id === id)
      if (img && !mim.isMarkerHidden(id) && hasOwnImageDisplayEnd(img)) continue
      mim.setMarkerHidden(id, true)
    }
    if (iid !== null && restart) mim.restartImageAnimations(iid)
    else mim.redrawCallback?.()
  }

  // ══════════════════ Hintergrund-Bild aus der Galerie ══════════════════

  /** Bilder der eigenen Bildgalerie für das Marker-Dropdown */
  const getMarkerGalleryImages = () =>
    imageGallery.value.map((g, i) => ({ id: g.id, number: i + 1, name: g.name }))

  /** Hochgeladene Videos (Video-Panel) für das Marker-Dropdown */
  const getMarkerGalleryVideos = () =>
    videoGallery.value.map((v, i) => ({ id: v.id, number: i + 1, name: v.name }))

  // ══════════════════ Gesamtdauer eines Markers ══════════════════
  // Längste Anzeigedauer der Elemente, die der Marker einblendet (siehe
  // lib/markerDuration.ts). Gelöschte Elemente zählen nicht mit. Bei Video
  // und Hintergrund-Bild im selben Marker gewinnt das Video (wie beim Auslösen).

  const isSet = <T>(v: T | '' | null | undefined): v is T =>
    v !== '' && v !== null && v !== undefined

  const textElement = (id: TextObject['id']): MarkerElementDuration[] => {
    const txt = findText(id)
    return txt ? [{ kind: 'text', seconds: textDisplaySeconds(txt) }] : []
  }

  const shapeElement = (id: string): MarkerElementDuration[] => {
    const shape = shapeStore.shapes.find((s) => s.id === id)
    return shape ? [{ kind: 'shape', seconds: shapeDisplaySeconds(shape.animation) }] : []
  }

  const canvasImageElement = (id: CanvasImage['id']): MarkerElementDuration[] => {
    const img = getMarkerCanvasImage(id)
    return img ? [{ kind: 'image', seconds: imageDisplaySeconds(img.timedAnimation) }] : []
  }

  const videoElement = (entry: GalleryVideoEntry, loop: boolean): MarkerElementDuration => ({
    kind: 'video',
    seconds: videoDisplaySeconds(loop, entry.duration),
  })

  /** Gesamtdauer eines gespeicherten Markers */
  const getMarkerDuration = (marker: { action?: MarkerAction | null }): MarkerDurationSummary => {
    const action = marker.action
    const elements: MarkerElementDuration[] = []
    if (action) {
      if (isSet(action.textId)) elements.push(...textElement(action.textId as TextObject['id']))
      if (isSet(action.shapeId)) elements.push(...shapeElement(action.shapeId))
      if (isSet(action.imageId)) elements.push(...canvasImageElement(action.imageId))
      const canvasVideo = canvasVideos.getMarkerCanvasVideo(action.canvasVideoId)
      if (canvasVideo) {
        elements.push({ kind: 'canvasVideo', seconds: canvasVideos.displaySeconds(canvasVideo) })
      }
      if (action.audioTrack) {
        // Länge unbekannt (wird noch ermittelt) → erst danach mitzählen
        const seconds = audioTracks.displaySeconds(action.audioTrack)
        if (seconds !== null) elements.push({ kind: 'audioTrack', seconds })
      }
      const video = action.video ? findGalleryVideo(videoGallery.value, action.video) : null
      if (video) {
        elements.push(videoElement(video, isMarkerVideoLoop(action.video)))
      } else if (
        action.backgroundImage &&
        findGalleryImage(imageGallery.value, action.backgroundImage)
      ) {
        elements.push({
          kind: 'backgroundImage',
          seconds: imageDisplaySeconds(action.backgroundImage.timedAnimation),
        })
      }
    }
    return summarizeMarkerDuration(elements)
  }

  /** Gesamtdauer der Auswahl im Marker-Formular (vor dem Speichern) */
  const getPendingMarkerDuration = (): MarkerDurationSummary => {
    const elements: MarkerElementDuration[] = []
    const textId = newMarkerTextId.value
    if (isSet(textId)) elements.push(...textElement(textId))
    const shapeId = newMarkerShapeId.value
    if (isSet(shapeId)) {
      // Neue Form aus der Galerie: noch ohne Animation → bleibt stehen
      if (shapeId.startsWith(GALLERY_PREFIX)) elements.push({ kind: 'shape', seconds: null })
      else elements.push(...shapeElement(shapeId))
    }
    const imageId = newMarkerImageId.value
    if (isSet(imageId)) {
      if (typeof imageId === 'string' && imageId.startsWith(IMAGE_GALLERY_PREFIX)) {
        elements.push({
          kind: 'image',
          seconds: imageDisplaySeconds(newMarkerPlacedImageAnimation.value),
        })
      } else {
        elements.push(...canvasImageElement(imageId))
      }
    }
    const canvasVideo = canvasVideos.pendingDisplaySeconds(newMarkerCanvasVideoId.value)
    if (canvasVideo.found) elements.push({ kind: 'canvasVideo', seconds: canvasVideo.seconds })
    if (newMarkerAudioTrack.value) {
      const total = audioTracks.trackDuration(newMarkerAudioTrack.value)
      if (total !== null) {
        elements.push({
          kind: 'audioTrack',
          seconds: Math.max(0, total - Math.max(0, newMarkerAudioOffset.value || 0)),
        })
      }
    }
    const videoId = newMarkerVideoId.value
    const video = isSet(videoId) ? videoGallery.value.find((v) => v.id === videoId) : undefined
    if (video) {
      elements.push(videoElement(video, newMarkerVideoLoop.value))
    } else if (
      isSet(newMarkerBgImageId.value) &&
      imageGallery.value.some((g) => g.id === newMarkerBgImageId.value)
    ) {
      elements.push({
        kind: 'backgroundImage',
        seconds: imageDisplaySeconds(newMarkerBgImageAnimation.value),
      })
    }
    return summarizeMarkerDuration(elements)
  }

  // Hintergrund vor dem ersten Hintergrund-Bild- bzw. Video-Marker eines
  // Durchlaufs. Ein späterer Marker ohne Bild, Video und Hintergrund-Preset
  // stellt ihn wieder her, statt das Marker-Bild/-Video stehen zu lassen.
  // Reiner Laufzeit-Zustand, nicht im Verlauf.
  let bgImageBase: BaseBackground | null = null
  // Zählt Marker-Hintergrundwechsel: ein Marker-Video, das erst nach einem
  // späteren Wechsel fertig lädt, wird verworfen.
  let mediaToken = 0
  // Hintergrund direkt vor einem einmal abgespielten Marker-Video; wird nach
  // dessen Ende wiederhergestellt. Reiner Laufzeit-Zustand.
  let onceVideoBefore: BaseBackground | null = null

  /** Vorher-Zustand eines einmaligen Videos verwerfen (geparkte Videos freigeben). */
  const dropOnceVideoBefore = () => {
    if (!onceVideoBefore) return
    discardBaseBackground(canvasManager.value, onceVideoBefore, bgImageBase)
    onceVideoBefore = null
  }

  const setMediaBase = (base: BaseBackground | null) => {
    if (bgImageBase && bgImageBase !== base) discardBaseBackground(canvasManager.value, bgImageBase)
    bgImageBase = base
  }

  /**
   * Setzt das Galerie-Video eines Markers als Hintergrund (lädt asynchron).
   * @param entry - Galerie-Video
   * @param ref - action.video
   * @param previous - vor allen Marker-Änderungen erfasste Vorgaben
   */
  const applyVideoAction = (
    entry: GalleryVideoEntry,
    ref: MarkerVideoRef,
    previous: BackgroundImageDefaults | null,
  ) => {
    const token = mediaToken
    const defaults = previous || resolveBackgroundMediaDefaults(null, ref.defaults)
    loadMarkerVideo(entry.src, (video) => {
      if (token !== mediaToken) {
        // Inzwischen hat ein anderer Marker den Hintergrund gewechselt.
        video.src = ''
        return
      }
      const loop = isMarkerVideoLoop(ref)
      historyRecorder.absorb(() => {
        const cm = canvasManager.value
        if (loop) {
          releaseVideoBackgrounds(cm, bgImageBase)
        } else {
          // Einmal abspielen: aktuellen Hintergrund merken und alle Videos nur
          // parken, damit er nach dem Video-Ende unverändert zurückkommt.
          const before = captureBaseBackground(cm)
          releaseVideoBackgrounds(cm, before)
          onceVideoBefore = before
          video.onended = () => {
            if (token !== mediaToken || onceVideoBefore !== before) return
            historyRecorder.absorb(() => {
              mediaToken++
              restoreBaseBackground(canvasManager.value, before)
              onceVideoBefore = null
              console.log('🎬 Marker-Video beendet – Hintergrund von vorher zurück:', ref.name)
            })
          }
        }
        const target = setBackgroundVideoWithDefaults(cm, video, defaults, { loop })
        console.log('🎬 Video via Beat-Marker:', ref.name, `(${target})`, loop ? '🔁' : '1×')
      })
    })
  }

  /**
   * Setzt Galerie-Bild bzw. Video eines Markers als Hintergrund. Format und
   * Audio-Reaktiv stammen vom vorherigen (beim Auslösen sichtbaren)
   * Hintergrund, ersatzweise aus den beim Speichern gemerkten Vorgaben.
   * Hat ein Marker beides, gewinnt das Video.
   * @param previous - vor allen Marker-Änderungen erfasste Vorgaben
   */
  const applyBackgroundImageAction = (
    action: MarkerAction,
    previous: BackgroundImageDefaults | null,
    presetApplied = false,
  ) => {
    const videoRef = action?.video || null
    const ref = videoRef ? null : action?.backgroundImage
    if (!ref && !videoRef) {
      // Ohne eigenes Bild/Video und ohne Preset bleibt der Hintergrund eines
      // früheren Markers stehen (normaler und Workspace-Hintergrund). Erst ein
      // Marker mit eigenem Hintergrund löst ihn ab. Ein noch ladendes Video
      // eines früheren Markers darf weiterladen.
      if (!presetApplied) return
      mediaToken++
      dropOnceVideoBefore()
      // Das Preset dieses Markers bestimmt den Hintergrund.
      setMediaBase(null)
      return
    }
    if (videoRef) {
      const video = findGalleryVideo(videoGallery.value, videoRef)
      if (!video?.src) {
        console.warn('⚠️ Video des Markers nicht mehr hochgeladen:', videoRef.name)
        return
      }
      mediaToken++
      if (presetApplied || !bgImageBase) setMediaBase(captureBaseBackground(canvasManager.value))
      dropOnceVideoBefore()
      applyVideoAction(video, videoRef, previous)
      return
    }
    if (!ref) return
    const entry = findGalleryImage(imageGallery.value, ref)
    if (!entry?.img) {
      console.warn('⚠️ Hintergrund-Bild des Markers nicht mehr in der Galerie:', ref.name)
      return
    }
    mediaToken++
    // Mit Preset gilt der Preset-Hintergrund als neue Basis, sonst bleibt die
    // Basis vom ersten Bild-Marker dieses Durchlaufs erhalten.
    if (presetApplied || !bgImageBase) setMediaBase(captureBaseBackground(canvasManager.value))
    dropOnceVideoBefore()
    // Basis-Videos nur abhängen (kommen beim Zurücksetzen wieder), Marker-Videos freigeben.
    releaseVideoBackgrounds(canvasManager.value, bgImageBase)
    const defaults = previous || resolveBackgroundImageDefaults(null, ref.defaults)
    const target = setBackgroundImageWithDefaults(canvasManager.value, toRaw(entry.img), defaults, {
      timedAnimation: ref.timedAnimation ?? null,
    })
    // Gesetztes Hintergrund-Objekt mit dem Marker verknüpfen: Änderungen an
    // seiner Animation (Foto-Panel) übernimmt der Marker sofort.
    const cm = canvasManager.value
    const placed = target === 'workspace' ? cm?.workspaceBackground : cm?.background
    if (placed && typeof placed === 'object') markerBackgroundLinks.set(toRaw(placed), ref)
    console.log('🖼️ Hintergrund-Bild via Beat-Marker:', ref.name, `(${target})`)
  }

  // ══════════════════ Bearbeitungen sofort übernehmen ══════════════════
  // Panels melden Bearbeitungen (lib/markerTargetEdits). Ein vom Marker
  // ausgeblendetes Element wird dabei sichtbar, damit man die Änderung sieht;
  // die Animation eines Marker-Hintergrundbildes geht zurück in den Marker.

  /** Vom Marker gesetztes Hintergrund-Objekt → Bild-Verweis des Markers */
  const markerBackgroundLinks = new WeakMap<object, MarkerBackgroundImageRef>()

  /** Von einem Marker ausgeblendeten Text wieder zeigen (Deckkraft zurück). */
  const revealMarkerText = (id: TextObject['id']) => {
    if (!markerTextOriginalOpacity.has(id)) return
    const obj = findText(id)
    const original = markerTextOriginalOpacity.get(id) as number
    markerTextOriginalOpacity.delete(id)
    if (!obj) return
    historyRecorder.absorb(() => {
      obj.opacity = original > 0 ? original : 100
      if (obj.offCanvas) revealedTextIds()?.add(id)
    })
    canvasManager.value?.redrawCallback?.()
  }

  const handleTargetEdit = (edit: MarkerTargetEdit) => {
    switch (edit.kind) {
      case 'text':
        revealMarkerText(edit.id)
        break
      case 'image': {
        const mim = multiImageManager.value
        if (mim?.isMarkerHidden(edit.id)) {
          mim.setMarkerHidden(edit.id, false)
          mim.redrawCallback?.()
        }
        break
      }
      case 'background': {
        const link = markerBackgroundLinks.get(toRaw(edit.object))
        if (!link) break
        const anim = (edit.object as { timedAnimation?: ImageTimedAnimation | null }).timedAnimation
        if (hasImageAnimation(anim)) link.timedAnimation = cloneImageAnimation(anim)
        else delete link.timedAnimation
        break
      }
    }
  }

  /** Wiedergabe-Ende/Neustart: Hintergrund von vor den Bild-Markern zurück. */
  const restoreBackgroundImageMarkers = () =>
    historyRecorder.absorb(() => {
      mediaToken++
      if (bgImageBase) restoreBaseBackground(canvasManager.value, bgImageBase)
      bgImageBase = null
      dropOnceVideoBefore()
    })

  /**
   * Nur der Hintergrund-Teil eines Canvas-Presets: Die Vordergrund-Elemente
   * (Bilder, Videos, Texte, Lauftext) im Preset sind ein Stand vom Speichern.
   * Ein Marker würde damit gelöschte Elemente zurückholen und Änderungen an
   * Elementen überschreiben. Elemente steuert der Marker nur über seine
   * Verweise (Text, Bild, Form) mit deren aktuellen Einstellungen.
   */
  const withoutCanvasElements = <T extends BackgroundSnapshot | null | undefined>(
    snapshot: T,
  ): T => (snapshot && snapshot.elements ? { ...snapshot, elements: null } : snapshot)

  /**
   * Wendet die Hintergrund-Aktion eines ausgelösten Markers an (falls vorhanden).
   */
  /** Setzt der Marker selbst einen Hintergrund (Preset, Galerie-Bild, Video)? */
  const hasOwnBackground = (action: MarkerAction | null | undefined) =>
    !!action &&
    !!(action.background || action.backgroundKey || action.backgroundImage || action.video)

  const applyMarkerBackground = (action: MarkerAction | null | undefined) => {
    if (!action) return false
    // Preset bevorzugt frisch anhand des Keys auflösen (spiegelt aktuelle
    // Presets wider); sonst den im Marker gespeicherten Snapshot verwenden.
    let snapshot = action.background
    if (action.backgroundKey) {
      const resolved = resolveBackgroundPreset(action.backgroundKey)
      if (resolved?.snapshot) snapshot = resolved.snapshot as unknown as BackgroundSnapshot
    }
    // Ältere Marker haben die Elemente noch im Snapshot gespeichert.
    snapshot = withoutCanvasElements(snapshot)
    // Mit Hintergrund-Bild bzw. Video liefert das Preset nur Farbe,
    // Gradient, Audio-Reaktiv und Elemente – sein (asynchron geladenes) Bild
    // bzw. Video würde das Galerie-Bild sonst wieder überdecken.
    if (snapshot && (action.backgroundImage || action.video)) {
      snapshot = { ...snapshot, backgroundImage: null, backgroundVideo: null }
    }
    if (snapshot) {
      backgroundBridge.applySnapshot(snapshot)
      console.log('🎨 Hintergrund via Beat-Marker gewechselt')
      return true
    }
    return false
  }

  /**
   * Wendet alle Änderungen eines Markers an (Visualizer, Farbe, Hintergrund).
   */
  const applyMarkerAction = (action: MarkerAction) =>
    historyRecorder.absorb(() => applyMarkerActionNow(action), {
      settleMs: MARKER_MEDIA_SETTLE_MS,
    })

  const applyMarkerActionNow = (action: MarkerAction | null | undefined) => {
    if (!action) return
    applyMarkerSceneNow(action)
    applyTextAction(action)
    applyShapeAction(action)
    applyImageAction(action)
    canvasVideos.apply(action)
  }

  /**
   * Szenen-Teil eines Markers: Visualizer, Farbe, Hintergrund (Preset,
   * Galerie-Bild, Video). Texte, Formen und Bilder steuern die
   * Element-Aktionen.
   */
  /**
   * Hintergrund-Teil eines Markers: Preset, Galerie-Bild bzw. Video. Ohne
   * eigenen Hintergrund bleibt der bisherige stehen.
   */
  const applyMarkerBackgroundNow = (action: MarkerAction) => {
    // Vorgaben des vorherigen Hintergrund-Bildes erfassen, bevor ein
    // Hintergrund-Preset dieses Markers den Hintergrund ändert.
    const previousBgImage = action.video
      ? resolveBackgroundMediaDefaults(canvasManager.value, action.video.defaults)
      : action.backgroundImage
        ? resolveBackgroundImageDefaults(canvasManager.value, action.backgroundImage.defaults)
        : null
    const presetApplied = applyMarkerBackground(action)
    applyBackgroundImageAction(action, previousBgImage, presetApplied)
  }

  const applyMarkerSceneNow = (action: MarkerAction) => {
    // Jeder Marker erzwingt den Visualizer-Zustand explizit.
    // Rückwärtskompatibel zum alten Feld `hideVisualizer`.
    const showVisualizer =
      action.visualizerVisible !== undefined ? action.visualizerVisible : !action.hideVisualizer

    if (showVisualizer) {
      if (action.visualizer) {
        const presetId = parseLayerPresetRef(action.visualizer)
        if (presetId) {
          // Eigenes Layer-Preset: frisch aus dem Store, sonst der im Marker
          // gespeicherte Snapshot (Preset könnte inzwischen gelöscht sein).
          const preset = layerPresetStore.findLayerPreset(presetId) || action.layerPreset
          if (layerPresetStore.applyLayerPreset(preset)) {
            console.log('🎛️ Layer-Preset via Beat-Marker angewendet:', (preset as LayerPreset).name)
          } else {
            console.warn('⚠️ Layer-Preset des Markers nicht gefunden:', action.visualizer)
          }
        } else {
          // Einzelner Visualizer (selectVisualizer verlässt den Multi-Layer-Modus)
          visualizerStore.selectVisualizer(action.visualizer)
          console.log('🎯 Visualizer gewechselt zu:', action.visualizer)
        }
      }
      visualizerStore.showVisualizer = true
    } else {
      // Visualizer ausblenden – an diesem Marker läuft nur der Hintergrund
      visualizerStore.showVisualizer = false
      console.log('🚫 Visualizer via Beat-Marker ausgeblendet')
    }

    if (action.color) {
      visualizerStore.setColor(action.color)
      console.log('🎨 Farbe gewechselt zu:', action.color)
    }
    applyMarkerBackgroundNow(action)
  }

  /**
   * Stand aller Marker für eine Wiedergabe-Position herstellen, als wäre der
   * Track von vorn bis `time` gelaufen – für das Fortsetzen nach einer Pause
   * und für Sprünge (Spulen).
   *
   * - Elemente (Texte, Formen, Bilder): Alle Marker bis `time` werden der
   *   Reihe nach durchgespielt, mit denselben Regeln wie beim Abspielen
   *   (Elemente mit eigener Anzeigedauer bleiben stehen, Marker ohne Bild
   *   blendet Marker-Bilder aus …). Elemente späterer Marker bleiben
   *   ausgeblendet.
   * - Animationen der zuletzt ausgelösten Texte und Bilder stehen danach an
   *   der Stelle, an der sie beim Abspielen von vorn wären (Eingang,
   *   Anzeigedauer, Ausgang); nichts startet von vorn. Ein Bild mit 14,6 s
   *   Anzeigedauer, dessen Marker 6 s zurückliegt, ist also noch 8,6 s zu
   *   sehen; eines, dessen Anzeigedauer abgelaufen ist, bleibt unsichtbar.
   * - `scene`: zusätzlich Visualizer, Farbe und Hintergrund des letzten
   *   Markers bis `time` übernehmen (nur nach einem Sprung; beim reinen
   *   Fortsetzen bleibt die Szene, wie sie ist).
   */
  const syncMarkerVisibility = (time: number, { scene = false }: { scene?: boolean } = {}) =>
    historyRecorder.absorb(() => syncMarkerStateNow(time, scene), {
      // Marker-Bilder/-Videos laden asynchron (wie beim Auslösen)
      settleMs: scene ? MARKER_MEDIA_SETTLE_MS : undefined,
    })

  const syncMarkerStateNow = (time: number, scene: boolean) => {
    const passed = [...beatMarkerStore.markers]
      .filter((m) => m.time <= time)
      .sort((a, b) => a.time - b.time)

    // Hintergrund gilt vom letzten Marker mit eigenem Hintergrund (Bild,
    // Video, Preset); Marker ohne eigenen lassen ihn stehen.
    const backgroundSource = scene
      ? ([...passed].reverse().find((m) => hasOwnBackground(m.action as MarkerAction)) ?? null)
      : null
    if (scene && !backgroundSource) {
      // Vor dem ersten Marker mit Hintergrund: Hintergrund von vor den Marker-Bildern
      mediaToken++
      if (bgImageBase) restoreBaseBackground(canvasManager.value, bgImageBase)
      bgImageBase = null
      dropOnceVideoBefore()
    }
    if (scene && passed.length > 0) {
      const lastMarker = passed[passed.length - 1]
      const last = lastMarker?.action as MarkerAction | undefined
      if (backgroundSource && backgroundSource !== lastMarker) {
        applyMarkerBackgroundNow(backgroundSource.action as MarkerAction)
      }
      if (last) applyMarkerSceneNow(last)
      // Farbe setzt nur ein Marker mit Farbe; die letzte gilt weiter.
      const lastColor = [...passed]
        .reverse()
        .find((m) => (m.action as MarkerAction | undefined)?.color)
      const color = (lastColor?.action as MarkerAction | undefined)?.color
      if (color && color !== last?.color) visualizerStore.setColor(color)
    }

    activateTextMarkersNow()
    for (const id of referencedShapeIds()) shapeStore.setMarkerHidden(id, true)
    const mim = multiImageManager.value
    if (mim) for (const id of referencedImageIds()) mim.setMarkerHidden(id, true)
    canvasVideos.activate()

    // Letzter Auslöse-Zeitpunkt je Text, Bild bzw. Canvas-Video
    const textTriggeredAt = new Map<TextObject['id'], number>()
    const imageTriggeredAt = new Map<CanvasImage['id'], number>()
    const videoTriggeredAt = new Map<VideoObject['id'], number>()
    for (const m of passed) {
      const action = m.action as MarkerAction | undefined
      if (!action) continue
      applyTextAction(action, false)
      applyShapeAction(action)
      if (mim) applyImageAction(action, false)
      const vid = canvasVideos.apply(action, false)
      if (vid !== null) videoTriggeredAt.set(vid, m.time)
      const tid = action.textId
      if (tid !== undefined && tid !== null && tid !== '') textTriggeredAt.set(tid, m.time)
      const iid = action.imageId
      if (iid !== undefined && iid !== null && iid !== '') imageTriggeredAt.set(iid, m.time)
    }

    const now = Date.now()
    for (const [id, at] of textTriggeredAt) {
      const obj = findText(id)
      if (obj) seekTextAnimation(obj, (time - at) * 1000, now)
    }
    if (mim) {
      for (const [id, at] of imageTriggeredAt) mim.seekImageAnimations(id, (time - at) * 1000)
      mim.redrawCallback?.()
    }
    canvasVideos.seek(time, videoTriggeredAt)
    audioTracks.seek(time)
    canvasManager.value?.redrawCallback?.()
  }

  /**
   * Führt einen ausgelösten Marker aus. Ist der Crossfade aktiviert, wird der
   * aktuelle (alte) Frame kurz eingefroren, dann die Änderung angewendet und der
   * alte Frame über der neuen Szene ausgeblendet. Sonst wird sofort gewechselt.
   * @param allowTransition - false z.B. für den Start-Marker (0:00)
   */
  const runMarkerTrigger = (
    rawAction: BeatMarkerAction | null | undefined,
    allowTransition = true,
  ) => {
    if (!rawAction) return
    const action = rawAction as MarkerAction
    if (allowTransition && markerTransition.enabled) {
      // 1) Capture-Fenster öffnen: Renderer friert den alten Frame ein
      markerTransition.beginCapture()
      // 2) Nach dem Capture-Fenster: Änderung anwenden und Ausblenden starten
      setTimeout(() => {
        applyMarkerAction(action)
        markerTransition.startFade()
      }, markerTransition.captureMs)
    } else {
      applyMarkerAction(action)
    }
  }

  /**
   * Ausgelöster Marker: Ein eingefügter Playlist-Track setzt sofort ein (auch
   * mit Übergang, damit er exakt auf dem Drop liegt), dann folgen Szene und
   * Elemente über runMarkerTrigger.
   */
  const triggerMarker = (marker: BeatMarker, allowTransition: boolean) => {
    if (!marker.action) return
    audioTracks.apply({ id: marker.id, time: marker.time, action: marker.action as MarkerAction })
    runMarkerTrigger(marker.action, allowTransition)
  }

  /**
   * Setzt die Marker-Zeit auf Hundertstel gerundet und auf [0, Trackdauer]
   * begrenzt; hält das Textfeld synchron.
   */
  const setPendingMarkerTime = (seconds: number) => {
    const maxTime = playerStore.duration || 0
    const clamped = Math.max(0, Math.min(roundToHundredths(seconds), maxTime))
    pendingMarkerTime.value = roundToHundredths(clamped)
    pendingMarkerTimeInput.value = formatTimePrecise(pendingMarkerTime.value)
  }

  const updateMarkerTimeFromInput = () => {
    setPendingMarkerTime(parseTimeInput(pendingMarkerTimeInput.value))
  }

  /**
   * Verschiebt die Marker-Zeit um die aktuelle Schrittweite.
   * @param direction - +1 (vor) oder -1 (zurück)
   */
  const stepMarkerTime = (direction: number) => {
    const sign = direction < 0 ? -1 : 1
    setPendingMarkerTime(pendingMarkerTime.value + sign * markerTimeStep.value)
  }

  const getMarkerPosition = (time: number) => {
    if (playerStore.duration === 0) return 0
    return (time / playerStore.duration) * 100
  }

  /**
   * Marker, der (fast) an derselben Stelle liegt – ausgenommen `exceptId`.
   * Zwei Marker an einer Stelle lösen im selben Frame aus; auf der Zeitleiste
   * sehen sie wie einer aus (Kodini: „Phantom-Marker“).
   */
  const findMarkerAt = (time: number, tolerance: number, exceptId: number | null = null) =>
    beatMarkerStore.sortedMarkers.find(
      (m) => m.id !== exceptId && Math.abs(m.time - time) <= tolerance,
    ) ?? null

  /** Anderer Marker auf der Zeit im Formular (für den Hinweis im Formular) */
  const getPendingTimeConflict = () =>
    findMarkerAt(pendingMarkerTime.value, SAME_TIME_TOLERANCE, editingMarkerId.value)

  const addMarkerAtCurrentTime = () => {
    // Steht der Abspielkopf auf einem Marker (z. B. nach Klick auf den Marker
    // in der Zeitleiste), diesen bearbeiten statt einen zweiten anzulegen.
    const existing = findMarkerAt(
      roundToHundredths(playerStore.currentTime),
      SAME_POSITION_TOLERANCE,
    )
    if (existing) {
      startEditMarker(existing as Parameters<typeof startEditMarker>[0])
      openMarkersPopover()
      return
    }
    editingMarkerId.value = null
    setPendingMarkerTime(playerStore.currentTime)
    newMarkerLabel.value = nextMarkerLabel(beatMarkerStore.markers)
    newMarkerVisualizer.value = ''
    newMarkerChangeColor.value = false
    newMarkerShowVisualizer.value = true
    newMarkerBackgroundKey.value = ''
    newMarkerTextId.value = ''
    newMarkerShapeId.value = ''
    newMarkerImageId.value = ''
    newMarkerBgImageId.value = ''
    newMarkerVideoId.value = ''
    newMarkerVideoLoop.value = true
    newMarkerCanvasVideoId.value = ''
    newMarkerCanvasVideoDuck.value = true
    newMarkerCanvasVideoDuckLevel.value = DEFAULT_DUCK_PERCENT
    newMarkerAudioTrack.value = ''
    newMarkerAudioVolume.value = 100
    newMarkerAudioOffset.value = 0
    newMarkerAudioDuck.value = false
    newMarkerAudioDuckLevel.value = DEFAULT_DUCK_PERCENT
    newMarkerBgImageAnimation.value = loadImageAnimation()
    newMarkerPlacedImageAnimation.value = loadImageAnimation()
    showMarkerPanel.value = true
    openMarkersPopover()
  }

  const startEditMarker = (marker: {
    id: number
    time: number
    label?: string
    action?: MarkerAction
  }) => {
    editingMarkerId.value = marker.id
    setPendingMarkerTime(marker.time)
    newMarkerLabel.value = marker.label || ''
    newMarkerVisualizer.value = marker.action?.visualizer || ''
    newMarkerColor.value = marker.action?.color || '#6ea8fe'
    newMarkerChangeColor.value = !!marker.action?.color
    newMarkerShowVisualizer.value =
      marker.action?.visualizerVisible !== undefined
        ? marker.action.visualizerVisible
        : !marker.action?.hideVisualizer
    newMarkerBackgroundKey.value = marker.action?.backgroundKey || ''
    newMarkerTextId.value = marker.action?.textId ?? ''
    newMarkerShapeId.value = marker.action?.shapeId ?? ''
    // Gelöschtes Bild: Auswahl leeren statt eine unbekannte ID anzuzeigen
    const imageId = marker.action?.imageId
    newMarkerImageId.value =
      imageId !== undefined &&
      imageId !== null &&
      placedImages().some(({ img }) => img.id === imageId)
        ? imageId
        : ''
    newMarkerBgImageId.value = marker.action?.backgroundImage
      ? ((findGalleryImage(imageGallery.value, marker.action.backgroundImage)?.id as
          | number
          | undefined) ?? '')
      : ''
    newMarkerVideoLoop.value = isMarkerVideoLoop(marker.action?.video)
    // Gelöschtes Canvas-Video: Auswahl leeren
    newMarkerCanvasVideoId.value = canvasVideos.editSelection(marker.action?.canvasVideoId)
    // Marker ohne Video: Ducking wie bei einem neuen Marker vorschlagen
    const videoDuck = markerVideoDuck(marker.action as MarkerAction)
    newMarkerCanvasVideoDuck.value = videoDuck !== null || newMarkerCanvasVideoId.value === ''
    newMarkerCanvasVideoDuckLevel.value =
      videoDuck !== null ? Math.round(videoDuck * 100) : DEFAULT_DUCK_PERCENT
    // Track nicht mehr in der Playlist: Auswahl leeren
    newMarkerAudioTrack.value = audioTracks.editSelection(marker.action?.audioTrack)
    newMarkerAudioVolume.value = Math.round(markerTrackVolume(marker.action?.audioTrack) * 100)
    newMarkerAudioOffset.value = markerTrackOffset(marker.action?.audioTrack)
    const duck = markerTrackDuck(marker.action?.audioTrack)
    newMarkerAudioDuck.value = duck !== null
    newMarkerAudioDuckLevel.value = duck !== null ? Math.round(duck * 100) : DEFAULT_DUCK_PERCENT
    newMarkerPlacedImageAnimation.value = loadImageAnimation()
    newMarkerBgImageAnimation.value = cloneImageAnimation(
      marker.action?.backgroundImage?.timedAnimation,
    )
    newMarkerVideoId.value = marker.action?.video
      ? ((findGalleryVideo(videoGallery.value, marker.action.video)?.id as
          | number
          | string
          | undefined) ?? '')
      : ''
    showMarkerPanel.value = true
  }

  const confirmAddMarker = () => {
    // Hintergrund wird wie der Visualizer per Auswahl festgelegt und beim
    // Speichern zu einem eigenständigen Snapshot aufgelöst. Die Live-Ansicht
    // bleibt unberührt – der Wechsel passiert erst beim Abspielen am Marker.
    let background = null
    let backgroundKey = null
    let backgroundLabel = null
    if (newMarkerBackgroundKey.value) {
      const resolved = resolveBackgroundPreset(newMarkerBackgroundKey.value)
      if (resolved) {
        background = withoutCanvasElements(resolved.snapshot as unknown as BackgroundSnapshot)
        backgroundKey = resolved.key
        backgroundLabel = resolved.label
      }
    }

    // Zugewiesenen Text (aus dem Text-Verzeichnis) als eigenständige Aktion
    // speichern. Der Text erscheint zum Marker-Zeitpunkt auf dem Canvas.
    let textId: TextObject['id'] | null = null
    let textLabel = null
    if (newMarkerTextId.value !== '' && newMarkerTextId.value !== null) {
      textId = newMarkerTextId.value
      const txt = getMarkerTexts().find((tt) => tt.id === textId)
      if (txt) textLabel = txt.content ? txt.content : `#${txt.number}`
    }

    // Zugewiesene Form (Formen & Symbole) – erscheint zum Marker-Zeitpunkt.
    let shapeId: string | null = null
    let shapeLabel = null
    if (newMarkerShapeId.value !== '' && newMarkerShapeId.value !== null) {
      shapeId = resolveMarkerShapeSelection(newMarkerShapeId.value)
      const sh = getMarkerShapes().find((s) => s.id === shapeId)
      if (sh) shapeLabel = sh.extra ? `${sh.name} ${sh.extra}` : sh.name
    }

    // Platziertes Bild (oder jetzt platziertes Galerie-Bild) – erscheint zum
    // Marker-Zeitpunkt mit seinen Einstellungen und Animationen.
    const imageId = resolveMarkerImageSelection(newMarkerImageId.value)
    const imageLabel = imageId !== null ? markerImageLabel(imageId) : null

    // Video auf dem Canvas (oder hochgeladenes Video, das jetzt mit den
    // Platzierungs-Einstellungen des Video-Panels platziert wird). Das
    // Platzieren lädt asynchron; die ID wird danach im Marker eingetragen.
    const canvasVideoSelection = canvasVideos.resolveSelection(newMarkerCanvasVideoId.value)
    const canvasVideoId = canvasVideoSelection.id
    const canvasVideoLabel =
      canvasVideoId !== null ? canvasVideos.canvasVideoLabel(canvasVideoId) : null

    // Hintergrund-Bild aus der Galerie: nur Verweis (id + Name) speichern, kein
    // Bildinhalt. Vorgaben des aktuellen Hintergrund-Bildes als Ersatz merken,
    // falls beim Auslösen kein Hintergrund-Bild zu sehen ist.
    let backgroundImage = null
    if (newMarkerBgImageId.value !== '' && newMarkerBgImageId.value !== null) {
      const entry = imageGallery.value.find((g) => g.id === newMarkerBgImageId.value)
      if (entry) {
        backgroundImage = {
          galleryId: entry.id,
          name: entry.name,
          defaults: captureBackgroundImageDefaults(canvasManager.value),
          ...(hasImageAnimation(newMarkerBgImageAnimation.value)
            ? { timedAnimation: cloneImageAnimation(newMarkerBgImageAnimation.value) }
            : {}),
        }
      }
    }

    // Video aus dem Video-Panel: nur Verweis (id + Name) plus Vorgaben des
    // aktuellen Hintergrunds (Bild oder Video) speichern.
    let video = null
    if (newMarkerVideoId.value !== '' && newMarkerVideoId.value !== null) {
      const entry = videoGallery.value.find((v) => v.id === newMarkerVideoId.value)
      if (entry) {
        video = {
          galleryId: entry.id,
          name: entry.name,
          defaults: captureBackgroundMediaDefaults(canvasManager.value),
          loop: newMarkerVideoLoop.value,
        }
      }
    }

    // Eigenes Layer-Preset: Snapshot mitspeichern, damit der Marker auch nach
    // dem Löschen des Presets noch funktioniert (analog zum Hintergrund).
    let layerPreset = null
    const presetId = parseLayerPresetRef(newMarkerVisualizer.value)
    if (presetId) {
      const found = layerPresetStore.findLayerPreset(presetId)
      if (found) {
        layerPreset = {
          id: found.id,
          name: found.name,
          layers: found.layers.map((l) => ({ ...l })),
        }
      }
    }

    const action = {
      type: 'combined',
      visualizer: newMarkerVisualizer.value || null,
      layerPreset: layerPreset,
      color: newMarkerChangeColor.value ? newMarkerColor.value : null,
      visualizerVisible: newMarkerShowVisualizer.value,
      background: background,
      backgroundKey: backgroundKey,
      backgroundLabel: backgroundLabel,
      textId: textId,
      textLabel: textLabel,
      shapeId: shapeId,
      shapeLabel: shapeLabel,
      imageId: imageId,
      imageLabel: imageLabel,
      backgroundImage: backgroundImage,
      video: video,
      canvasVideoId: canvasVideoId,
      canvasVideoLabel: canvasVideoLabel,
      canvasVideoDuck:
        newMarkerCanvasVideoId.value !== '' && newMarkerCanvasVideoDuck.value
          ? Math.min(1, Math.max(0, newMarkerCanvasVideoDuckLevel.value / 100))
          : null,
      audioTrack: audioTracks.resolveSelection(
        newMarkerAudioTrack.value,
        newMarkerAudioVolume.value / 100,
        newMarkerAudioOffset.value,
        newMarkerAudioDuck.value ? newMarkerAudioDuckLevel.value / 100 : null,
      ),
    }
    let markerId: number
    if (editingMarkerId.value !== null) {
      markerId = editingMarkerId.value
      beatMarkerStore.updateMarker(markerId, {
        time: pendingMarkerTime.value,
        label: newMarkerLabel.value,
        action: action,
      })
    } else {
      markerId = beatMarkerStore.addMarker(pendingMarkerTime.value, action, newMarkerLabel.value).id
    }
    if (canvasVideoSelection.pending) {
      const markerTime = pendingMarkerTime.value
      void canvasVideoSelection.pending.then((placed) => {
        if (!placed || !beatMarkerStore.markers.some((m) => m.id === markerId)) return
        beatMarkerStore.updateMarker(markerId, {
          action: {
            canvasVideoId: placed.id,
            canvasVideoLabel: canvasVideos.canvasVideoLabel(placed.id),
          },
        })
        // Läuft die Wiedergabe und liegt der Marker noch vor uns, erscheint
        // das Video erst zum Marker-Zeitpunkt.
        if (playerStore.isPlaying && markerTime > playerStore.currentTime) {
          canvasVideos.hideUntilMarker(placed.id)
        }
      })
    }
    editingMarkerId.value = null
    showMarkerPanel.value = false
    newMarkerBackgroundKey.value = ''
    newMarkerTextId.value = ''
    newMarkerShapeId.value = ''
    newMarkerImageId.value = ''
    newMarkerBgImageId.value = ''
    newMarkerVideoId.value = ''
    newMarkerVideoLoop.value = true
    newMarkerCanvasVideoId.value = ''
    newMarkerCanvasVideoDuck.value = true
    newMarkerCanvasVideoDuckLevel.value = DEFAULT_DUCK_PERCENT
    newMarkerAudioTrack.value = ''
    newMarkerAudioVolume.value = 100
    newMarkerAudioOffset.value = 0
    newMarkerAudioDuck.value = false
    newMarkerAudioDuckLevel.value = DEFAULT_DUCK_PERCENT
    // Track eines geänderten bzw. entfernten Marker-Tracks anhalten
    audioTracks.reconcile()
    // Texte und Formen, die keinem Marker mehr zugewiesen sind, wieder einblenden.
    reconcileTextMarkers()
    reconcileShapeMarkers() // Läuft die Wiedergabe schon und liegt der Marker noch vor uns, erscheint
    // die Form erst zum Marker-Zeitpunkt (wie beim Start ab 0:00).
    if (shapeId && playerStore.isPlaying && pendingMarkerTime.value > playerStore.currentTime) {
      shapeStore.setMarkerHidden(shapeId, true)
    }
    reconcileImageMarkers()
    if (
      imageId !== null &&
      playerStore.isPlaying &&
      pendingMarkerTime.value > playerStore.currentTime
    ) {
      multiImageManager.value?.setMarkerHidden(imageId, true)
    }
    canvasVideos.reconcile()
    if (
      canvasVideoId !== null &&
      playerStore.isPlaying &&
      pendingMarkerTime.value > playerStore.currentTime
    ) {
      canvasVideos.hideUntilMarker(canvasVideoId)
    }
  }

  const cancelAddMarker = () => {
    editingMarkerId.value = null
    showMarkerPanel.value = false
  }

  const seekToMarker = (time: number) => {
    playerStore.seekTo(time)
    beatMarkerStore.resetTriggers()
  }

  const removeMarker = (id: number) => {
    beatMarkerStore.removeMarker(id)
    // Text bzw. Form des gelöschten Markers ggf. wieder einblenden.
    reconcileTextMarkers()
    reconcileShapeMarkers()
    reconcileImageMarkers()
    canvasVideos.reconcile()
    audioTracks.reconcile()
  }

  const clearAllMarkers = () => {
    if (confirm(t('player.confirmDeleteMarkers'))) {
      // Vor dem Leeren: Marker-Videos anhalten und einblenden
      canvasVideos.restore()
      audioTracks.stopAll()
      beatMarkerStore.clearAllMarkers()
      restoreTextMarkers()
      restoreShapeMarkers()
      restoreImageMarkers()
      restoreBackgroundImageMarkers()
    }
  }

  const getVisualizerName = (id: string) => {
    const presetId = parseLayerPresetRef(id)
    if (presetId) {
      const preset = layerPresetStore.findLayerPreset(presetId)
      if (preset) return preset.name
      // Gelöschtes Preset: Name aus dem Marker-Snapshot verwenden
      const marker = beatMarkerStore.markers.find((m) => m.action?.visualizer === id)
      return (marker?.action as MarkerAction | undefined)?.layerPreset?.name || id
    }
    const allViz = visualizerStore.availableVisualizers
    const found = allViz.find((v) => v.id === id)
    return found ? found.name : id
  }

  // ══════════════════ Frame-genaue Auslösung ══════════════════
  // Primärer Pfad: Die Render-Schleife meldet jeden Frame die präzise
  // Audio-Position. Ein Marker feuert genau dann, wenn seine Zeit zwischen
  // zwei Frames überschritten wurde (Crossing) – unabhängig von der Toleranz.
  // Sprünge (Seek) und Rückwärtsbewegungen setzen die Auslösung zurück.
  const SEEK_JUMP_SECONDS = 1
  // Solange in diesem Zeitfenster ein Frame kam, gilt die Schleife als aktiv
  // und der timeupdate-Fallback bleibt stumm.
  const FRAME_ALIVE_MS = 500
  let lastFrameTime: number | null = null
  let lastFrameAt = -Infinity

  const handleFrame = (time: number) => {
    lastFrameAt = performance.now()
    if (lastFrameTime === null) {
      lastFrameTime = time
      return
    }
    if (time < lastFrameTime || time - lastFrameTime > SEEK_JUMP_SECONDS) {
      // Rückwärts-Seek oder großer Sprung: nicht nachträglich feuern
      beatMarkerStore.resetTriggers()
      lastFrameTime = time
      return
    }
    const crossed = beatMarkerStore.checkCrossing(lastFrameTime, time)
    lastFrameTime = time
    for (const marker of crossed) triggerMarker(marker, true)
  }

  const isFrameLoopAlive = () => performance.now() - lastFrameAt < FRAME_ALIVE_MS

  // Fallback: timeupdate-basiert (~4x/s), nur wenn keine Frames ankommen
  // (z.B. Tab im Hintergrund, requestAnimationFrame pausiert). Nutzt dieselbe
  // Überschreitungs-Logik wie der Frame-Pfad, feuert also nie zu früh –
  // schlimmstenfalls um ein timeupdate-Intervall verspätet.
  watch(
    () => playerStore.currentTime,
    (newTime, oldTime) => {
      if (!playerStore.isPlaying || isFrameLoopAlive()) return
      if (typeof oldTime !== 'number') return
      // Sprünge übernimmt der Seek-Watcher unten (resetTriggers)
      if (newTime < oldTime || newTime - oldTime > SEEK_JUMP_SECONDS) return
      const crossed = beatMarkerStore.checkCrossing(oldTime, newTime)
      for (const marker of crossed) triggerMarker(marker, true)
    },
  )

  // Während der Pause gespult? (Szene beim Fortsetzen neu herstellen)
  let seekedWhilePaused = false

  // Reset markers when seeking (large time jump)
  watch(
    () => playerStore.currentTime,
    (newTime, oldTime) => {
      if (Math.abs(newTime - oldTime) > 1) {
        // Gespult, während die Wiedergabe steht: Beim Fortsetzen auch die
        // Szene (Visualizer, Hintergrund) der neuen Position übernehmen.
        if (!playerStore.isPlaying) seekedWhilePaused = true
        beatMarkerStore.resetTriggers()
        // Beim Zurückspulen an den Anfang die von Markern gesteuerten Texte
        // wieder einblenden (Marker blenden sie beim nächsten Start erneut aus).
        if (newTime < 0.5) {
          audioTracks.stopAll()
          restoreTextMarkers()
          restoreShapeMarkers()
          restoreImageMarkers()
          canvasVideos.restore()
          restoreBackgroundImageMarkers()
        } else if (playerStore.isPlaying && beatMarkerStore.markersEnabled) {
          // Sprung während der Wiedergabe: Stand der Marker bis hierher
          syncMarkerVisibility(newTime, { scene: true })
        }
      }
    },
  )

  // Check for markers at start (0:00) when playback begins
  watch(
    () => playerStore.isPlaying,
    (isPlaying) => {
      // Frame-Referenz auf die Startposition setzen, damit der erste Frame
      // Marker direkt hinter dem Startpunkt korrekt als überschritten erkennt.
      lastFrameTime = isPlaying ? playerStore.getPreciseTime() : null
      if (!isPlaying) {
        // Marker greifen nur während der Wiedergabe ein: Bei Pause/Stopp ist
        // alles sichtbar und frei bearbeitbar (Hintergrund bleibt, wie er ist).
        // Eingefügte Playlist-Tracks halten an.
        audioTracks.stopAll()
        restoreTextMarkers()
        restoreShapeMarkers()
        restoreImageMarkers()
        canvasVideos.restore()
        return
      }
      const seeked = seekedWhilePaused
      seekedWhilePaused = false
      if (playerStore.currentTime >= 0.5) {
        // Fortsetzen mitten im Track: Stand der Marker bis hierher, ohne
        // Animationen neu zu starten; nach dem Spulen auch die Szene.
        if (beatMarkerStore.markersEnabled) {
          syncMarkerVisibility(playerStore.currentTime, { scene: seeked })
        }
        return
      }
      beatMarkerStore.resetTriggers()
      // Text-Animationen laufen ab Wiedergabe-Start neu (wie bei Formen),
      // sonst wäre ein beim Hinzufügen gestartetes Einblenden schon vorbei
      orderedTextObjects().forEach(restartTextAnimation)
      // Zugewiesene Texte ausblenden, damit sie erst zum jeweiligen
      // Marker-Zeitpunkt erscheinen.
      activateTextMarkers()
      activateShapeMarkers()
      activateImageMarkers()
      canvasVideos.activate()
      audioTracks.stopAll()
      const triggered = beatMarkerStore.checkTrigger(playerStore.currentTime)
      // Start-Marker (0:00): sofort anwenden, ohne Übergang (nichts zum Ausblenden)
      if (triggered) triggerMarker(triggered, false)
    },
  )

  // Marker deaktiviert → von Markern gesteuerte Texte und Formen wieder einblenden.
  watch(
    () => beatMarkerStore.markersEnabled,
    (enabled) => {
      if (!enabled) {
        audioTracks.stopAll()
        restoreTextMarkers()
        restoreShapeMarkers()
        restoreImageMarkers()
        canvasVideos.restore()
        restoreBackgroundImageMarkers()
      }
    },
  )

  // Taste M (ohne Zusatztasten) setzt einen Marker. Umschalt+M = Stummschalten
  // (keyboardShortcuts), Strg/Cmd/Alt+M bleiben dem Browser/System überlassen.
  const handleKeydown = (e: KeyboardEvent) => {
    if (e.key?.toLowerCase() === 'm' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (
        !(e.target as Element | null)?.matches?.(
          'input, textarea, select, [contenteditable="true"]',
        )
      ) {
        e.preventDefault()
        if (playerStore.hasTracks) {
          addMarkerAtCurrentTime()
        }
      }
    }
  }

  let unsubscribeFrame: (() => void) | null = null
  let unsubscribeEdits: (() => void) | null = null

  onMounted(() => {
    window.addEventListener('keydown', handleKeydown)
    unsubscribeFrame = playerStore.onFrame(handleFrame)
    unsubscribeEdits = onMarkerTargetEdited(handleTargetEdit)
  })
  onUnmounted(() => {
    window.removeEventListener('keydown', handleKeydown)
    unsubscribeFrame?.()
    unsubscribeFrame = null
    unsubscribeEdits?.()
    unsubscribeEdits = null
    audioTracks.dispose()
    // Von Markern ausgeblendete Texte und Formen beim Verlassen wiederherstellen.
    restoreTextMarkers()
    restoreShapeMarkers()
    restoreImageMarkers()
    canvasVideos.restore()
    restoreBackgroundImageMarkers()
  })

  return {
    showMarkerPanel,
    editingMarkerId,
    pendingMarkerTime,
    pendingMarkerTimeInput,
    markerTimeStep,
    newMarkerVisualizer,
    newMarkerColor,
    newMarkerChangeColor,
    newMarkerShowVisualizer,
    newMarkerBackgroundKey,
    newMarkerTextId,
    newMarkerShapeId,
    newMarkerImageId,
    newMarkerBgImageId,
    newMarkerVideoId,
    newMarkerVideoLoop,
    newMarkerCanvasVideoId,
    newMarkerCanvasVideoDuck,
    newMarkerCanvasVideoDuckLevel,
    newMarkerAudioTrack,
    newMarkerAudioVolume,
    newMarkerAudioOffset,
    newMarkerAudioDuck,
    newMarkerAudioDuckLevel,
    newMarkerBgImageAnimation,
    newMarkerPlacedImageAnimation,
    getMarkerCanvasImage,
    getMarkerTextLabel,
    getMarkerImageLabel: markerImageLabel,
    newMarkerLabel,
    getMarkerTexts,
    getMarkerShapes,
    getMarkerShapeGallery,
    getMarkerCanvasImages,
    getMarkerImageGallery,
    getMarkerGalleryImages,
    getMarkerGalleryVideos,
    getMarkerCanvasVideos: canvasVideos.getMarkerCanvasVideos,
    getMarkerVideoGallery: canvasVideos.getMarkerVideoGallery,
    getMarkerCanvasVideoLabel: canvasVideos.canvasVideoLabel,
    getMarkerPlaylistTracks: audioTracks.getMarkerPlaylistTracks,
    getMarkerTrackDuration: audioTracks.trackDuration,
    getMarkerDuration,
    getPendingMarkerDuration,
    getPendingTimeConflict,
    updateMarkerTimeFromInput,
    stepMarkerTime,
    getMarkerPosition,
    addMarkerAtCurrentTime,
    startEditMarker,
    confirmAddMarker,
    cancelAddMarker,
    seekToMarker,
    removeMarker,
    clearAllMarkers,
    getVisualizerName,
  }
}
