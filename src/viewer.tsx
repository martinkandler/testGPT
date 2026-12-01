import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { ChevronLeft, ChevronRight, Expand, LocateFixed, Minus, Plus } from 'lucide-react'
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist'
import { activeRevision, allCategories, categories, db, palette, source, today, uid, type Change, type Marker, type Plan, type Point } from './model'
import { canvasBlob, drawShapes, DrawingSurface, DrawingTools, initialBrush, loadImage, ShapeElement, useDrawing } from './drawing'
import { csvFile, download, jsonFile } from './io'
import { openPdf } from './pdf-view'
import { imagePdf } from './reports'
import { Empty, Field, Heading, IconButton, Modal, Multi, Select, formAction, run, useBlob, useDialogs, type Context } from './ui'

type View = { x: number; y: number; zoom: number; page: number; pins: boolean; polygons: boolean; softPins: boolean; softPolygons: boolean; categories: string[]; initialized: boolean }
const sessions = new Map<string, View>()
const lastPlans = new Map<string, string>()
export const lastPlan = (projectId: string) => lastPlans.get(projectId)
const defaultView: View = { x: 0, y: 0, zoom: 1, page: 1, pins: true, polygons: true, softPins: false, softPolygons: false, categories: [], initialized: false }
const drawingModes = ['Bestandsplanung', 'Navigation']
type Size = { width: number; height: number }
const dimensions = { width: 1000, height: 700 }
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

