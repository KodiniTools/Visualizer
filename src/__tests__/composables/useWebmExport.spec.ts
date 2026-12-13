import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useWebmExport } from '../../composables/useWebmExport'

describe('useWebmExport', () => {
  beforeEach(() => {
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => 'blob:x'),
      revokeObjectURL: vi.fn(),
    })
  })

  it('WebM-Aufnahme behält die Endung .webm', () => {
    const w = useWebmExport()
    w.prepareWebmDownload(new Blob(['x'], { type: 'video/webm;codecs=vp8,opus' }))
    expect(w.webmExtension.value).toBe('webm')
    expect(w.webmFilename.value).toMatch(/\.webm$/)
  })

  it('MP4-Aufnahme (z. B. Safari) bekommt die Endung .mp4', () => {
    const w = useWebmExport()
    w.prepareWebmDownload(new Blob(['x'], { type: 'video/mp4;codecs=avc1,mp4a' }))
    expect(w.webmExtension.value).toBe('mp4')
    expect(w.webmFilename.value).toMatch(/\.mp4$/)
  })
})
