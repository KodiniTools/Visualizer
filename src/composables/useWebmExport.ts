import { ref } from 'vue'

export function useWebmExport() {
  const webmBlobUrl = ref<string | null>(null)
  const webmFilename = ref<string | null>(null)
  /** Endung nach dem tatsächlichen Containerformat (MediaRecorder kann MP4 liefern). */
  const webmExtension = ref<'webm' | 'mp4'>('webm')

  function prepareWebmDownload(blob: Blob): void {
    if (webmBlobUrl.value) URL.revokeObjectURL(webmBlobUrl.value)
    webmBlobUrl.value = URL.createObjectURL(blob)
    webmExtension.value = blob.type.startsWith('video/mp4') ? 'mp4' : 'webm'
    const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
    webmFilename.value = `visualizer_${ts}.${webmExtension.value}`
  }

  function handleWebmDownloadClick() {
    setTimeout(dismissWebm, 2000)
  }

  function dismissWebm() {
    if (webmBlobUrl.value) URL.revokeObjectURL(webmBlobUrl.value)
    webmBlobUrl.value = null
    webmFilename.value = null
  }

  return {
    webmBlobUrl,
    webmFilename,
    webmExtension,
    prepareWebmDownload,
    handleWebmDownloadClick,
    dismissWebm,
  }
}