export function Viewer(ctx: Context) {
  const { location, data, go, project } = ctx
  const plan = data.plans.find(plan => plan.id === location.id) ?? data.plans.find(plan => plan.id === lastPlan(project.id)) ?? data.plans[0]
  if (!plan) return <><Heading title={location.area === 'changes' ? 'Bestandsplanung' : 'Planviewer'}/><Empty text="Dieses Projekt hat noch keine Pläne."/><button onClick={() => go('plans')}>Zur Planverwaltung</button></>
  return <PlanCanvas key={plan.id} ctx={ctx} plan={plan}/>
}
function PlanCanvas({ ctx, plan }: { ctx: Context; plan: Plan }) {
  const { data, project, location, go, editBuilding } = ctx
  const dialogs = useDialogs()
  const best = location.area === 'changes'
  const [view, setView] = useState<View>(() => sessions.get(plan.id) ?? defaultView)
  const update = (patch: Partial<View>) => setView(before => ({ ...before, ...patch }))
  useEffect(() => { sessions.set(plan.id, view); lastPlans.set(project.id, plan.id) }, [view, plan.id, project.id])
  const file = source(data, activeRevision(plan)?.fileId ?? '')
  const blob = file?.blob
  const url = useBlob(blob)
  const [pdf, setPdf] = useState<PDFDocumentProxy>()
  const [loadedSheet, setLoadedSheet] = useState<{ document: PDFDocumentProxy; page: number; value: PDFPageProxy }>()
  const sheet = loadedSheet && loadedSheet.document === pdf && loadedSheet.page === view.page ? loadedSheet.value : undefined
  const [image, setImage] = useState<HTMLImageElement>()
  const [error, setError] = useState('')
  const [size, setSize] = useState<Size>(dimensions)
  const [viewport, setViewport] = useState<Size>({ width: 0, height: 0 })
  const board = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const previousRender = useRef<Promise<void>>()
  const [fullscreen, setFullscreen] = useState(false)
  const [marker, setMarker] = useState<Marker>()
  const [placing, setPlacing] = useState<Marker>()
  const [vertex, setVertex] = useState(-1)
  const [change, setChange] = useState<Change>()
  const [changeEditor, setChangeEditor] = useState(false)
  const [drawingMode, setDrawingMode] = useState('Navigation')
  const [brush, setBrush] = useState(initialBrush)
  const [exportOpen, setExportOpen] = useState(false)
  const gestures = useRef(new Map<number, Point>())
  const tap = useRef({ time: 0, point: { x: 0, y: 0 } })
  const down = useRef({ point: { x: 0, y: 0 }, moved: false })
  const drawing = useDrawing(change?.shapes ?? [], shapes => setChange(before => before && ({ ...before, shapes })))
  const pageChanges = data.changes.filter(item => item.planId === plan.id && item.page === view.page)
  const hasSource = !!(sheet || image)
  const fitScale = Math.min(viewport.width / size.width, viewport.height / size.height) * 0.94 || 1
  const scale = fitScale * view.zoom
  const width = size.width * scale, height = size.height * scale
  const x = view.initialized ? view.x : (viewport.width - width) / 2
  const y = view.initialized ? view.y : (viewport.height - height) / 2

  useEffect(() => {
    const element = board.current!
    const observer = new ResizeObserver(([entry]) => setViewport({ width: entry.contentRect.width, height: entry.contentRect.height }))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    setPdf(undefined); setLoadedSheet(undefined); setImage(undefined); setError('')
    if (!blob) { setError('Originaldatei fehlt.'); return }
    let disposed = false
    let cancel: (() => void) | undefined
    const failed = (reason: unknown) => { if (!disposed) setError('Plan konnte nicht geladen werden: ' + String(reason)) }
    if (blob.type === 'application/pdf' || /\.pdf$/i.test(file?.name ?? '')) {
      void openPdf(blob).then(task => {
        if (disposed) { void task.destroy(); return }
        cancel = () => { void task.destroy().catch(() => undefined) }
        return task.promise.then(document => { if (!disposed) setPdf(document) })
      }).catch(failed)
    } else {
      void loadImage(blob).then(value => {
        if (disposed) return
        setSize({ width: value.naturalWidth, height: value.naturalHeight }); setImage(value)
        setView(before => ({ ...before, page: 1 }))
      }).catch(failed)
    }
    return () => { disposed = true; cancel?.() }
  }, [blob, file?.name])
  useEffect(() => {
    if (!pdf) return
    let disposed = false
    const page = Math.min(view.page, pdf.numPages)
    if (page !== view.page) { setView(before => ({ ...before, page })); return }
    void pdf.getPage(page).then(value => {
      if (disposed) return
      const { width, height } = value.getViewport({ scale: 1 })
      setSize({ width, height }); setLoadedSheet({ document: pdf, page, value })
    }).catch(reason => { if (!disposed) setError(String(reason)) })
    return () => { disposed = true }
  }, [pdf, view.page])
  useEffect(() => {
    const target = canvas.current
    if (!target || !viewport.width || !viewport.height || !sheet && !image) return
    let disposed = false
    let job: RenderTask | undefined
    const frame = requestAnimationFrame(() => {
      const completed = (previousRender.current ?? Promise.resolve()).catch(() => undefined).then(async () => {
        if (disposed) return
        const dpr = Math.min(window.devicePixelRatio || 1, 2, 4096 / Math.max(viewport.width, viewport.height), Math.sqrt(8_000_000 / (viewport.width * viewport.height)))
        const buffer = document.createElement('canvas')
        buffer.width = Math.ceil(viewport.width * dpr); buffer.height = Math.ceil(viewport.height * dpr)
        const context = buffer.getContext('2d')!
        if (sheet) {
          job = sheet.render({ canvasContext: context, viewport: sheet.getViewport({ scale: scale * dpr }), transform: [1, 0, 0, 1, x * dpr, y * dpr] })
          await job.promise
          context.fillStyle = '#e2e8f0'
          context.beginPath()
          context.rect(0, 0, buffer.width, buffer.height)
          context.rect(x * dpr, y * dpr, width * dpr, height * dpr)
          context.fill('evenodd')
        } else if (image) {
          context.fillStyle = '#e2e8f0'; context.fillRect(0, 0, buffer.width, buffer.height)
          context.drawImage(image, x * dpr, y * dpr, width * dpr, height * dpr)
        }
        if (disposed) return
        target.width = buffer.width; target.height = buffer.height
        target.getContext('2d')!.drawImage(buffer, 0, 0)
        target.dataset.renderedPage = String(sheet?.pageNumber ?? 1)
      }).catch(reason => { if (!disposed) setError(String(reason)) })
      previousRender.current = completed
    })
    return () => { disposed = true; cancelAnimationFrame(frame); job?.cancel() }
  }, [sheet, image, viewport, scale, x, y, width, height])
  const origin = (previous: View) => previous.initialized ? { x: previous.x, y: previous.y } : {
    x: (viewport.width - size.width * fitScale * previous.zoom) / 2,
    y: (viewport.height - size.height * fitScale * previous.zoom) / 2,
  }
  const zoomBy = (factor: number, at: Point = { x: viewport.width / 2, y: viewport.height / 2 }, next = at) => {
    setView(previous => {
      const zoom = clamp(previous.zoom * factor, 0.6, 28)
      const ratio = zoom / previous.zoom
      const start = origin(previous)
      return { ...previous, zoom, x: next.x - (at.x - start.x) * ratio, y: next.y - (at.y - start.y) * ratio, initialized: true }
    })
  }
  useEffect(() => {
    const element = board.current!
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      const box = element.getBoundingClientRect()
      zoomBy(Math.exp(clamp(-event.deltaY, -150, 150) * 0.003), { x: event.clientX - box.left, y: event.clientY - box.top })
    }
    element.addEventListener('wheel', wheel, { passive: false })
    return () => element.removeEventListener('wheel', wheel)
  })
  useEffect(() => {
    if (!fullscreen) return
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') setFullscreen(false) }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [fullscreen])
  const point = (event: ReactPointerEvent) => {
    const box = board.current!.getBoundingClientRect()
    return { x: event.clientX - box.left, y: event.clientY - box.top }
  }
  const normalized = (at: Point) => ({ x: clamp((at.x - x) / width, 0, 1), y: clamp((at.y - y) / height, 0, 1) })
  const reset = () => update({ initialized: false, zoom: 1 })
  const goPage = (page: number) => {
    if (change) { void dialogs.alert('Bitte die aktuelle Bestandsänderung zuerst speichern oder schließen.'); return }
    setPlacing(undefined)
    setVertex(-1)
    update({ page, initialized: false, zoom: 1 })
  }
  const tryAdd = (p: Point) => {
    if (!placing) return
    const points = vertex >= 0 ? placing.points.map((existing, i) => i === vertex ? p : existing)
      : placing.shape === 'pin' ? [p] : [...placing.points, p]
    setPlacing({ ...placing, points }); setVertex(-1)
  }
  const openMarker = (item: Marker) => item.target === 'part' ? go('parts', item.targetId) : editBuilding(item.targetId)
  const visible = data.markers.filter(item => {
    if (item.planId !== plan.id || item.page !== view.page || item.id === placing?.id) return false
    const category = data.parts.find(part => part.id === item.targetId)?.category ?? 'Bauwerke'
    return (item.shape === 'pin' ? view.pins : view.polygons) && (!view.categories.length || view.categories.includes(category))
  })
  const edit = (item: Change) => { setChange(item); setDrawingMode('Bestandsplanung'); drawing.select('') }
  const saveChange = () => {
    if (!change || !change.shapes.length || !change.name.trim() || !change.no.trim()) throw new Error('Änderungsnummer, Bezeichnung und mindestens ein Zeichenelement eingeben.')
    return db.transaction('rw', db.changes, async () => {
      const duplicate = await db.changes.where('planId').equals(plan.id).filter(row => row.page === view.page && row.no === change.no && row.id !== change.id).first()
      if (duplicate) throw new Error('Diese Änderungsnummer ist auf der Planseite bereits vergeben. Öffne die bestehende Änderung, um Elemente hinzuzufügen.')
      await db.changes.put(change)
    })
  }
  async function exportChange(format: string) {
    const changes = pageChanges.filter(item => !item.hidden)
    const filename = 'Bestandsplan-' + plan.no + '-S' + view.page
    if (format === 'JSON') { jsonFile(changes, filename + '.json'); return }
    if (format === 'CSV') {
      csvFile([['Nr.', 'Bezeichnung', 'Beschreibung', 'Datum', 'Status', 'Bauteil', 'Kategorien', 'Elemente'],
        ...changes.map(item => [item.no, item.name, item.description, item.date, item.status, data.parts.find(part => part.id === item.partId)?.name ?? '', item.categories.join(', '), item.shapes.length])], filename + '.csv')
      return
    }
    const ratio = Math.min(sheet ? 3 : 1, 3200 / Math.max(size.width, size.height))
    const result = document.createElement('canvas')
    result.width = Math.round(size.width * ratio); result.height = Math.round(size.height * ratio)
    const context = result.getContext('2d')!
    if (sheet) await sheet.render({ canvasContext: context, viewport: sheet.getViewport({ scale: ratio }) }).promise
    else if (image) context.drawImage(image, 0, 0, result.width, result.height)
    else throw new Error('Die Planseite ist noch nicht verfügbar.')
    drawShapes(context, changes.flatMap(item => item.shapes), result.width, result.height)
    if (format === 'PNG') download(await canvasBlob(result), filename + '.png')
    else download(await imagePdf(project, plan.name, await canvasBlob(result, 'image/jpeg')), filename + '.pdf')
  }
  const markerName = (item: Marker) => (item.target === 'part' ? data.parts : data.buildings).find(row => row.id === item.targetId)?.name ?? 'Markierung'
  return <>
    <Heading title={best ? 'Bestandsplanung' : 'Planviewer'} detail={plan.no + ' · ' + (activeRevision(plan)?.name ?? '')}
      actions={<><button onClick={() => go(best ? 'viewer' : 'changes', plan.id)}>{best ? 'Zum Planviewer' : 'Bestandsplanung öffnen'}</button>
      {best ? <button className="primary" onClick={() => setExportOpen(true)}>Exportieren</button> : <button className="primary" disabled={!hasSource} onClick={() => setMarker({ id: uid(), projectId: project.id, planId: plan.id, page: view.page, target: 'part', targetId: '', shape: 'pin', points: [], color: '#2563eb', opacity: 0.7 })}><Plus size={16}/>Markierung hinzufügen</button>}</>}/>
    <div className={'viewer panel' + (fullscreen ? ' full-viewer' : '')}>
      <div className="tools">
        <Select label="Plan" value={plan.id} options={data.plans} onChange={id => go(location.area, id)}/>
        {pdf && <><IconButton icon={ChevronLeft} title="Vorherige Seite" disabled={view.page <= 1} onClick={() => goPage(view.page - 1)}/>
          <span aria-live="polite">Seite {view.page} / {pdf.numPages}</span><IconButton icon={ChevronRight} title="Nächste Seite" disabled={view.page >= pdf.numPages} onClick={() => goPage(view.page + 1)}/></>}
        <IconButton icon={Minus} title="Verkleinern" onClick={() => zoomBy(1 / 1.35)}/>
        <IconButton icon={Plus} title="Vergrößern" onClick={() => zoomBy(1.35)}/>
        <span>{Math.round(view.zoom * 100)} %</span>
        <IconButton icon={LocateFixed} title="Einpassen" onClick={reset}/>
        <IconButton icon={Expand} title={fullscreen ? 'Vollbild schließen' : 'Vollbild'} onClick={() => setFullscreen(!fullscreen)}/>
        {pdf && url && <a className="button" href={url + '#page=' + view.page} target="_blank" rel="noreferrer">Original-PDF öffnen</a>}
      </div>
      {!best && <div className="tools">
        <label className="check"><input type="checkbox" checked={view.pins} onChange={e => update({ pins: e.target.checked })}/>Pins sichtbar</label>
        <label className="check"><input type="checkbox" checked={view.polygons} onChange={e => update({ polygons: e.target.checked })}/>Flächen sichtbar</label>
        <label className="check"><input type="checkbox" checked={view.softPins} onChange={e => update({ softPins: e.target.checked })}/>Pins transparent</label>
        <label className="check"><input type="checkbox" checked={view.softPolygons} onChange={e => update({ softPolygons: e.target.checked })}/>Flächen transparent</label>
        <Multi title="Kategoriefilter" options={['Bauwerke', ...categories(project, 'parts')].map(name => ({ id: name, name }))} values={view.categories} onChange={items => update({ categories: items })}/>
      </div>}
      {best && change && <><div className="tools"><strong>{change.name || 'Neue Bestandsänderung'}</strong>
        <Select label="Modus" options={drawingModes} value={drawingMode} onChange={setDrawingMode}/>
        <button onClick={() => setChangeEditor(true)}>Angaben bearbeiten</button>
        <button onClick={() => { void dialogs.confirm('Ungespeicherte Zeichnungen schließen?').then(ok => { if (ok) setChange(undefined) }) }}>Schließen</button>
        <button className="primary" onClick={() => void run(async () => { await saveChange() }, dialogs, () => { setChange(undefined); setChangeEditor(false) })}>Änderung speichern</button>
      </div>{drawingMode === 'Bestandsplanung' && <DrawingTools brush={brush} setBrush={setBrush} drawing={drawing}/>}</>}
      {placing && <div className="tools"><strong>{placing.shape === 'pin' ? 'Position im Plan antippen' : 'Eckpunkte im Plan antippen'}</strong>
        {placing.shape === 'polygon' && placing.points.map((_, i) => <button key={i} className={vertex === i ? 'chosen' : ''} onClick={() => setVertex(i)}>Ecke {i + 1} versetzen</button>)}
        <button onClick={() => { setPlacing(undefined); setVertex(-1) }}>Abbrechen</button>
        <button className="primary" disabled={placing.points.length < (placing.shape === 'pin' ? 1 : 3)} onClick={() => void run(() => db.markers.put(placing), dialogs, () => { setPlacing(undefined); setVertex(-1) })}>Position speichern</button>
      </div>}
      <div className="plan-board" ref={board} onPointerDown={event => {
        if (event.button !== 0 || !hasSource) return
        const p = point(event)
        if (!gestures.current.size) down.current = { point: p, moved: false }
        gestures.current.set(event.pointerId, p)
        if (!(event.target as Element).closest('[data-marker]')) event.currentTarget.setPointerCapture(event.pointerId)
      }} onPointerMove={event => {
        const previous = gestures.current.get(event.pointerId)
        if (!previous) return
        const next = point(event)
        const other = [...gestures.current].find(([id]) => id !== event.pointerId)?.[1]
        gestures.current.set(event.pointerId, next)
        if (other) {
          down.current.moved = true
          const a = Math.hypot(previous.x - other.x, previous.y - other.y)
          const b = Math.hypot(next.x - other.x, next.y - other.y)
          if (a > 1 && b > 1) zoomBy(b / a, { x: (previous.x + other.x) / 2, y: (previous.y + other.y) / 2 }, { x: (next.x + other.x) / 2, y: (next.y + other.y) / 2 })
        } else {
          if (Math.hypot(next.x - down.current.point.x, next.y - down.current.point.y) > 4) down.current.moved = true
          if (down.current.moved) {
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.setPointerCapture(event.pointerId)
            setView(view => {
              const start = origin(view)
              return { ...view, x: start.x + next.x - previous.x, y: start.y + next.y - previous.y, initialized: true }
            })
          }
        }
      }} onPointerUp={event => {
        if (!gestures.current.delete(event.pointerId) || gestures.current.size || down.current.moved) return
        const p = point(event)
        if (placing) { tryAdd(normalized(p)); return }
        const now = performance.now()
        if (now - tap.current.time < 320 && Math.hypot(p.x - tap.current.point.x, p.y - tap.current.point.y) < 24) { zoomBy(view.zoom > 3 ? 0.5 : 1.8, p); tap.current.time = 0 }
        else tap.current = { time: now, point: p }
      }} onPointerCancel={event => { gestures.current.delete(event.pointerId); down.current.moved = true }}>
        <canvas aria-label="Gerenderte Planseite" ref={canvas} hidden={!hasSource}/>
        {(error || !hasSource) && <div className="plan-message" role="status">{error || 'Plan wird geladen …'}</div>}
        {hasSource && <div className="plan-overlay" style={{ left: x, top: y, width, height }}>
          <svg className="drawing-surface passive" viewBox="0 0 1000 1000" preserveAspectRatio="none">
            {pageChanges.filter(item => !item.hidden && item.id !== change?.id).flatMap(item => item.shapes).map(shape => <ShapeElement key={shape.id} shape={shape}/>)}
          </svg>
          {best && change && <DrawingSurface key={change.id} brush={brush} drawing={drawing} inactive={drawingMode === 'Navigation'}/>}
          {!best && <><svg className={'drawing-surface passive' + (placing ? '' : ' markers')} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
            {[...visible, ...(placing ? [placing] : [])].filter(item => item.shape === 'polygon' || item.id === placing?.id).map(item => {
              const points = item.points.map(p => p.x * width + ',' + p.y * height).join(' ')
              const first = item.points[0]
              return <g key={item.id}>
                {item.shape === 'polygon' && <polygon data-marker={!placing ? item.id : undefined} aria-label={markerName(item)} role={placing ? undefined : 'button'} tabIndex={placing ? undefined : 0}
                  onClick={event => { if (!placing && (!event.detail || !down.current.moved)) openMarker(item) }} onKeyDown={event => { if (!placing && ['Enter', ' '].includes(event.key)) { event.preventDefault(); openMarker(item) } }}
                  points={points} fill={item.color} fillOpacity={item.opacity * (view.softPolygons ? 0.16 : 0.45)} stroke={item.color} strokeOpacity={item.opacity * (view.softPolygons ? 0.3 : 1)} strokeWidth={Math.max(0.7, 3 / Math.sqrt(view.zoom))}/>}
                {first && item.id !== placing?.id && <text x={first.x * width + 5} y={first.y * height + 15} fill={item.color} fontWeight="bold" fontSize="12">{markerName(item)}</text>}
                {(item.id === placing?.id || item.shape === 'polygon') && item.points.map((p, index) => <circle key={index} cx={p.x * width} cy={p.y * height} r={Math.max(1.2, 4 / Math.sqrt(view.zoom))} fill={item.id === placing?.id && index === vertex ? '#fff' : item.color}/>)}
              </g>
            })}
          </svg>
          {!placing && visible.filter(item => item.shape === 'pin' && item.points[0]).map(item => <button type="button" data-marker={item.id} key={item.id} className={'map-pin ' + (item.pinStyle ?? '')} style={{ left: item.points[0].x * width, top: item.points[0].y * height, background: item.color, opacity: item.opacity * (view.softPins ? 0.28 : 1) }} title={markerName(item)} aria-label={markerName(item)} onClick={event => { if (!event.detail || !down.current.moved) openMarker(item) }}/>)}</>}
        </div>}
      </div>
    </div>
    {best ? <section className="panel list-panel"><div className="row spread"><h2>Änderungen auf Seite {view.page}</h2><button disabled={!!change || !hasSource} onClick={() => {
      edit({ id: uid(), projectId: project.id, planId: plan.id, page: view.page, no: '', name: '', description: '', date: today(), status: 'Entwurf', partId: '', categories: [], shapes: [] }); setChangeEditor(true)
    }}>Neue Bestandsänderung</button></div>
      {pageChanges.map(item => <div className="list-row" key={item.id}><div><strong>{item.no} · {item.name}</strong><small>{item.shapes.length} Elemente · {item.status}</small></div><div className="actions">
        <button disabled={!!change} onClick={() => edit(item)}>Weiterzeichnen</button>
        <button onClick={() => void run(() => db.changes.update(item.id, { hidden: !item.hidden }), dialogs)}>{item.hidden ? 'Einblenden' : 'Ausblenden'}</button>
        <button disabled={!!change || pageChanges.length < 2} onClick={() => void run(async () => {
          const no = await dialogs.ask('Änderungsnummer der Zielgruppe')
          const target = pageChanges.find(row => row.id !== item.id && row.no === no)
          if (no && !target) throw new Error('Zielgruppe wurde auf dieser Planseite nicht gefunden.')
          if (!target || !await dialogs.confirm('Die Elemente in ' + target.no + ' übernehmen und die Quellgruppe entfernen?')) return
          await db.transaction('rw', db.changes, async () => {
            const [current, destination] = await db.changes.bulkGet([item.id, target.id])
            if (!current || !destination) throw new Error('Eine Änderung wurde zwischenzeitlich entfernt.')
            await db.changes.put({ ...destination, shapes: [...destination.shapes, ...current.shapes], categories: [...new Set([...destination.categories, ...current.categories])] })
            await db.changes.delete(item.id)
          })
        }, dialogs)}>Verbinden</button>
        <button className="danger" disabled={!!change} onClick={() => void run(async () => { if (await dialogs.confirm('Änderungsgruppe mit allen Zeichnungen löschen?')) await db.changes.delete(item.id) }, dialogs)}>Löschen</button>
      </div></div>)}
      {!pageChanges.length && <Empty/>}
    </section> : <details className="panel list-panel"><summary>Markierungen und zugeordnete Bauteile</summary>
      {data.markers.filter(item => item.planId === plan.id && item.page === view.page).map(item => <div className="list-row" key={item.id}><button onClick={() => openMarker(item)}>{markerName(item)}</button><button onClick={() => setMarker(item)}>Markierung bearbeiten</button></div>)}
      {data.parts.filter(item => plan.partIds.includes(item.id)).map(item => <button key={item.id} onClick={() => go('parts', item.id)}>{item.name}</button>)}
    </details>}
    {marker && <Modal title="Markierung bearbeiten" onClose={() => setMarker(undefined)}>
      <form onSubmit={event => { event.preventDefault(); if (!marker.targetId) { void dialogs.alert('Bitte ein Bauwerk oder Bauteil auswählen.'); return }
        if (!marker.points.length) { setPlacing(marker); setMarker(undefined) }
        else void run(() => db.markers.put(marker), dialogs, () => setMarker(undefined))
      }}>
        <Select label="Zuordnung" value={marker.target} options={[{ id: 'part', name: 'Bauteil' }, { id: 'building', name: 'Bauwerk' }]} onChange={value => setMarker({ ...marker, target: value as Marker['target'], targetId: '' })}/>
        <Select label={marker.target === 'part' ? 'Bauteil' : 'Bauwerk'} blank="Bitte wählen" value={marker.targetId} options={marker.target === 'part' ? data.parts : data.buildings} onChange={targetId => {
          const cat = data.parts.find(part => part.id === targetId)?.category ?? ''
          const color = palette[Math.max(0, allCategories(project, 'parts').indexOf(cat)) % palette.length]
          setMarker({ ...marker, targetId, color })
        }}/>
        <Select label="Form" value={marker.shape} options={[{ id: 'pin', name: 'Pin' }, { id: 'polygon', name: 'Fläche' }]} onChange={value => setMarker({ ...marker, shape: value as Marker['shape'], points: [] })}/>
        {marker.shape === 'pin' && <Select label="Pinsymbol" value={marker.pinStyle ?? 'point'} options={[{ id: 'point', name: 'Kreis' }, { id: 'diamond', name: 'Raute' }]} onChange={value => setMarker({ ...marker, pinStyle: value as Marker['pinStyle'] })}/>}
        <div className="form-grid"><Field label="Farbe"><input type="color" value={marker.color} onChange={e => setMarker({ ...marker, color: e.target.value })}/></Field>
        <Field label="Deckkraft"><input type="range" min="0.1" max="1" step="0.05" value={marker.opacity} onChange={e => setMarker({ ...marker, opacity: +e.target.value })}/></Field></div>
        <div className="actions">
          {data.markers.some(row => row.id === marker.id) && <button className="danger" type="button" onClick={() => void run(async () => { if (await dialogs.confirm('Markierung separat löschen?')) { await db.markers.delete(marker.id); setMarker(undefined) } }, dialogs)}>Löschen</button>}
          {!!marker.points.length && <button type="button" onClick={() => { setPlacing(marker); setMarker(undefined) }}>Position ändern</button>}
          <button className="primary">{marker.points.length ? 'Speichern' : 'Im Plan platzieren'}</button>
        </div>
      </form>
    </Modal>}
    {change && changeEditor && <Modal title="Angaben zur Bestandsänderung" onClose={() => setChangeEditor(false)}>
      <form onSubmit={event => { event.preventDefault(); setChangeEditor(false) }}>
        <div className="form-grid"><Field label="Änderungsnummer"><input required value={change.no} onChange={e => setChange({ ...change, no: e.target.value })}/></Field>
        <Field label="Bezeichnung"><input required value={change.name} onChange={e => setChange({ ...change, name: e.target.value })}/></Field>
        <Field label="Datum"><input type="date" value={change.date} onChange={e => setChange({ ...change, date: e.target.value })}/></Field>
        <Select label="Status" value={change.status} options={['Entwurf', 'Geprüft', 'Übergeben']} onChange={status => setChange({ ...change, status })}/>
        <Select label="Bauteil" value={change.partId} blank="Ohne Zuordnung" options={data.parts} onChange={partId => setChange({ ...change, partId })}/></div>
        <Multi title="Kategorien" options={categories(project, 'parts').map(name => ({ name, id: name }))} values={change.categories} onChange={categories => setChange({ ...change, categories })}/>
        <Field label="Beschreibung"><textarea value={change.description} onChange={e => setChange({ ...change, description: e.target.value })}/></Field>
        <div className="actions"><button className="primary">Zum Zeichnen</button>
          {change.shapes.length > 0 && <button type="button" onClick={event => void formAction(saveChange, dialogs, () => { setChange(undefined); setChangeEditor(false) })(event)}>Speichern</button>}</div>
      </form>
    </Modal>}
    {exportOpen && <Modal title="Bestandsplan exportieren" onClose={() => setExportOpen(false)}><p>Exportiert die sichtbaren gespeicherten Änderungen auf Seite {view.page}.</p>
      <div className="actions">{['PDF', 'PNG', 'JSON', 'CSV'].map(format => <button key={format} onClick={() => void run(() => exportChange(format), dialogs)}>{format}</button>)}</div></Modal>}
  </>
}
