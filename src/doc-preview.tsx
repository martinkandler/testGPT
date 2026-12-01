import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import { openPdf } from './pdf-view'
import { IconButton } from './ui'

export function DocumentPreview({ blob }: { blob: Blob }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>()
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('PDF wird geladen …')
  const target = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let cancelled = false
    let destroy: (() => void) | undefined
    setPdf(undefined); setPage(1); setStatus('PDF wird geladen …')
    void openPdf(blob).then(task => {
      if (cancelled) { void task.destroy().catch(() => undefined); return }
      destroy = () => { void task.destroy().catch(() => undefined) }
      return task.promise.then(document => { if (!cancelled) setPdf(document) })
    }).catch(() => { if (!cancelled) setStatus('Dieses PDF kann nicht angezeigt werden. Das Original lässt sich herunterladen.') })
    return () => { cancelled = true; destroy?.() }
  }, [blob])
  useEffect(() => {
    if (!pdf) return
    let cancelled = false
    let render: RenderTask | undefined
    setStatus('PDF-Seite wird geladen …')
    void pdf.getPage(page).then(async sheet => {
      if (cancelled) return
      const original = sheet.getViewport({ scale: 1 })
      const viewport = sheet.getViewport({ scale: 1600 / Math.max(original.width, original.height) })
      const buffer = document.createElement('canvas')
      buffer.width = Math.ceil(viewport.width); buffer.height = Math.ceil(viewport.height)
      render = sheet.render({ canvasContext: buffer.getContext('2d')!, viewport })
      await render.promise
      if (cancelled || !target.current) return
      const canvas = target.current
      canvas.width = buffer.width; canvas.height = buffer.height
      canvas.getContext('2d')!.drawImage(buffer, 0, 0)
      setStatus('')
    }).catch(() => { if (!cancelled) setStatus('Die PDF-Seite ist nicht verfügbar.') })
    return () => { cancelled = true; render?.cancel() }
  }, [pdf, page])
  return <section className="doc-preview" aria-label="PDF-Vorschau">
    {pdf && <div className="tools">
      <IconButton title="Vorherige Dokumentseite" icon={ChevronLeft} onClick={() => setPage(page - 1)} disabled={page === 1}/>
      <span>Seite {page} / {pdf.numPages}</span>
      <IconButton title="Nächste Dokumentseite" icon={ChevronRight} onClick={() => setPage(page + 1)} disabled={page === pdf.numPages}/>
    </div>}
    {status && <p role="status">{status}</p>}
    <canvas aria-label="Gerenderter Qualitätsnachweis" ref={target} hidden={!!status}/>
  </section>
}
