import { PDFDocument, StandardFonts, rgb, type PDFImage, type PDFPage } from 'pdf-lib'
import JSZip from 'jszip'
import { activeRevision, docParts, groups, number, parseQuantity, source, today, type Data, type Entry, type Photo, type Project, type Slip, type StoredFile } from './model'
import { annotatedImage, canvasBlob, drawShapes, loadImage } from './drawing'

const safe = (value: string) => value.replace(/[^\x20-\x7e\xa0-\xff€–—„“‚‘·…œŒŠšŸŽž]/g, '?')
const color = rgb(0.11, 0.18, 0.28)
const blue = rgb(0.14, 0.35, 0.68)
type Paper = Awaited<ReturnType<typeof paper>>
async function paper(project: Project, title: string) {
  const pdf = await PDFDocument.create()
  pdf.setTitle(title)
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  function line(page: PDFPage, value: string, y: number, x = 43, size = 10, strong = false) {
    page.drawText(safe(value), { x, y, size, font: strong ? bold : font, color: strong ? blue : color, maxWidth: Math.max(50, page.getWidth() - x - 35) })
  }
  function page(width = 595.28, height = 841.89) {
    const next = pdf.addPage([width, height])
    header(next, pdf.getPageCount())
    return next
  }
  function header(next: PDFPage, index: number, fromOriginal = false) {
    const y = next.getHeight() - 33
    if (fromOriginal) return
    next.drawRectangle({ x: 43, y: y - 5, width: 19, height: 19, color: blue })
    next.drawLine({ start: { x: 47, y: y + 6 }, end: { x: 58, y: y + 6 }, thickness: 1.4, color: rgb(1, 1, 1) })
    next.drawLine({ start: { x: 49, y: y + 5 }, end: { x: 49, y: y - 1 }, thickness: 1.4, color: rgb(1, 1, 1) })
    next.drawLine({ start: { x: 56, y: y + 5 }, end: { x: 56, y: y - 1 }, thickness: 1.4, color: rgb(1, 1, 1) })
    line(next, 'sbau.akte  |  ' + title.slice(0, 68), y, 69, 10, true)
    line(next, today() + '  |  Seite ' + index, y, next.getWidth() - 144, 9)
    next.drawLine({ start: { x: 43, y: y - 13 }, end: { x: next.getWidth() - 43, y: y - 13 }, thickness: 0.7, color: blue })
    if (project.demo) line(next, 'FIKTIVES MUSTERPROJEKT', 25, 43, 9, true)
  }
  async function blob() {
    return new Blob([new Uint8Array(await pdf.save())], { type: 'application/pdf' })
  }
  return { pdf, line, page, blob }
}
function textPages(p: Paper, title: string, lines: string[], project?: Project) {
  let page = p.page(), y = page.getHeight() - 92
  p.line(page, title, y, 43, 21, true)
  y -= 25
  if (project) { p.line(page, project.name, y, 43, 13); y -= 28 }
  for (const raw of lines) {
    const parts = raw.split('\n').flatMap(line => line.match(/.{1,86}(?:\s|$)|.{1,86}/g) ?? [''])
    for (const line of parts) {
      if (y < 70) { page = p.page(); y = page.getHeight() - 78 }
      p.line(page, line, y)
      y -= 17
    }
  }
  return page
}
function placeImage(page: PDFPage, image: PDFImage, x: number, y: number, width: number, height: number) {
  const scale = Math.min(width / image.width, height / image.height)
  page.drawImage(image, { x: x + (width - image.width * scale) / 2, y: y + (height - image.height * scale) / 2, width: image.width * scale, height: image.height * scale })
}
export async function imagePdf(project: Project, title: string, jpeg: Blob) {
  const p = await paper(project, title)
  const image = await p.pdf.embedJpg(await jpeg.arrayBuffer())
  const page = image.width > image.height ? p.page(841.89, 595.28) : p.page()
  placeImage(page, image, 43, 45, page.getWidth() - 86, page.getHeight() - 110)
  return p.blob()
}
const partName = (data: Data, id: string) => data.parts.find(part => part.id === id)?.name ?? ''
const buildingName = (data: Data, id: string) => data.buildings.find(building => building.id === id)?.name ?? ''
const photoLink = (data: Data, photo: Photo) => [buildingName(data, photo.buildingId), partName(data, photo.partId)].filter(Boolean).join(' / ')
async function appendPhoto(p: Paper, data: Data, photo: Photo) {
  const file = source(data, photo.fileId)
  if (!file) throw new Error('Foto fehlt: ' + photo.name)
  const image = await p.pdf.embedJpg(await (await annotatedImage(file.blob, photo.shapes)).arrayBuffer())
  const page = p.page()
  p.line(page, photo.name, 745, 43, 19, true)
  p.line(page, [photo.date, photo.place, photoLink(data, photo)].filter(Boolean).join(' | '), 721)
  p.line(page, photo.description.slice(0, 240), 698)
  placeImage(page, image, 43, 82, 509, 583)
}
export async function photoReport(project: Project, data: Data, title: string, photos: Photo[]) {
  const p = await paper(project, title)
  textPages(p, title, ['Fotodokumentation', ...new Set(photos.map(photo => photoLink(data, photo) || 'Ohne Bauwerks-/Bauteilzuordnung')), '', photos.length + ' Fotos'], project)
  for (const photo of photos) await appendPhoto(p, data, photo)
  return p.blob()
}
const isPdf = (file: StoredFile) => file.blob.type === 'application/pdf' || /\.pdf$/i.test(file.name)
async function appendOriginal(p: Paper, file: StoredFile) {
  if (isPdf(file)) {
    const original = await PDFDocument.load(await file.blob.arrayBuffer())
    for (const page of await p.pdf.copyPages(original, original.getPageIndices())) p.pdf.addPage(page)
  } else if (file.blob.type.startsWith('image/')) {
    const image = await p.pdf.embedJpg(await (await annotatedImage(file.blob, [])).arrayBuffer())
    placeImage(p.page(), image, 43, 54, 509, 720)
  }
}
export async function completeReport(project: Project, data: Data, buildingId: string, partId: string, photoIds: string[], docIds: string[]) {
  const p = await paper(project, 'Gesamtdokumentation')
  const parts = data.parts.filter(part => (!partId || part.id === partId) && (!buildingId || part.buildingId === buildingId))
  const buildings = data.buildings.filter(building => (!buildingId || building.id === buildingId) && (!partId || parts.some(part => part.buildingId === building.id)))
  const photos = data.photos.filter(item => photoIds.includes(item.id))
  const docs = data.docs.filter(item => docIds.includes(item.id))
  textPages(p, 'Gesamtdokumentation', [
    ...buildings.flatMap(building => [building.name, ...parts.filter(part => part.buildingId === building.id).map(part => '    ' + part.name + ' | ' + part.category)]),
    '', 'Fotodokumentation', ...photos.map(photo => photo.name + ' | ' + photoLink(data, photo)), '', 'Qualitätsnachweise',
    ...docs.map(doc => doc.name + ' | ' + docParts(doc).map(id => partName(data, id)).join(', ')),
  ], project)
  for (const photo of photos) await appendPhoto(p, data, photo)
  for (const doc of docs) {
    const file = source(data, doc.fileId)
    if (!file) throw new Error('Originaldatei fehlt: ' + doc.name)
    textPages(p, 'Qualitätsnachweis', [doc.name, doc.type, file.name, ...docParts(doc).map(id => partName(data, id)),
      ...(!isPdf(file) && !file.blob.type.startsWith('image/') ? ['Originalformat nur in der Qualitätsablage abrufbar.'] : [])])
    await appendOriginal(p, file)
  }
  return p.blob()
}
async function sketch(data: Data, entry: Entry) {
  const canvas = document.createElement('canvas')
  canvas.width = 1200; canvas.height = 760
  const context = canvas.getContext('2d')!
  context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height)
  for (const item of entry.measure?.photos ?? []) {
    const photo = data.photos.find(photo => photo.id === item.photoId)
    const file = source(data, photo?.fileId ?? '')
    if (!file) continue
    const image = await loadImage(file.blob)
    context.drawImage(image, item.x * canvas.width, item.y * canvas.height, item.width * canvas.width, item.height * canvas.height)
  }
  drawShapes(context, entry.measure?.shapes ?? [], canvas.width, canvas.height)
  return canvasBlob(canvas, 'image/jpeg')
}
const entryAmount = (entry: Entry) => Number.isFinite(parseQuantity(entry.quantity)) ? number(parseQuantity(entry.quantity)) : 'offen'
async function appendMeasure(p: Paper, project: Project, data: Data, entry: Entry) {
  const measure = entry.measure
  if (!measure) return
  const item = data.lv.find(row => row.id === entry.lvId)
  const page = p.page()
  p.line(page, 'Feldaufmaß Nr. ' + (measure.no ?? 'Entwurf'), 755, 43, 22, true)
  const lines = [
    project.name, 'Gewerk: ' + (measure.trade || '–'), 'Bauwerk / Bauteil: ' + [buildingName(data, entry.buildingId), partName(data, entry.partId)].filter(Boolean).join(' / '),
    'LV: ' + (item ? item.oz + ' ' + item.name : '–'), 'Datum: ' + entry.date,
    'Maße: ' + measure.dimensions, 'Berechnung: ' + measure.calculation,
    'Menge: ' + entryAmount(entry) + ' ' + (item?.unit ?? entry.unit),
  ].flatMap(line => line.split('\n').flatMap(piece => piece.match(/.{1,83}(?:\s|$)|.{1,83}/g) ?? ['']))
  let target = page
  let y = 723
  for (const line of lines) {
    if (y < 450) { target = p.page(); y = 755 }
    p.line(target, line, y)
    y -= 17
  }
  const image = await p.pdf.embedJpg(await (await sketch(data, entry)).arrayBuffer())
  placeImage(target, image, 43, 125, 509, 307)
  for (const [x, title] of [[43, 'Aufgestellt / Datum'], [314, 'Geprüft / Datum']] as const) {
    target.drawLine({ start: { x, y: 82 }, end: { x: x + 215, y: 82 }, color, thickness: 0.7 })
    p.line(target, title, 64, x)
  }
}
export async function measurePdf(project: Project, data: Data, entry: Entry) {
  const p = await paper(project, 'Feldaufmaß')
  await appendMeasure(p, project, data, entry)
  return p.blob()
}
export type ReviewRow = { entry: Entry; oz: string; unit: string; assets: { label: string; file?: StoredFile; kind: 'Pläne' | 'Fotos' | 'Qualitätsnachweise' }[]; blocks: string[]; warnings: string[] }
export function reviewEntries(data: Data, slipId: string): ReviewRow[] {
  return data.entries.filter(entry => entry.slipId === slipId).map(entry => {
    const item = data.lv.find(row => row.id === entry.lvId && row.kind === 'item')
    const assets: ReviewRow['assets'] = [
      ...entry.plans.map(id => { const plan = data.plans.find(plan => plan.id === id); return { label: plan?.name ?? id, file: source(data, plan ? activeRevision(plan)?.fileId ?? '' : ''), kind: 'Pläne' as const } }),
      ...[...new Set([...entry.photos, ...(entry.measure?.photos.map(photo => photo.photoId) ?? [])])].map(id => { const photo = data.photos.find(photo => photo.id === id); return { label: photo?.name ?? id, file: source(data, photo?.fileId ?? ''), kind: 'Fotos' as const } }),
      ...entry.docs.map(id => { const doc = data.docs.find(doc => doc.id === id); return { label: doc?.name ?? id, file: source(data, doc?.fileId ?? ''), kind: 'Qualitätsnachweise' as const } }),
    ]
    const blocks = [...(!item ? ['LV-Position fehlt.'] : []), ...assets.filter(asset => !asset.file?.blob.size).map(asset => 'Anlage fehlt: ' + asset.label)]
    return { entry, oz: item?.oz ?? '–', unit: item?.unit ?? entry.unit, assets, blocks, warnings: Number.isFinite(parseQuantity(entry.quantity)) ? [] : ['Menge fehlt oder ist ungültig.'] }
  })
}
export async function billingReport(project: Project, data: Data, slip: Slip, rows: ReviewRow[]) {
  const p = await paper(project, 'Abrechnungszuarbeit')
  textPages(p, slip.name, [slip.start + ' bis ' + slip.end + ' | ' + slip.status, '',
    ...rows.flatMap(row => [row.oz + ' | ' + entryAmount(row.entry) + ' ' + row.unit + (row.entry.measure ? ' | Feldaufmaß ' + row.entry.measure.no : ''),
      row.entry.description, row.entry.basis, row.entry.notes, 'Anlagen: ' + (row.assets.map(asset => asset.label).join(', ') || '–'), ''])], project)
  for (const row of rows) if (row.entry.measure) await appendMeasure(p, project, data, row.entry)
  const photos = new Set(rows.flatMap(row => row.assets.filter(asset => asset.kind === 'Fotos').map(asset => asset.file?.id)))
  for (const photo of data.photos.filter(photo => photos.has(photo.fileId))) await appendPhoto(p, data, photo)
  const docs = new Map(rows.flatMap(row => row.assets.filter(asset => asset.kind === 'Qualitätsnachweise' && asset.file).map(asset => [asset.file!.id, asset.file!] as const)))
  for (const file of docs.values()) {
    textPages(p, 'Anlage Qualitätsnachweis', [file.name])
    await appendOriginal(p, file)
  }
  return p.blob()
}
const fileSafe = (value: string) => value.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 130)
export function billingData(project: Project, data: Data, slip: Slip, rows: ReviewRow[]) {
  return { format: 'sbau.akte-billing-1', project: { id: project.id, name: project.name, contract: project.contract }, slip,
    entries: rows.map(row => ({ ...row.entry, oz: row.oz, unit: row.unit, lv: data.lv.find(item => item.id === row.entry.lvId), assets: row.assets.map(asset => ({ kind: asset.kind, label: asset.label, filename: asset.file?.name })) })) }
}
export async function billingZip(project: Project, data: Data, slip: Slip, rows: ReviewRow[]) {
  const zip = new JSZip()
  zip.file('Abrechnungszuarbeit.pdf', await (await billingReport(project, data, slip, rows)).arrayBuffer())
  zip.file('Abrechnungsdaten.json', JSON.stringify(billingData(project, data, slip, rows), null, 2))
  const included = new Set<string>()
  for (const row of rows) {
    if (row.entry.measure) zip.file('Feldaufmasse/Feldaufmaß-' + row.entry.measure.no + '.pdf', await (await measurePdf(project, data, row.entry)).arrayBuffer())
    for (const asset of row.assets) {
      if (!asset.file || included.has(asset.kind + asset.file.id)) continue
      included.add(asset.kind + asset.file.id)
      zip.file(asset.kind + '/' + included.size + '-' + fileSafe(asset.file.name), await asset.file.blob.arrayBuffer())
    }
  }
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' })
}
export const checklistCsv = (project: Project, data: Data, parts: Data['parts'], detected: (part: Data['parts'][number]) => boolean[]) => [
  ['Bauvorhaben', 'Bauwerk', 'Bauteil', 'Kategorie', ...groups.flatMap(group => [group + ' zugeordnet', group + ' fachlich geprüft'])],
  ...parts.map(part => [project.name, buildingName(data, part.buildingId), part.name, part.category,
    ...detected(part).flatMap((found, index) => [found ? 'Ja' : 'Nein', part.checks[index] ? 'Ja' : 'Nein'])]),
]
