import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, Plus } from 'lucide-react'
import { categories, db, newEntry, number, readData, saveDraft, commitEntry, discardDraft, source, today, uid, type Draft, type Entry, type Lv, type Measure, type SketchPhoto, type Slip } from './model'
import { importPreview, replaceLv } from './lv'
import { billingData, billingReport, billingZip, measurePdf, reviewEntries } from './reports'
import { download, jsonFile } from './io'
import { DrawingSurface, DrawingTools, initialBrush, loadImage, useDrawing } from './drawing'
import { insertPhoto } from './media'
import { lastPlan } from './viewer'
import { Empty, Field, FileButton, Heading, Modal, Multi, Select, formAction, run, useBlob, useDialogs, type Context } from './ui'

const mainContract = 'Hauptvertrag'
const contractList = (rows: Lv[]) => [...new Set([mainContract, ...rows.map(row => row.contract)])]
function LvTree({ rows, query, choose, active }: { rows: Lv[]; query: string; choose?: (item: Lv) => void; active?: string }) {
  const [expanded, setExpanded] = useState<string[]>([])
  const queryText = query.trim().toLowerCase()
  const matches = (row: Lv) => (row.oz + ' ' + row.name + ' ' + row.long).toLowerCase().includes(queryText)
  const ordered = [...rows].sort((a, b) => a.order - b.order)
  const titles = new Set(ordered.filter(item => item.kind !== 'item').map(item => item.oz))
  const children = new Map<string, Lv[]>()
  for (const row of ordered) {
    const parent = titles.has(row.parent) ? row.parent : ''
    children.set(parent, [...(children.get(parent) ?? []), row])
  }
  const contains = (row: Lv): boolean => matches(row) || (children.get(row.oz) ?? []).some(contains)
  function branch(parent = '', depth = 0, inherited = false) {
    return (children.get(parent) ?? []).filter(row => !queryText || inherited || contains(row)).map(row => {
      const open = !!queryText || expanded.includes(row.id)
      return <div key={row.id}>
        <div className={'lv-row' + (row.kind === 'item' ? '' : ' lv-title')} style={{ paddingInlineStart: 10 + Math.min(depth, 7) * 17 }}>
          {row.kind !== 'item' ? <button type="button" className="tree-toggle" onClick={() => setExpanded(open ? expanded.filter(id => id !== row.id) : [...expanded, row.id])} aria-expanded={open}>
            {open ? <ChevronDown size={16}/> : <ChevronRight size={16}/>} <strong>{row.oz} · {row.name}</strong></button>
            : <><div><strong>{row.oz} · {row.name}</strong>{row.long && <small>{row.long}</small>}{row.archived && <small>Archivierte Position</small>}</div>
              {choose ? <button type="button" className={active === row.id ? 'chosen' : ''} onClick={() => choose(row)}>{active === row.id ? 'Ausgewählt' : 'Wählen'}</button>
                : <div className="lv-number"><span>{number(row.quantity)} {row.unit}</span><small>{number(row.price)} € EP</small></div>}</>}
        </div>
        {row.kind !== 'item' && open && branch(row.oz, depth + 1, inherited || !!queryText && matches(row))}
      </div>
    })
  }
  const content = branch()
  return content.length ? <div className="tree">{content}</div> : <Empty text="Keine passenden LV-Zeilen."/>
}
export function LvArea(ctx: Context) {
  const { project, data } = ctx
  const dialogs = useDialogs()
  const [contract, setContract] = useState(mainContract)
  const [query, setQuery] = useState('')
  const [candidate, setCandidate] = useState<{ file: File; contract: string; result: Awaited<ReturnType<typeof importPreview>> }>()
  const rows = data.lv.filter(row => row.contract === contract)
  const handleFile = ([file]: File[]) => void run(async () => setCandidate({ file, contract, result: await importPreview(file) }), dialogs)
  return <><Heading title="Leistungsverzeichnis" detail={rows.filter(row => row.kind === 'item' && !row.archived).length + ' aktive Positionen'}
    actions={<><FileButton label="LV importieren / ersetzen" accept=".csv,.xlsx,.xml,.x81,.x83,.x84,.ribx81" onFile={handleFile}/><button className="primary" onClick={() => void run(async () => {
      const name = (await dialogs.ask('Bezeichnung des Nachtrags'))?.trim()
      if (name) setContract(name)
    }, dialogs)}>Nachtrag anlegen</button></>}/>
    <div className="tools panel"><Select label="Vertrag" value={contract} options={[...new Set([...contractList(data.lv), contract])]} onChange={value => { setContract(value); setQuery('') }}/>
      <Field label="OZ oder Text suchen"><input type="search" value={query} onChange={e => setQuery(e.target.value)}/></Field></div>
    <section className="panel list-panel"><LvTree key={contract} rows={rows} query={query}/></section>
    {candidate && <Modal title="LV-Importvorschau" wide onClose={() => setCandidate(undefined)}>
      <p>{candidate.file.name} · {candidate.result.rows.length} Zeilen · {candidate.contract}</p>
      {candidate.result.warnings.length > 0 && <ul className="warning">{candidate.result.warnings.map(message => <li key={message}>{message}</li>)}</ul>}
      <div className="table-scroll import-preview"><table><thead><tr>{['OZ', 'Typ', 'Kurztext', 'Menge', 'Einheit', 'EP'].map(header => <th key={header}>{header}</th>)}</tr></thead><tbody>
        {candidate.result.rows.map(row => <tr key={row.oz}><td>{row.oz}</td><td>{{ title: 'Titel', subtitle: 'Untertitel', item: 'Position' }[row.kind]}</td><td>{row.name}</td>
          <td>{row.kind === 'item' && number(row.quantity)}</td><td>{row.unit}</td><td>{row.kind === 'item' && number(row.price) + ' €'}</td></tr>)}</tbody></table></div>
      <p>Vorhandene Zeilen dieses Vertrags werden ersetzt. Zugeordnete Positionen werden anhand ihrer OZ wiedererkannt.</p>
      <div className="actions"><button onClick={() => setCandidate(undefined)}>Abbrechen</button><button className="primary" onClick={() => void run(() => replaceLv(project.id, candidate.contract, candidate.file.name, candidate.result.rows), dialogs, () => setCandidate(undefined))}>Import bestätigen</button></div>
    </Modal>}
  </>
}
export function Billing(ctx: Context) {
  const { data, project, location, go, openEntry } = ctx
  const dialogs = useDialogs()
  const slip = data.slips.find(item => item.id === location.id) ?? data.slips[0]
  const [editing, setEditing] = useState<Slip>()
  const [review, setReview] = useState(false)
  const [override, setOverride] = useState(false)
  const [exporting, setExporting] = useState(false)
  const rows = slip ? reviewEntries(data, slip.id) : []
  const blocked = rows.some(row => row.blocks.length)
  const warned = rows.some(row => row.warnings.length)
  async function exportSlip(format: string) {
    if (!slip) return
    setExporting(true)
    try {
      await run(async () => {
        const fresh = await db.transaction('r', db.tables, () => readData(project.id))
        const sheet = fresh.slips.find(item => item.id === slip.id)
        const checked = reviewEntries(fresh, slip.id)
        if (!sheet || !checked.length || checked.some(row => row.blocks.length) ||
            checked.some(row => row.warnings.length) && !override) throw new Error('Die Prüfansicht enthält offene Punkte.')
        if (format === 'JSON') jsonFile(billingData(project, fresh, sheet, checked), 'Abrechnungsdaten.json')
        else if (format === 'PDF') download(await billingReport(project, fresh, sheet, checked), 'Abrechnungszuarbeit.pdf')
        else download(await billingZip(project, fresh, sheet, checked), 'Abrechnungszuarbeit.zip')
      }, dialogs)
    } finally { setExporting(false) }
  }
  return <><Heading title="Abrechnung" detail="Abrechnungszettel, Leistungen und Feldaufmaße"
    actions={<button className="primary" onClick={() => setEditing({ id: uid(), projectId: project.id, name: '', start: today(), end: today(), status: 'Entwurf' })}><Plus size={16}/>Abrechnungszettel anlegen</button>}/>
    {slip ? <><div className="panel tools"><Select label="Abrechnungszettel" value={slip.id} options={data.slips} onChange={id => go('billing', id)}/>
      <button onClick={() => setEditing(slip)}>Zettel bearbeiten</button>
      <button onClick={() => { setOverride(false); setReview(true) }}>Ausgabe prüfen</button>
      <button className="primary" onClick={() => openEntry({ slipId: slip.id })}><Plus size={16}/>Leistung erfassen</button></div>
      <section className="panel list-panel"><h2>{slip.name}</h2><p>{slip.start} bis {slip.end} · {slip.status}</p>
        {rows.map(({ entry, oz, unit }) => <div className="list-row" key={entry.id}><div>
          <strong>{oz} · {entry.description || data.lv.find(row => row.id === entry.lvId)?.name}</strong>
          <small>{entry.quantity || 'Menge offen'} {unit} · {entry.date} {entry.measure && ' · Feldaufmaß ' + entry.measure.no}</small></div>
          <div className="actions"><button onClick={() => openEntry({ entryId: entry.id })}>Bearbeiten</button>
            <button onClick={() => openEntry({ entryId: entry.id, copy: true })}>Duplizieren</button>
            {entry.measure && <button onClick={() => void run(async () => download(await measurePdf(project, data, entry), 'Feldaufmaß-' + entry.measure?.no + '.pdf'), dialogs)}>Feldaufmaß als PDF</button>}
            <button className="danger" onClick={() => void run(async () => {
              if (!await dialogs.confirm('Gespeicherte Leistung und zugehörigen Entwurf löschen? Die Feldaufmaßnummer bleibt vergeben.', 'Leistung löschen')) return
              await db.transaction('rw', db.entries, db.drafts, async () => { await db.entries.delete(entry.id); await db.drafts.delete(entry.id) })
            }, dialogs)}>Löschen</button>
          </div></div>)}
        {!rows.length && <Empty text="Auf diesem Zettel sind noch keine gespeicherten Leistungen."/>}
      </section></> : <Empty text="Lege einen Abrechnungszettel an, um Leistungen zu erfassen."/>}
    {editing && <Modal title="Abrechnungszettel bearbeiten" onClose={() => setEditing(undefined)}>
      <form onSubmit={formAction(async () => {
        if (!editing.name.trim()) throw new Error('Bitte eine Bezeichnung eingeben.')
        if (editing.start && editing.end && editing.end < editing.start) throw new Error('Das Enddatum liegt vor dem Beginn.')
        await db.slips.put({ ...editing, name: editing.name.trim() })
      }, dialogs, () => { go('billing', editing.id); setEditing(undefined) })}>
        <Field label="Bezeichnung"><input required value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })}/></Field>
        <div className="form-grid"><Field label="Zeitraum von"><input type="date" value={editing.start} onChange={e => setEditing({ ...editing, start: e.target.value })}/></Field>
          <Field label="bis"><input type="date" value={editing.end} onChange={e => setEditing({ ...editing, end: e.target.value })}/></Field></div>
        <Select label="Status" value={editing.status} options={['Entwurf', 'Übergeben', 'Abgeschlossen']} onChange={status => setEditing({ ...editing, status: status as Slip['status'] })}/>
        <div className="actions"><button className="primary">Zettel speichern</button></div>
      </form>
    </Modal>}
    {review && slip && <Modal title="Abrechnungsausgabe prüfen" onClose={() => setReview(false)} wide>
      <p>{slip.name} · {rows.length} gespeicherte Leistungen</p>
      <div className="table-scroll"><table><thead><tr>{['OZ', 'Menge', 'Einheit', 'Feldaufmaß', 'Anlagen / Hinweise', 'Aktion'].map(c => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>{rows.map(row => <tr key={row.entry.id}><td>{row.oz}</td><td>{row.entry.quantity || '–'}</td><td>{row.unit}</td><td>{row.entry.measure?.no ?? '–'}</td>
          <td>{row.assets.map((item, index) => <small key={index}>{item.kind} · {item.label}{!item.file?.blob.size && ' (fehlt)'}</small>)}
            {row.blocks.map(message => <small className="error" key={message}>{message}</small>)}{row.warnings.map(message => <small className="warning" key={message}>{message}</small>)}</td>
          <td><button onClick={() => { setReview(false); openEntry({ entryId: row.entry.id }) }}>Bearbeiten</button></td></tr>)}</tbody></table></div>
      {blocked && <p className="error">Fehlende LV-Positionen und Anlagen müssen vor der Ausgabe korrigiert werden.</p>}
      {warned && !blocked && <label className="check"><input type="checkbox" checked={override} onChange={e => setOverride(e.target.checked)}/>Mengenhinweise bestätigen und mit offenen Mengen exportieren</label>}
      <div className="actions">{['PDF', 'ZIP', 'JSON'].map(format => <button key={format} disabled={!rows.length || blocked || warned && !override || exporting} onClick={() => void exportSlip(format)}>{format} exportieren</button>)}</div>
    </Modal>}
  </>
}
export type EntryOptions = { partId?: string; entryId?: string; slipId?: string; copy?: boolean }
export function prepareEntry(ctx: Context, options: EntryOptions): { entry: Entry; draft?: Draft } {
  const { data, project } = ctx
  const saved = data.entries.find(entry => entry.id === options.entryId)
  if (saved && options.copy) {
    const { id, revision, ...rest } = saved
    void id; void revision
    return { entry: newEntry(project.id, { ...rest, quantity: '', measure: saved.measure && { ...saved.measure, no: undefined } }) }
  }
  const draft = data.drafts.find(row => row.id === options.entryId)
  if (draft) return { entry: draft.entry, draft }
  if (saved) return { entry: saved }
  const part = data.parts.find(row => row.id === options.partId)
  const planId = part ? lastPlan(project.id) ?? data.plans.find(plan => plan.partIds.includes(part.id))?.id : undefined
  return { entry: newEntry(project.id, { partId: part?.id ?? '', buildingId: part?.buildingId ?? '', plans: planId && data.plans.some(plan => plan.id === planId) ? [planId] : [],
    slipId: options.slipId ?? data.slips[0]?.id ?? '' }) }
}
export function EntryEditor({ ctx, options, close }: { ctx: Context; options: EntryOptions; close: () => void }) {
  const { data, project } = ctx
  const [initial] = useState(() => prepareEntry(ctx, options))
  const [entry, setEntry] = useState(initial.entry)
  const [status, setStatus] = useState(initial.draft ? 'Lokal gesichert' : 'Noch keine Änderungen')
  const [conflict, setConflict] = useState(false)
  const failure = useRef<unknown>()
  const [chooser, setChooser] = useState(false)
  const [contract, setContract] = useState(mainContract)
  const [query, setQuery] = useState('')
  const [large, setLarge] = useState(false)
  const [busy, setBusy] = useState(false)
  const draftRevision = useRef(initial.draft?.revision ?? 0)
  const latest = useRef(initial.entry)
  const dirty = useRef(false)
  const timer = useRef<number>()
  const waiting = useRef(Promise.resolve())
  const dialogs = useDialogs()
  function flush() {
    window.clearTimeout(timer.current)
    if (!dirty.current) return waiting.current
    const snapshot = latest.current
    dirty.current = false
    waiting.current = waiting.current.then(async () => {
      if (failure.current) return
      try {
        draftRevision.current = await saveDraft(snapshot, draftRevision.current)
        if (latest.current === snapshot) setStatus('Lokal gesichert')
      } catch (error) {
        failure.current = error
        setConflict(true); setStatus(error instanceof Error ? error.message : 'Lokale Sicherung fehlgeschlagen.')
      }
    })
    return waiting.current
  }
  function update(patch: Partial<Entry>) {
    latest.current = { ...latest.current, ...patch }
    setEntry(latest.current)
    dirty.current = true
    if (!failure.current) setStatus('Wird lokal gesichert …')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => { void flush() }, 230)
  }
  useEffect(() => {
    const persist = () => { if (document.visibilityState === 'hidden') void flush() }
    document.addEventListener('visibilitychange', persist)
    return () => { document.removeEventListener('visibilitychange', persist); window.clearTimeout(timer.current) }
  }, [])
  const item = data.lv.find(row => row.id === entry.lvId)
  const part = data.parts.find(row => row.id === entry.partId)
  const linkedOptions = (options: { id: string; name: string }[], selected: string[]) =>
    [...options, ...selected.filter(id => !options.some(option => option.id === id)).map(id => ({ id, name: 'Fehlende Anlage · ' + id }))]
  const linked = (key: 'plans' | 'photos' | 'docs', title: string) => <Multi title={title} options={linkedOptions(data[key], entry[key])} values={entry[key]} onChange={ids => update({ [key]: ids })}/>
  const measure = entry.measure
  function persistAndClose() {
    if (busy) return
    void run(async () => {
      await flush()
      if (failure.current) throw failure.current
      close()
    }, dialogs)
  }
  const changeMeasure = (measure: Measure) => update({ measure })
  return <Modal title={options.copy ? 'Leistung duplizieren' : 'Leistung erfassen'} onClose={persistAndClose} wide>
    <p className={'draft-status ' + (conflict ? 'error' : '')} role="status">{status}</p>
    <form onSubmit={event => {
      event.preventDefault()
      if (busy) return
      setBusy(true)
      void run(async () => {
        await flush()
        if (failure.current) throw failure.current
        await commitEntry(latest.current, draftRevision.current)
      }, dialogs, close).finally(() => setBusy(false))
    }}>
      <div className="form-grid">
        <Select label="Abrechnungszettel" value={entry.slipId} options={data.slips} blank="Bitte wählen" onChange={slipId => update({ slipId })}/>
        <Field label="LV-Position"><button type="button" onClick={() => { setContract(item?.contract ?? mainContract); setQuery(''); setChooser(true) }}>{item ? item.oz + ' · ' + item.name : 'LV-Position auswählen'}</button></Field>
        <Select label="Bauwerk" value={entry.buildingId} blank="Ohne Bauwerk" options={data.buildings} onChange={buildingId => update({ buildingId, partId: '' })}/>
        <Select label="Bauteil" value={entry.partId} blank="Ohne Bauteil" options={data.parts.filter(item => !entry.buildingId || item.buildingId === entry.buildingId)} onChange={partId => {
          const selected = data.parts.find(item => item.id === partId)
          update({ partId, buildingId: selected?.buildingId ?? entry.buildingId })
        }}/>
        <Field label="Datum"><input type="date" value={entry.date} onChange={e => update({ date: e.target.value })}/></Field>
        <Field label={options.copy ? 'Neue Zuwachsmenge' : 'Zuwachsmenge'}><input inputMode="decimal" value={entry.quantity} onChange={e => update({ quantity: e.target.value })}/></Field>
        <Field label="LV-Einheit"><input readOnly value={item?.unit ?? entry.unit}/></Field>
        <Select label="Status" value={entry.status} options={['Erfasst', 'Geprüft', 'Übergeben']} onChange={status => update({ status })}/>
        <Field label="Erläuterung"><textarea value={entry.description} onChange={e => update({ description: e.target.value })}/></Field>
        <Field label="Mengengrundlage"><textarea value={entry.basis} onChange={e => update({ basis: e.target.value })}/></Field>
      </div>
      <Field label="Notizen"><textarea value={entry.notes} onChange={e => update({ notes: e.target.value })}/></Field>
      <div className="asset-grid">{linked('plans', 'Pläne verknüpfen')}{linked('photos', 'Fotos verknüpfen')}{linked('docs', 'Nachweise verknüpfen')}</div>
      <FileButton label="Foto zur Fotodokumentation hinzufügen" accept="image/*" onFile={([file]) => void run(async () => {
        const selected = latest.current
        const photo = await insertPhoto(ctx, file, selected.partId, selected.buildingId)
        update({ photos: [...latest.current.photos, photo.id] })
      }, dialogs)}/>
      <section className="measure">
        <label className="check"><input type="checkbox" checked={!!measure} onChange={e => {
          if (e.target.checked) update({ measure: { trade: part?.category ?? '', dimensions: '', calculation: '', photos: [], shapes: [] } })
          else void dialogs.confirm('Feldaufmaß aus dieser Fassung entfernen?').then(ok => { if (ok) update({ measure: undefined }) })
        }}/>Feldaufmaß erfassen</label>
        {measure && <><p>{measure.no ? 'Feldaufmaß Nr. ' + measure.no : 'Die Nummer wird beim Speichern der Leistung vergeben.'}</p>
          <Select label="Gewerk" value={measure.trade} blank="Bitte wählen" options={categories(project, 'parts', measure.trade)} onChange={trade => changeMeasure({ ...measure, trade })}/>
          <div className="form-grid">
            <Field label="Maße"><textarea value={measure.dimensions} onChange={e => changeMeasure({ ...measure, dimensions: e.target.value })}/></Field>
            <Field label="Berechnung"><textarea value={measure.calculation} onChange={e => changeMeasure({ ...measure, calculation: e.target.value })}/></Field>
          </div>
          <div className="actions"><button type="button" onClick={() => setLarge(true)}>Skizze vergrößern</button>
            {measure.no && <button type="button" onClick={() => void run(async () => {
              const stored = await db.entries.get(entry.id)
              if (stored) download(await measurePdf(project, data, stored), 'Feldaufmaß-' + stored.measure?.no + '.pdf')
            }, dialogs)}>Gespeichertes Feldaufmaß als PDF</button>}</div>
          {!large && <Sketch ctx={ctx} measure={measure} onChange={changeMeasure}/>}
        </>}
      </section>
      <div className="actions">
        {conflict && <button type="button" onClick={close}>Editor schließen</button>}
        <button type="button" disabled={busy || conflict} onClick={persistAndClose}>Später weiterbearbeiten</button>
        <button className="danger" type="button" disabled={busy || conflict} onClick={() => void run(async () => {
          if (!await dialogs.confirm('Lokalen Entwurf verwerfen?', 'Entwurf verwerfen')) return
          await flush()
          await discardDraft(entry.id, draftRevision.current); close()
        }, dialogs)}>Entwurf verwerfen</button>
        <button className="primary" disabled={busy || conflict}>Leistung speichern</button>
      </div>
    </form>
    {chooser && <Modal title="LV-Position wählen" onClose={() => setChooser(false)} wide>
      <div className="tools"><Select label="Vertrag" value={contract} options={contractList(data.lv)} onChange={setContract}/>
        <Field label="Position suchen"><input type="search" value={query} onChange={e => setQuery(e.target.value)}/></Field></div>
      {contractList(data.lv).filter(key => query.trim() || key === contract).map(key => <section key={key} className="list-panel">
        {!!query.trim() && <h3>{key}</h3>}<LvTree rows={data.lv.filter(row => row.contract === key && (!row.archived || row.id === entry.lvId))} query={query} active={entry.lvId} choose={item => { update({ lvId: item.id, unit: item.unit }); setChooser(false) }}/>
      </section>)}
    </Modal>}
    {large && measure && <Modal title="Feldaufmaß-Skizze" onClose={() => setLarge(false)} wide><Sketch ctx={ctx} measure={measure} onChange={changeMeasure}/></Modal>}
  </Modal>
}
function Sketch({ ctx, measure, onChange }: { ctx: Context; measure: Measure; onChange: (measure: Measure) => void }) {
  const [brush, setBrush] = useState(initialBrush)
  const [photo, setPhoto] = useState('')
  const [selected, setSelected] = useState('')
  const dialogs = useDialogs()
  const latest = useRef(measure)
  latest.current = measure
  const drawing = useDrawing(measure.shapes, shapes => onChange({ ...latest.current, shapes }))
  const active = measure.photos.find(item => item.id === selected)
  function editPhoto(edited: SketchPhoto) {
    onChange({ ...latest.current, photos: latest.current.photos.map(item => item.id === edited.id ? edited : item) })
  }
  return <>
    <DrawingTools brush={brush} setBrush={setBrush} drawing={drawing}/>
    <div className="tools">
      <Select label="Skizzenfoto" value={photo} options={ctx.data.photos} blank="Foto auswählen" onChange={setPhoto}/>
      <button type="button" disabled={!photo} onClick={() => void run(async () => {
        const original = source(ctx.data, ctx.data.photos.find(row => row.id === photo)?.fileId ?? '')
        if (!original) throw new Error('Das Foto fehlt.')
        const image = await loadImage(original.blob)
        const sketchRatio = 1200 / 760
        const ratio = image.naturalWidth / image.naturalHeight / sketchRatio
        const width = Math.min(0.42, 0.42 * ratio)
        const item = { id: uid(), photoId: photo, x: 0.06, y: 0.08, width, height: width / ratio }
        onChange({ ...latest.current, photos: [...latest.current.photos, item] })
        setSelected(item.id); setBrush({ ...brush, mode: 'select' })
      }, dialogs)}>Foto in Skizze einfügen</button>
      {!!measure.photos.length && <Select label="Eingefügtes Foto" value={selected} blank="Auswählen" options={measure.photos.map((item, index) => ({ id: item.id, name: (ctx.data.photos.find(photo => photo.id === item.photoId)?.name ?? 'Fehlendes Foto') + ' · ' + (index + 1) }))} onChange={setSelected}/>}
      {active && <><Field label="Bildgröße"><input type="range" min="0.05" max={Math.max(active.width, Math.min(0.95 - active.x, (0.95 - active.y) * active.width / active.height))} step="0.01" value={active.width} onChange={e => editPhoto({ ...active, width: +e.target.value, height: active.height * +e.target.value / active.width })}/></Field>
        <button type="button" onClick={() => { onChange({ ...latest.current, photos: measure.photos.filter(item => item.id !== selected) }); setSelected('') }}>Skizzenfoto entfernen</button></>}
    </div>
    <div className="sketch-board" aria-label="Feldaufmaß-Zeichenfläche">
      <DrawingSurface brush={brush} drawing={drawing}>{measure.photos.map(item => <SketchPicture key={item.id} item={item} blob={source(ctx.data, ctx.data.photos.find(photo => photo.id === item.photoId)?.fileId ?? '')?.blob}
        active={selected === item.id} selectable={brush.mode === 'select'} onSelect={() => setSelected(item.id)} edit={editPhoto}/>)}</DrawingSurface>
    </div>
  </>
}
function SketchPicture({ item, blob, active, selectable, onSelect, edit }: { item: SketchPhoto; blob?: Blob; active: boolean; selectable: boolean; onSelect: () => void; edit: (item: SketchPhoto) => void }) {
  const url = useBlob(blob)
  const drag = useRef<{ clientX: number; clientY: number; start: SketchPhoto }>()
  if (!url) return null
  return <>
    <image href={url} x={item.x * 1000} y={item.y * 1000} width={item.width * 1000} height={item.height * 1000} preserveAspectRatio="none"
      style={{ touchAction: 'none', pointerEvents: selectable ? 'auto' : 'none', cursor: selectable ? 'move' : undefined }}
      onPointerDown={e => { if (!selectable || e.button !== 0) return; e.stopPropagation(); onSelect(); drag.current = { clientX: e.clientX, clientY: e.clientY, start: item }; e.currentTarget.setPointerCapture(e.pointerId) }}
      onPointerMove={e => {
        if (!drag.current) return
        e.stopPropagation()
        const { clientX, clientY, start } = drag.current
        const box = e.currentTarget.ownerSVGElement!.getBoundingClientRect()
        edit({ ...start, x: Math.max(0, Math.min(1 - start.width, start.x + (e.clientX - clientX) / box.width)), y: Math.max(0, Math.min(1 - start.height, start.y + (e.clientY - clientY) / box.height)) })
      }} onPointerUp={e => { e.stopPropagation(); drag.current = undefined }} onPointerCancel={() => { drag.current = undefined }}/>
    {active && <rect x={item.x * 1000} y={item.y * 1000} width={item.width * 1000} height={item.height * 1000} fill="none" stroke="#38bdf8" strokeWidth="4" pointerEvents="none"/>}
  </>
}
