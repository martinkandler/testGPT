import { useState } from 'react'
import { FileText, Image as ImageIcon } from 'lucide-react'
import { allCategories, categories, db, docParts, readData, source, storedFile, today, uid, type Photo, type QDoc, type Shape } from './model'
import { annotatedImage, DrawingSurface, DrawingTools, initialBrush, useDrawing } from './drawing'
import { DocumentPreview } from './doc-preview'
import { download } from './io'
import { photoReport } from './reports'
import { Empty, Field, FileButton, Heading, Modal, Multi, Select, formAction, run, useBlob, useDialogs, type Context } from './ui'

function Thumb({ blob, alt }: { blob?: Blob; alt: string }) {
  const url = useBlob(blob)
  return url ? <img className="thumb" src={url} alt={alt} loading="lazy"/> : <div className="thumb placeholder"><ImageIcon size={28}/></div>
}
type Kind = 'photos' | 'docs'
async function removeMedia(projectId: string, ids: string[], kind: Kind) {
  await db.transaction('rw', db.tables, async () => {
    const data = await readData(projectId)
    const entries = [...data.entries, ...data.drafts.map(draft => draft.entry)]
    if (entries.some(entry => entry[kind].some(id => ids.includes(id)) || kind === 'photos' && entry.measure?.photos.some(photo => ids.includes(photo.photoId)))) {
      throw new Error('Mindestens eine Datei ist mit einer Leistung oder einem Entwurf verknüpft. Löse zuerst diese Zuordnung.')
    }
    await (kind === 'photos' ? db.photos : db.docs).bulkDelete(ids)
    await db.files.bulkDelete(data[kind].filter(item => ids.includes(item.id)).map(item => item.fileId))
  })
}
export async function insertPhoto(ctx: Context, file: File, partId = '', buildingId = '') {
  if (!file.type.startsWith('image/')) throw new Error('Bitte eine Bilddatei auswählen.')
  const stored = storedFile(ctx.project.id, file)
  const photo: Photo = { id: uid(), projectId: ctx.project.id, name: file.name.replace(/\.[^.]+$/, ''), description: '', date: today(),
    place: '', partId, buildingId, category: ctx.data.parts.find(part => part.id === partId)?.category ?? '', fileId: stored.id, shapes: [] }
  await db.transaction('rw', db.photos, db.files, db.parts, db.buildings, async () => {
    await validateAssignment(photo.projectId, photo.buildingId, photo.partId)
    await db.files.add(stored); await db.photos.add(photo)
  })
  return photo
}
async function validateAssignment(projectId: string, buildingId: string, partId: string) {
  if (buildingId && (await db.buildings.get(buildingId))?.projectId !== projectId) throw new Error('Bauwerk ist nicht verfügbar.')
  if (partId) {
    const part = await db.parts.get(partId)
    if (!part || part.projectId !== projectId || part.buildingId !== buildingId) throw new Error('Bauteil und Bauwerk passen nicht zusammen.')
  }
}
function Assign({ ctx, buildingId, partId, onChange }: { ctx: Context; buildingId: string; partId: string; onChange: (buildingId: string, partId: string) => void }) {
  return <div className="form-grid">
    <Select label="Bauwerk" value={buildingId} options={ctx.data.buildings} blank="Ohne Bauwerk" onChange={id => onChange(id, '')}/>
    <Select label="Bauteil" value={partId} options={ctx.data.parts.filter(item => !buildingId || item.buildingId === buildingId)} blank="Ohne Bauteil" onChange={id => onChange(ctx.data.parts.find(item => item.id === id)?.buildingId ?? buildingId, id)}/>
  </div>
}
export function Photos(ctx: Context) {
  const { data, project, location, go } = ctx
  const dialogs = useDialogs()
  const [search, setSearch] = useState('')
  const [building, setBuilding] = useState('')
  const [part, setPart] = useState('')
  const [category, setCategory] = useState('')
  const [from, setFrom] = useState('')
  const [until, setUntil] = useState('')
  const [annotation, setAnnotation] = useState('')
  const [sort, setSort] = useState('Datum')
  const [picked, setPicked] = useState<string[]>([])
  const [batch, setBatch] = useState(false)
  const [imports, setImports] = useState<File[]>([])
  const selected = data.photos.find(item => item.id === location.id)
  const label = (id: string, kind: 'parts' | 'buildings') => data[kind].find(item => item.id === id)?.name ?? ''
  const filtered = data.photos.filter(item => (!building || item.buildingId === building) && (!part || item.partId === part) && (!category || item.category === category) &&
    (!from || item.date >= from) && (!until || item.date <= until) && (!annotation || (annotation === 'Mit Annotation') === !!item.shapes.length) &&
    (item.name + ' ' + item.description + ' ' + item.place).toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => sort === 'Datum' ? b.date.localeCompare(a.date) : (
      sort === 'Name' ? a.name.localeCompare(b.name) : sort === 'Bauwerk' ? label(a.buildingId, 'buildings').localeCompare(label(b.buildingId, 'buildings'))
        : label(a.partId, 'parts').localeCompare(label(b.partId, 'parts'))))
  const selectedIds = filtered.filter(item => picked.includes(item.id)).map(item => item.id)
  return <><Heading title="Fotodokumentation" detail={data.photos.length + ' Fotos im Bauvorhaben'}
    actions={<><FileButton label="Fotos importieren" accept="image/*" multiple onFile={setImports}/><FileButton label="Kamera" accept="image/*" capture="environment" onFile={setImports}/>
    <button className="primary" onClick={() => void run(async () => {
      const photos = selectedIds.length ? filtered.filter(item => selectedIds.includes(item.id)) : filtered
      if (!photos.length) throw new Error('Im aktuellen Filter sind keine Fotos.')
      const title = await dialogs.ask('Titel des Fotoberichts', 'Fotobericht')
      if (title?.trim()) download(await photoReport(project, data, title.trim(), photos), 'Fotobericht.pdf')
    }, dialogs)}>Fotobericht erstellen</button></>}/>
    <div className="panel tools filters">
      <Field label="Fotos suchen"><input type="search" value={search} onChange={e => setSearch(e.target.value)}/></Field>
      <Select label="Bauwerk" value={building} blank="Alle" options={data.buildings} onChange={id => { setBuilding(id); setPart('') }}/>
      <Select label="Bauteil" value={part} blank="Alle" options={data.parts.filter(item => !building || item.buildingId === building)} onChange={setPart}/>
      <Select label="Kategorie" value={category} blank="Alle" options={allCategories(project, 'parts')} onChange={setCategory}/>
      <Field label="Aufgenommen ab"><input type="date" value={from} onChange={e => setFrom(e.target.value)}/></Field>
      <Field label="Bis"><input type="date" value={until} onChange={e => setUntil(e.target.value)}/></Field>
      <Select label="Annotation" value={annotation} blank="Alle" options={['Mit Annotation', 'Ohne Annotation']} onChange={setAnnotation}/>
      <Select label="Sortierung" value={sort} options={['Datum', 'Name', 'Bauwerk', 'Bauteil']} onChange={setSort}/>
    </div>
    {!!selectedIds.length && <div className="tools panel"><strong>{selectedIds.length} ausgewählt</strong><button onClick={() => setBatch(true)}>Stapelzuordnung</button>
      <button className="danger" onClick={() => void run(async () => { if (await dialogs.confirm(selectedIds.length + ' Fotos löschen?', 'Löschen')) { await removeMedia(project.id, selectedIds, 'photos'); setPicked([]) } }, dialogs)}>Auswahl löschen</button></div>}
    <div className="card-grid">{filtered.map(item => <article className="panel photo-card" key={item.id}>
      <button className="image-button" onClick={() => go('photos', item.id)} aria-label={item.name + ' öffnen'}><Thumb blob={source(data, item.fileId)?.blob} alt={item.name}/></button>
      <div className="photo-caption"><label className="check"><input type="checkbox" checked={picked.includes(item.id)} onChange={e => setPicked(e.target.checked ? [...picked, item.id] : picked.filter(id => id !== item.id))}/><strong>{item.name}</strong></label>
        <small>{item.date} · {label(item.partId, 'parts') || label(item.buildingId, 'buildings') || 'Ohne Zuordnung'}</small><button onClick={() => go('photos', item.id)}>Foto öffnen</button></div>
    </article>)}</div>{!filtered.length && <Empty/>}
    {(imports.length > 0 || batch) && <PhotoBatch ctx={ctx} files={imports} ids={batch ? selectedIds : []} close={() => { setBatch(false); setImports([]) }}/>}
    {selected && <PhotoEditor ctx={ctx} key={selected.id} item={selected} close={ctx.back}/>}
  </>
}
function PhotoBatch({ ctx, files, ids, close }: { ctx: Context; files: File[]; ids: string[]; close: () => void }) {
  const dialogs = useDialogs()
  const [building, setBuilding] = useState('')
  const [part, setPart] = useState('')
  const [category, setCategory] = useState('')
  const projectId = ctx.project.id
  return <Modal title={files.length ? 'Fotoimport' : 'Stapelzuordnung'} onClose={close}>
    {!!files.length && <ul>{files.map((file, i) => <li key={i}>{file.name}</li>)}</ul>}
    <form onSubmit={formAction(async () => {
      if (files.some(file => !file.type.startsWith('image/'))) throw new Error('Bitte nur Bilddateien wählen.')
      await db.transaction('rw', db.photos, db.files, db.parts, db.buildings, async () => {
        await validateAssignment(projectId, building, part)
        if (files.length) {
          const records = files.map(file => storedFile(projectId, file))
          await db.files.bulkAdd(records)
          await db.photos.bulkAdd(records.map(file => ({ id: uid(), projectId, name: file.name.replace(/\.[^.]+$/, ''), description: '', date: today(),
            place: '', buildingId: building, partId: part, category, fileId: file.id, shapes: [] })))
        } else {
          for (const id of ids) await db.photos.update(id, { buildingId: building, partId: part, category })
        }
      })
    }, dialogs, close)}>
      <Assign ctx={ctx} buildingId={building} partId={part} onChange={(buildingId, partId) => { setBuilding(buildingId); setPart(partId) }}/>
      <Select label="Kategorie" value={category} options={categories(ctx.project, 'parts')} blank="Ohne Kategorie" onChange={setCategory}/>
      <div className="actions"><button className="primary">{files.length ? 'Fotos speichern' : 'Zuordnung speichern'}</button></div>
    </form>
  </Modal>
}
function PhotoEditor({ ctx, item, close }: { ctx: Context; item: Photo; close: () => void }) {
  const [form, set] = useState(item)
  const [brush, setBrush] = useState(initialBrush)
  const [editImage, setEditImage] = useState(false)
  const dialogs = useDialogs()
  const file = source(ctx.data, item.fileId)
  const url = useBlob(file?.blob)
  const drawing = useDrawing(form.shapes, (shapes: Shape[]) => set(before => ({ ...before, shapes })))
  return <Modal title={item.name} onClose={close} wide>
    <div className="actions"><button className={editImage ? 'chosen' : ''} onClick={() => setEditImage(!editImage)}>{editImage ? 'Zeichenwerkzeuge schließen' : 'Annotieren'}</button>
      {file && <><button onClick={() => download(file.blob, file.name)}>Original herunterladen</button><button onClick={() => void run(async () => download(await annotatedImage(file.blob, form.shapes), 'Annotiert-' + form.name + '.jpg'), dialogs)}>Annotiertes Bild herunterladen</button></>}</div>
    {editImage && <DrawingTools brush={brush} setBrush={setBrush} drawing={drawing}/>}
    {url && <div className="photo-surface"><img src={url} alt={item.name}/><DrawingSurface drawing={drawing} brush={brush} inactive={!editImage}/></div>}
    <form onSubmit={formAction(async () => {
      await db.transaction('rw', db.photos, db.parts, db.buildings, async () => {
        await validateAssignment(form.projectId, form.buildingId, form.partId)
        const current = await db.photos.get(item.id)
        if (!current || JSON.stringify(current) !== JSON.stringify(item)) throw new Error('Das Foto wurde in einem anderen Fenster geändert.')
        await db.photos.put(form)
      })
    }, dialogs, close)}>
      <div className="form-grid"><Field label="Name"><input required value={form.name} onChange={e => set({ ...form, name: e.target.value })}/></Field>
      <Field label="Aufnahmedatum"><input type="date" value={form.date} onChange={e => set({ ...form, date: e.target.value })}/></Field>
      <Field label="Ort"><input value={form.place} onChange={e => set({ ...form, place: e.target.value })}/></Field>
      <Select label="Kategorie" value={form.category} options={categories(ctx.project, 'parts', form.category)} blank="Ohne Kategorie" onChange={category => set({ ...form, category })}/></div>
      <Assign ctx={ctx} buildingId={form.buildingId} partId={form.partId} onChange={(buildingId, partId) => set({ ...form, buildingId, partId })}/>
      <Field label="Beschreibung"><textarea value={form.description} onChange={e => set({ ...form, description: e.target.value })}/></Field>
      <div className="actions"><button className="danger" type="button" onClick={() => void run(async () => {
        if (await dialogs.confirm('Dieses Foto löschen?', 'Löschen')) { await removeMedia(form.projectId, [item.id], 'photos'); close() }
      }, dialogs)}>Löschen</button><button className="primary">Foto speichern</button></div>
    </form>
  </Modal>
}
export function Docs(ctx: Context) {
  const { project, data, location, go } = ctx
  const dialogs = useDialogs()
  const [search, setSearch] = useState('')
  const [type, setType] = useState('')
  const [part, setPart] = useState('')
  const [folder, setFolder] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [picked, setPicked] = useState<string[]>([])
  const [batch, setBatch] = useState(false)
  const selected = data.docs.find(item => item.id === location.id)
  const folderNodes = [...new Set(allCategories(project, 'docs').flatMap(path => path.split('/').map((_, i, segments) => segments.slice(0, i + 1).join('/'))))]
  const shown = data.docs.filter(item => (!type || item.type === type) && (!part || docParts(item).includes(part)) && (!folder || item.category === folder || item.category.startsWith(folder + '/')) &&
    (item.name + ' ' + item.type + ' ' + item.category).toLowerCase().includes(search.toLowerCase()))
  const ids = shown.filter(item => picked.includes(item.id)).map(item => item.id)
  return <><Heading title="Qualitätsnachweise" detail={data.docs.length + ' Originaldateien im Bauvorhaben'} actions={<FileButton label="Nachweise importieren" multiple onFile={setFiles}/>}/>
    <div className="tools panel"><Field label="Nachweise suchen"><input type="search" value={search} onChange={e => setSearch(e.target.value)}/></Field>
      <Select label="Dokumentart" value={type} options={project.docTypes.map(item => item.name)} blank="Alle" onChange={setType}/>
      <Select label="Bauteil" value={part} options={data.parts} blank="Alle" onChange={setPart}/>
      <Select label="Ablageordner" value={folder} options={folderNodes} blank="Alle Ordner" onChange={setFolder}/></div>
    <section className="panel list-panel">
      {!!ids.length && <div className="tools"><strong>{ids.length} ausgewählt</strong><button onClick={() => setBatch(true)}>Stapelbearbeitung</button>
        <button className="danger" onClick={() => void run(async () => { if (await dialogs.confirm(ids.length + ' Nachweise löschen?', 'Löschen')) { await removeMedia(project.id, ids, 'docs'); setPicked([]) } }, dialogs)}>Auswahl löschen</button></div>}
      {shown.map(item => <div className="list-row" key={item.id}><div>
        <label className="check"><input type="checkbox" checked={picked.includes(item.id)} onChange={e => setPicked(e.target.checked ? [...picked, item.id] : picked.filter(id => id !== item.id))}/><FileText size={17}/><strong>{item.name}</strong></label>
        <small>{item.type} · {item.category || 'Ohne Ordner'} · {docParts(item).map(id => data.parts.find(part => part.id === id)?.name).filter(Boolean).join(', ') || 'Ohne Zuordnung'}</small>
      </div><button onClick={() => go('docs', item.id)}>Vorschau / Bearbeiten</button></div>)}
      {!shown.length && <Empty/>}
    </section>
    {(selected || files.length > 0 || batch) && <DocEditor key={selected?.id ?? (batch ? 'batch' : 'new')} ctx={ctx} item={selected} files={files} ids={batch ? ids : []} close={() => {
      if (selected) ctx.back()
      setFiles([]); setBatch(false)
    }}/>}
  </>
}
function DocEditor({ ctx, item, files, ids, close }: { ctx: Context; item?: QDoc; files: File[]; ids: string[]; close: () => void }) {
  const { project, data } = ctx
  const dialogs = useDialogs()
  const [name, setName] = useState(item?.name ?? files[0]?.name ?? '')
  const [type, setType] = useState(item?.type ?? (ids.length ? '' : project.docTypes.find(type => !type.archived)?.name ?? ''))
  const [category, setCategory] = useState(item?.category ?? '')
  const [partIds, setPartIds] = useState(item ? docParts(item) : [])
  const [replaceLinks, setReplaceLinks] = useState(false)
  const original = source(data, item?.fileId ?? '')
  const url = useBlob(original?.blob)
  const sampleUrl = useBlob(files[0])
  const preview = original?.blob ?? files[0]
  const previewUrl = url || sampleUrl
  const selectedTypes = [...new Set(project.docTypes.filter(row => !row.archived || row.name === type).map(row => row.name).concat(type ? [type] : []))]
  return <Modal title={item ? item.name : files.length ? 'Importvorschau Qualitätsnachweise' : 'Stapelbearbeitung'} onClose={close} wide>
    {files.length > 1 && <ul>{files.map((file, i) => <li key={i}>{file.name}</li>)}</ul>}
    {previewUrl && (/\.pdf$/i.test(original?.name ?? files[0]?.name ?? '') || preview?.type === 'application/pdf'
      ? <DocumentPreview blob={preview!}/>
      : preview?.type.startsWith('image/') && !/svg/i.test(preview.type) ? <img className="preview" src={previewUrl} alt="Originalvorschau"/> : <p>Vorschau für dieses Dateiformat nicht verfügbar.</p>)}
    {original && <button onClick={() => download(original.blob, original.name)}>Original herunterladen</button>}
    <form onSubmit={formAction(async () => {
      await db.transaction('rw', db.docs, db.files, db.parts, async () => {
        if ((await db.parts.bulkGet(partIds)).some(part => part?.projectId !== project.id)) throw new Error('Mindestens ein Bauteil ist nicht verfügbar.')
        if (item) {
          const current = await db.docs.get(item.id)
          if (!current || JSON.stringify(current) !== JSON.stringify(item)) throw new Error('Der Nachweis wurde in einem anderen Fenster geändert.')
          await db.docs.put({ ...item, name, type, category, partIds, partId: undefined })
        } else if (files.length) {
          const originals = files.map(file => storedFile(project.id, file))
          await db.files.bulkAdd(originals)
          await db.docs.bulkAdd(originals.map(file => ({ id: uid(), projectId: project.id, fileId: file.id, name: originals.length === 1 ? name : file.name, type, category, partIds, date: today() })))
        } else {
          for (const id of ids) await db.docs.update(id, {
            ...(type ? { type } : {}), ...(category ? { category: category === '-' ? '' : category } : {}),
            ...(replaceLinks ? { partIds, partId: undefined } : {}),
          })
        }
      })
    }, dialogs, close)}>
      {ids.length === 0 && files.length < 2 && <Field label="Bezeichnung"><input required value={name} onChange={e => setName(e.target.value)}/></Field>}
      <div className="form-grid">
        <Select label="Dokumentart" value={type} options={selectedTypes} blank={ids.length ? 'Unverändert' : 'Ohne Dokumentart'} onChange={setType}/>
        <Select label="Ablagekategorie" value={category} options={[...(ids.length ? [{ id: '-', name: 'Ordner entfernen' }] : []), ...categories(project, 'docs', category)]} blank={ids.length ? 'Unverändert' : 'Ohne Kategorie'} onChange={setCategory}/>
      </div>
      {!!ids.length && <label className="check"><input type="checkbox" checked={replaceLinks} onChange={e => setReplaceLinks(e.target.checked)}/>Bauteilzuordnungen ersetzen</label>}
      {(!ids.length || replaceLinks) && <Multi title="Bauteile zuordnen" options={data.parts} values={partIds} onChange={setPartIds}/>}
      <div className="actions">{item && <button className="danger" type="button" onClick={() => void run(async () => {
        if (await dialogs.confirm('Diesen Qualitätsnachweis löschen?', 'Löschen')) { await removeMedia(project.id, [item.id], 'docs'); close() }
      }, dialogs)}>Löschen</button>}<button className="primary">{files.length ? 'Import bestätigen' : 'Nachweise speichern'}</button></div>
    </form>
  </Modal>
}
