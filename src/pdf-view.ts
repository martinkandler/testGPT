import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs'
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = worker
export function openPdf(blob: Blob) {
  return blob.arrayBuffer().then(buffer => getDocument({ data: buffer, isEvalSupported: false }))
}
