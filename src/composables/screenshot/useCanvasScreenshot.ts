// Screenshot der Canvas über die Render-Schleife (lib/canvasScreenshotBridge.js):
// Format/Qualität, Aufnahme, Vorschau-Metadaten, Übernahme in die Bildgalerie
// und Freigabe der Blob-URL.
import { ref, computed, onBeforeUnmount } from 'vue'
import { useI18n } from '../../lib/i18n'
import { useToastStore } from '../../stores/toastStore'
import { getCanvasScreenshot } from '../../lib/canvasScreenshotBridge'
import { useImageGallery } from '../useImageGallery'

export const SCREENSHOT_FORMATS = [
  { value: 'png', label: 'PNG' },
  { value: 'jpeg', label: 'JPG' },
  { value: 'webp', label: 'WebP' },
]

/**
 * Dateigröße für die Anzeige (B, KB mit 1, MB mit 2 Nachkommastellen).
 */
export function formatScreenshotSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB'
}

/**
 * Dateiname `screenshot_<B>x<H>_<Zeitstempel>.<ext>`; `jpeg` wird zu `.jpg`.
 */
export function screenshotFileName(
  format: string,
  width: number,
  height: number,
  now: Date = new Date(),
): string {
  const timestamp = now.toISOString().replace(/[:.]/g, '-').slice(0, -5)
  const extension = format === 'jpeg' ? 'jpg' : format
  return `screenshot_${width}x${height}_${timestamp}.${extension}`
}

/**
 * Liest die Bildmaße einer Blob-URL. Lehnt ab, wenn das Bild nicht dekodiert
 * werden kann (sonst bliebe die Aufnahme dauerhaft „in Bearbeitung“).
 */
export function loadImageSize(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve({ width: img.width, height: img.height })
    img.onerror = () => reject(new Error('Screenshot image could not be decoded'))
    img.src = url
  })
}

/**
 * Liest einen Blob als Data-URL. Die Galerie speichert Bilder als Data-URL
 * (wie beim Upload), damit sie unabhängig von der Vorschau-Blob-URL bleiben
 * und im Projektarchiv landen.
 */
export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('Screenshot could not be read'))
    }
    reader.onerror = () => reject(reader.error ?? new Error('Screenshot could not be read'))
    reader.readAsDataURL(blob)
  })
}

export function useCanvasScreenshot() {
  const { t } = useI18n()
  const toastStore = useToastStore()
  const { addImagesFromData } = useImageGallery()

  const selectedFormat = ref('png')
  const quality = ref(90)
  const isProcessing = ref(false)
  const previewUrl = ref<string | null>(null)
  const fileName = ref('')
  const fileSize = ref('')
  const fileDimensions = ref('')
  const showFullscreenPreview = ref(false)
  const isAddingToGallery = ref(false)
  /** true, sobald der aktuelle Screenshot in der Galerie liegt */
  const addedToGallery = ref(false)

  // Aktuelle Aufnahme (nicht reaktiv). Die Kennung verhindert, dass eine
  // laufende Galerie-Übernahme den Zustand einer neueren Aufnahme setzt.
  let currentBlob: Blob | null = null
  let captureId = 0

  const formatLabel = computed(() => {
    const format = SCREENSHOT_FORMATS.find((f) => f.value === selectedFormat.value)
    return format ? format.label : selectedFormat.value.toUpperCase()
  })

  function revokePreview() {
    if (previewUrl.value) {
      URL.revokeObjectURL(previewUrl.value)
      previewUrl.value = null
    }
    currentBlob = null
    addedToGallery.value = false
    captureId++
  }

  async function takeScreenshot() {
    const takeCanvasScreenshot = getCanvasScreenshot()
    if (!takeCanvasScreenshot) {
      console.error('[ScreenshotPanel] takeCanvasScreenshot function not available')
      toastStore.error(t('screenshot.canvasNotFound'))
      return
    }

    isProcessing.value = true
    try {
      revokePreview()
      const blob = await takeCanvasScreenshot(`image/${selectedFormat.value}`, quality.value / 100)
      if (!blob) throw new Error('Failed to create screenshot')

      const url = URL.createObjectURL(blob)
      previewUrl.value = url
      currentBlob = blob
      const { width, height } = await loadImageSize(url)

      fileName.value = screenshotFileName(selectedFormat.value, width, height)
      fileSize.value = formatScreenshotSize(blob.size)
      fileDimensions.value = `${width} x ${height}`

      toastStore.success(t('screenshot.captureSuccess'))
    } catch (error) {
      console.error('[ScreenshotPanel] Error taking screenshot:', error)
      revokePreview()
      toastStore.error(t('screenshot.captureError'))
    } finally {
      isProcessing.value = false
    }
  }

  function handleDownload() {
    toastStore.success(t('screenshot.downloadStarted'))
  }

  /**
   * Legt den aktuellen Screenshot über denselben Weg wie hochgeladene Bilder
   * (useImageGallery.addImagesFromData) in die Bildgalerie. Mehrfaches Klicken
   * fügt denselben Screenshot nur einmal hinzu.
   */
  async function addToGallery() {
    const blob = currentBlob
    if (!blob || isProcessing.value || isAddingToGallery.value || addedToGallery.value) return

    const id = captureId
    const name = fileName.value || 'screenshot'
    isAddingToGallery.value = true
    try {
      const dataUrl = await blobToDataUrl(blob)
      const added = await addImagesFromData([{ name, dataUrl }])
      if (added < 1) throw new Error('Screenshot could not be added to gallery')
      if (id === captureId) addedToGallery.value = true
      toastStore.success(t('screenshot.addedToGallery'))
    } catch (error) {
      console.error('[ScreenshotPanel] Error adding screenshot to gallery:', error)
      toastStore.error(t('screenshot.addToGalleryError'))
    } finally {
      isAddingToGallery.value = false
    }
  }

  function clearPreview() {
    revokePreview()
    fileName.value = ''
    fileSize.value = ''
    fileDimensions.value = ''
    showFullscreenPreview.value = false
  }

  function openFullscreenPreview() {
    showFullscreenPreview.value = true
  }

  function closeFullscreenPreview() {
    showFullscreenPreview.value = false
  }

  onBeforeUnmount(revokePreview)

  return {
    formats: SCREENSHOT_FORMATS,
    selectedFormat,
    quality,
    isProcessing,
    previewUrl,
    fileName,
    fileSize,
    fileDimensions,
    formatLabel,
    showFullscreenPreview,
    isAddingToGallery,
    addedToGallery,
    takeScreenshot,
    handleDownload,
    addToGallery,
    clearPreview,
    openFullscreenPreview,
    closeFullscreenPreview,
  }
}
