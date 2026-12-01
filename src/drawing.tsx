import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { ArrowUpRight, Circle, MousePointer2, Pencil, Redo2, Slash, Square, Type, Undo2, X } from 'lucide-react'
import { uid, type Point, type Shape, type Tool } from './model'
import { Field, IconButton, useDialogs } from './ui'

type Mode = Tool | 'select'
export type Brush = { mode: Mode; color: string; width: number; opacity: number; fill?: string }
export const initialBrush: Brush = { mode: 'free', color: '#e23d36', width: 3, opacity: 1 }
const tools = [{ mode: 'select', label: 'Auswählen und verschieben', icon: MousePointer2 }, { mode: 'free', label: 'Freihand', icon: Pencil },
  { mode: 'line', label: 'Linie', icon: Slash }, { mode: 'rect', label: 'Rechteck', icon: Square }, { mode: 'circle', label: 'Kreis', icon: Circle },
  { mode: 'arrow', label: 'Pfeil', icon: ArrowUpRight }, { mode: 'text', label: 'Text', icon: Type }] as const
export function useDrawing(shapes: Shape[], onChange: (shapes: Shape[]) => void) {
  const past = useRef<Shape[][]>([])
  const future = useRef<Shape[][]>([])
  const [selected, select] = useState('')
  return {
    shapes, selected, select, canUndo: past.current.length > 0, canRedo: future.current.length > 0,
    apply(next: Shape[]) { past.current.push(shapes); future.current = []; onChange(next) },
    undo() { const previous = past.current.pop(); if (previous) { future.current.push(shapes); onChange(previous) } },
    redo() { const next = future.current.pop(); if (next) { past.current.push(shapes); onChange(next) } },
  }
}
type Drawing = ReturnType<typeof useDrawing>
export function DrawingTools({ brush, setBrush, drawing }: { brush: Brush; setBrush: (brush: Brush) => void; drawing: Drawing }) {
  return <div className="tools" aria-label="Zeichenwerkzeuge">
    {tools.map(tool => <IconButton key={tool.mode} icon={tool.icon} title={tool.label} active={brush.mode === tool.mode} onClick={() => setBrush({ ...brush, mode: tool.mode })}/>)}
    <IconButton icon={Undo2} title="Rückgängig" disabled={!drawing.canUndo} onClick={drawing.undo}/>
    <IconButton icon={Redo2} title="Wiederholen" disabled={!drawing.canRedo} onClick={drawing.redo}/>
    <IconButton icon={X} title="Zeichenelement löschen" disabled={!drawing.selected} onClick={() => { drawing.apply(drawing.shapes.filter(shape => shape.id !== drawing.selected)); drawing.select('') }}/>
    <Field label="Farbe"><input type="color" value={brush.color} onChange={e => setBrush({ ...brush, color: e.target.value })}/></Field>
    <Field label="Stärke"><input type="number" min={1} max={20} value={brush.width} onChange={e => setBrush({ ...brush, width: Math.min(20, Math.max(1, Number(e.target.value))) })}/></Field>
    <Field label="Deckkraft"><input type="range" min={0.1} max={1} step={0.1} value={brush.opacity} onChange={e => setBrush({ ...brush, opacity: +e.target.value })}/></Field>
    <label className="check"><input type="checkbox" checked={!!brush.fill} onChange={e => setBrush({ ...brush, fill: e.target.checked ? brush.color : undefined })}/>Füllung</label>
    {brush.fill && <input type="color" aria-label="Füllfarbe" value={brush.fill} onChange={e => setBrush({ ...brush, fill: e.target.value })}/>}
  </div>
}
const plane = 1000
const xy = (points: Point[]) => points.map(p => p.x * plane + ',' + p.y * plane).join(' ')
function geometry(shape: Shape) {
  const start = shape.points[0]
  const end = shape.points[shape.points.length - 1] ?? start
  const dx = (end.x - start.x) * plane, dy = (end.y - start.y) * plane
  const x = start.x * plane, y = start.y * plane, ex = end.x * plane, ey = end.y * plane
  const angle = Math.atan2(dy, dx)
  const head = Math.max(12, shape.width * 4)
  const arrow = [end, { x: (ex - head * Math.cos(angle - 0.48)) / plane, y: (ey - head * Math.sin(angle - 0.48)) / plane },
    { x: (ex - head * Math.cos(angle + 0.48)) / plane, y: (ey - head * Math.sin(angle + 0.48)) / plane }]
  return { x, y, ex, ey, dx, dy, arrow }
}
export function ShapeElement({ shape, selected }: { shape: Shape; selected?: boolean }) {
  if (!shape.points.length) return null
  const { x, y, ex, ey, dx, dy, arrow } = geometry(shape)
  const stroke = { stroke: selected ? '#0ea5e9' : shape.color, strokeWidth: shape.width, opacity: shape.opacity, fill: shape.fill ?? 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  return <g data-shape={shape.id}>
    {shape.tool === 'free' && <polyline {...stroke} fill="none" points={xy(shape.points)}/>}
    {shape.tool === 'rect' && <rect {...stroke} x={Math.min(x, ex)} y={Math.min(y, ey)} width={Math.abs(dx)} height={Math.abs(dy)}/>}
    {shape.tool === 'circle' && <ellipse {...stroke} cx={(x + ex) / 2} cy={(y + ey) / 2} rx={Math.abs(dx) / 2} ry={Math.abs(dy) / 2}/>}
    {(shape.tool === 'line' || shape.tool === 'arrow') && <line {...stroke} x1={x} y1={y} x2={ex} y2={ey}/>}
    {shape.tool === 'arrow' && <polygon {...stroke} fill={stroke.stroke} points={xy(arrow)}/>}
    {shape.tool === 'text' && <text x={x} y={y} fill={stroke.stroke} opacity={shape.opacity} fontSize={Math.max(14, shape.width * 6)}>{shape.text}</text>}
  </g>
}
export function drawShapes(ctx: CanvasRenderingContext2D, shapes: Shape[], width: number, height: number) {
  ctx.save()
  ctx.scale(width / plane, height / plane)
  for (const shape of shapes) {
    if (!shape.points.length) continue
    const { x, y, ex, ey, dx, dy, arrow } = geometry(shape)
    ctx.globalAlpha = shape.opacity; ctx.lineWidth = shape.width; ctx.lineCap = 'round'; ctx.lineJoin = 'round'
    ctx.strokeStyle = shape.color; ctx.fillStyle = shape.fill || shape.color
    ctx.beginPath()
    switch (shape.tool) {
      case 'free': ctx.moveTo(x, y); shape.points.forEach(point => ctx.lineTo(point.x * plane, point.y * plane)); break
      case 'rect': ctx.rect(Math.min(x, ex), Math.min(y, ey), Math.abs(dx), Math.abs(dy)); break
      case 'circle': ctx.ellipse((x + ex) / 2, (y + ey) / 2, Math.abs(dx) / 2, Math.abs(dy) / 2, 0, 0, 2 * Math.PI); break
      case 'line':
      case 'arrow': ctx.moveTo(x, y); ctx.lineTo(ex, ey); break
      case 'text': ctx.font = Math.max(14, shape.width * 6) + 'px sans-serif'; ctx.fillStyle = shape.color; ctx.fillText(shape.text ?? '', x, y); continue
    }
    if (shape.fill && (shape.tool === 'rect' || shape.tool === 'circle')) ctx.fill()
    ctx.stroke()
    if (shape.tool === 'arrow') {
      ctx.beginPath(); ctx.moveTo(ex, ey); arrow.slice(1).forEach(point => ctx.lineTo(point.x * plane, point.y * plane)); ctx.closePath()
      ctx.fillStyle = shape.color; ctx.fill(); ctx.stroke()
    }
  }
  ctx.restore()
}
export function DrawingSurface({ drawing, brush, children, inactive = false }: { drawing: Drawing; brush: Brush; children?: ReactNode; inactive?: boolean }) {
  const dialogs = useDialogs()
  const ref = useRef<SVGSVGElement>(null)
  const [preview, setPreview] = useState<Shape>()
  const drag = useRef<{ pointer: number; start: Point; original?: Shape; working: Shape }>()
  const position = (event: ReactPointerEvent) => {
    const box = ref.current!.getBoundingClientRect()
    return { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height }
  }
  return <svg ref={ref} className={'drawing-surface' + (inactive ? ' passive' : '')} viewBox="0 0 1000 1000" preserveAspectRatio="none"
    onPointerDown={event => {
      if (inactive || event.button !== 0 || drag.current) return
      event.stopPropagation()
      const start = position(event)
      if (brush.mode === 'text') {
        void dialogs.ask('Text im Plan oder Bild').then(text => { if (text) drawing.apply([...drawing.shapes, { id: uid(), tool: 'text', points: [start], text, color: brush.color, width: brush.width, opacity: brush.opacity }]) })
        return
      }
      const id = (event.target as Element).closest('[data-shape]')?.getAttribute('data-shape')
      const original = brush.mode === 'select' ? drawing.shapes.find(shape => shape.id === id) : undefined
      if (brush.mode === 'select') { drawing.select(original?.id ?? ''); if (!original) return }
      const working: Shape = original ?? { id: uid(), tool: brush.mode === 'select' ? 'free' : brush.mode, color: brush.color, width: brush.width, opacity: brush.opacity, fill: brush.fill, points: [start, start] }
      drag.current = { pointer: event.pointerId, start, original, working }
      event.currentTarget.setPointerCapture(event.pointerId)
      setPreview(working)
    }} onPointerMove={event => {
      const current = drag.current
      if (current?.pointer !== event.pointerId) return
      event.stopPropagation()
      const point = position(event)
      const points = current.original ? current.original.points.map(p => ({ x: p.x + point.x - current.start.x, y: p.y + point.y - current.start.y }))
        : current.working.tool === 'free' ? [...current.working.points, point] : [current.start, point]
      current.working = { ...current.working, points }
      setPreview(current.working)
    }} onPointerUp={event => {
      const current = drag.current
      if (current?.pointer !== event.pointerId) return
      event.stopPropagation()
      drawing.apply(current.original ? drawing.shapes.map(shape => shape.id === current.working.id ? current.working : shape) : [...drawing.shapes, current.working])
      drag.current = undefined; setPreview(undefined)
    }} onPointerCancel={() => { drag.current = undefined; setPreview(undefined) }}>
    {children}{drawing.shapes.filter(shape => shape.id !== preview?.id).map(shape => <ShapeElement key={shape.id} shape={shape} selected={drawing.selected === shape.id}/>)}
    {preview && <ShapeElement shape={preview}/>}
  </svg>
}
export const canvasBlob = (canvas: HTMLCanvasElement, type = 'image/png') => new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Bild konnte nicht erstellt werden.')), type, 0.92))
export async function loadImage(blob: Blob) {
  const url = URL.createObjectURL(blob)
  const image = new Image()
  try { image.src = url; await image.decode(); return image } finally { URL.revokeObjectURL(url) }
}
export async function annotatedImage(blob: Blob, shapes: Shape[]) {
  const image = await loadImage(blob)
  const canvas = document.createElement('canvas')
  const scale = Math.min(1, 2600 / Math.max(image.naturalWidth, image.naturalHeight))
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  drawShapes(ctx, shapes, canvas.width, canvas.height)
  return canvasBlob(canvas, 'image/jpeg')
}
