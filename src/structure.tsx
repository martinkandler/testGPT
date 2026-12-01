import { useState } from 'react'
import { ArrowUpRight, Layers3, Plus } from 'lucide-react'
import { activeRevision, allCategories, categories, db, docParts, groups, hasEvidence, planTypes, projectFields, readData, storedFile, today, uid, type Building, type Part, type Plan, type Project, type Revision } from './model'
import { loadImage } from './drawing'
import { csvFile, download } from './io'
import { checklistCsv, completeReport } from './reports'
import { Empty, Field, FileButton, Heading, Modal, Multi, Select, formAction, run, useDialogs, type Context } from './ui'

export function ProjectEditor({ item, onClose, onSave }: { item: Project; onClose: () => void; onSave: (id: string) => void }) {
  const [project, setProject] = useState(item)
  const dialogs = useDialogs()
  return <Modal title={item.name ? 'Bauvorhaben bearbeiten' : 'Neues Bauvorhaben'} onClose={onClose} wide>
    <form onSubmit={formAction(async () => {
      if (!project.name.trim()) throw new Error('Bitte eine Bezeichnung eingeben.')
      await db.transaction('rw', db.projects, async () => {
        const current = await db.projects.get(project.id)
        const fields = Object.fromEntries(Object.keys(projectFields).map(key => [key, project[key as keyof typeof projectFields].trim()]))
        await db.projects.put({ ...project, ...current, ...fields })
      })
    }, dialogs, () => onSave(project.id))}>
      <div className="form-grid">{Object.entries(projectFields).map(([field, label]) => {
        const key = field as keyof typeof projectFields
        return <Field key={key} label={label}>{['description', 'notes'].includes(key)
          ? <textarea value={project[key]} onChange={event => setProject({ ...project, [key]: event.target.value })}/>
          : <input required={key === 'name'} type={['start', 'end'].includes(key) ? 'date' : 'text'} value={project[key]} onChange={event => setProject({ ...project, [key]: event.target.value })}/>}</Field>
      })}</div>
      <div className="actions"><button type="button" onClick={onClose}>Abbrechen</button><button className="primary">Bauvorhaben speichern</button></div>
    </form>
  </Modal>
}
export function StructureEditor({ ctx, item, kind, close }: { ctx: Context; item?: Building | Part; kind: 'building' | 'part'; close: () => void }) {
  const { project, data } = ctx
  const dialogs = useDialogs()
  const common = { id: uid(), projectId: project.id, name: '', short: '', description: '' }
  const [form, set] = useState<Part>(() => ({ ...common, buildingId: data.buildings[0]?.id ?? '', category: categories(project, 'parts')[0] ?? '', checks: {}, ...item }))
  const partMode = kind === 'part'
  const title = partMode ? 'Bauteil' : 'Bauwerk'
  async function remove() {
    if (!await dialogs.confirm(title + ' löschen? Bestehende Verknüpfungen müssen zuvor gelöst werden.', 'Löschen')) return
    await db.transaction('rw', db.tables, async () => {
      const current = await readData(project.id)
      const entries = [...current.entries, ...current.drafts.map(draft => draft.entry)]
      const used = partMode
        ? current.markers.some(row => row.target === 'part' && row.targetId === form.id) || current.plans.some(row => row.partIds.includes(form.id)) ||
          current.photos.some(row => row.partId === form.id) || current.docs.some(doc => docParts(doc).includes(form.id)) ||
          current.changes.some(change => change.partId === form.id) || entries.some(entry => entry.partId === form.id)
        : current.parts.some(row => row.buildingId === form.id) || current.plans.some(row => row.buildingIds.includes(form.id)) ||
          current.photos.some(row => row.buildingId === form.id) || current.markers.some(row => row.target === 'building' && row.targetId === form.id) ||
          entries.some(entry => entry.buildingId === form.id)
      if (used) throw new Error('Es bestehen noch Zuordnungen zu diesem ' + title + '.')
      await (partMode ? db.parts : db.buildings).delete(form.id)
    })
    close()
  }
  return <Modal title={title + (item ? ' bearbeiten' : ' anlegen')} onClose={close}>
    <form onSubmit={formAction(async () => {
      if (!form.name.trim()) throw new Error('Bitte eine Bezeichnung eingeben.')
      if (partMode) {
        await db.transaction('rw', db.parts, db.buildings, db.photos, db.entries, db.drafts, async () => {
          const building = await db.buildings.get(form.buildingId)
          if (building?.projectId !== project.id) throw new Error('Bitte zuerst ein Bauwerk anlegen und auswählen.')
          const previous = await db.parts.get(form.id)
          if (previous && previous.buildingId !== form.buildingId) {
            const linked = await Promise.all([
              db.photos.where('projectId').equals(project.id).filter(row => row.partId === form.id).count(),
              db.entries.where('projectId').equals(project.id).filter(row => row.partId === form.id).count(),
              db.drafts.where('projectId').equals(project.id).filter(row => row.entry.partId === form.id).count(),
            ])
            if (linked.some(Boolean)) throw new Error('Bauwerk kann bei bestehenden Foto- oder Leistungszuordnungen nicht gewechselt werden.')
          }
          await db.parts.put({ ...form, name: form.name.trim(), checks: previous?.checks ?? form.checks })
        })
      } else {
        const { id, projectId, name, short, description } = form
        await db.buildings.put({ id, projectId, name: name.trim(), short, description })
      }
    }, dialogs, close)}>
      <Field label="Bezeichnung"><input required value={form.name} onChange={e => set({ ...form, name: e.target.value })}/></Field>
      <Field label="Kurzbezeichnung"><input maxLength={5} value={form.short} onChange={e => set({ ...form, short: e.target.value })}/></Field>
      {partMode && <><Select label="Bauwerk" options={data.buildings} blank="Bitte wählen" value={form.buildingId} onChange={buildingId => set({ ...form, buildingId })}/>
        <Select label="Kategorie" options={categories(project, 'parts', form.category)} value={form.category} onChange={category => set({ ...form, category })}/></>}
      <Field label="Beschreibung"><textarea value={form.description} onChange={e => set({ ...form, description: e.target.value })}/></Field>
      <div className="actions">{item && <button className="danger" type="button" onClick={() => void run(remove, dialogs)}>Löschen</button>}<button className="primary">Speichern</button></div>
    </form>
  </Modal>
}
export function Buildings(ctx: Context) {
  const [create, setCreate] = useState(false)
  const { data, go, editBuilding } = ctx
  return <><Heading title="Bauwerke" actions={<button className="primary" onClick={() => setCreate(true)}><Plus size={16}/>Bauwerk anlegen</button>}/>
    <div className="card-grid">{data.buildings.map(building => <article className="panel entity" key={building.id}>
      <span className="entity-icon"><Layers3 size={22}/></span><h2>{building.name}</h2><p>{building.description}</p><small>{building.short} · {data.parts.filter(part => part.buildingId === building.id).length} Bauteile</small>
      <div className="actions"><button onClick={() => go('parts', 'building:' + building.id)}>Bauteile öffnen</button><button onClick={() => editBuilding(building.id)}>Bearbeiten</button></div>
    </article>)}</div>{!data.buildings.length && <Empty/>}
    {create && <StructureEditor ctx={ctx} kind="building" close={() => setCreate(false)}/>}</>
}
export function Parts(ctx: Context) {
  const { data, location, go, project, openEntry } = ctx
  const dialogs = useDialogs()
  const selected = data.parts.find(item => item.id === location.id)
  const [edit, setEdit] = useState<Part | 'new'>()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const building = location.id?.startsWith('building:') ? data.buildings.find(row => row.id === location.id?.slice(9)) : undefined
  if (selected) {
    const detected = hasEvidence(project, data, selected)
    const plans = data.plans.filter(plan => plan.partIds.includes(selected.id) || data.markers.some(marker => marker.planId === plan.id && marker.targetId === selected.id))
    const changes = data.changes.filter(change => change.partId === selected.id)
    const numbers = [...new Set(changes.map(change => change.no))]
    return <><Heading title={selected.name} detail={data.buildings.find(row => row.id === selected.buildingId)?.name + ' · ' + selected.category}
      actions={<><button onClick={() => setEdit(selected)}>Bauteil bearbeiten</button><button className="primary" onClick={() => openEntry({ partId: selected.id })}><Plus size={16}/>Leistung erfassen</button></>}/>
      {selected.description && <p className="part-description">{selected.description}</p>}
      <div className="card-grid">
        <section className="panel list-panel"><h2>Pläne</h2>{plans.map(plan => <div className="list-row" key={plan.id}><div><strong>{plan.name}</strong><small>{plan.type} · {plan.no}</small></div><button onClick={() => go('viewer', plan.id)} aria-label={plan.name + ' öffnen'}><ArrowUpRight size={17}/></button></div>)}{!plans.length && <Empty/>}</section>
        <section className="panel list-panel"><h2>Fotos und Qualitätsnachweise</h2>
          {data.photos.filter(item => item.partId === selected.id).map(item => <div className="list-row" key={item.id}><button onClick={() => go('photos', item.id)}>{item.name}</button></div>)}
          {data.docs.filter(item => docParts(item).includes(selected.id)).map(item => <div className="list-row" key={item.id}><button onClick={() => go('docs', item.id)}>{item.name}</button></div>)}
          <button onClick={() => go('document', selected.id)}>Dokumentation zusammenstellen</button>
        </section>
        <section className="panel list-panel"><h2>Bestandsänderungen</h2>
          {numbers.map(no => { const matches = changes.filter(change => change.no === no); return <div key={no} className="list-row"><div><strong>{no} · {matches[0].name}</strong><small>{matches.reduce((sum, item) => sum + item.shapes.length, 0)} Elemente</small></div><button onClick={() => go('changes', matches[0].planId)}>Ansehen</button></div> })}
          {!numbers.length && <Empty/>}
        </section>
        <section className="panel list-panel"><h2>Dokumentationsstatus</h2><p>{detected.filter(Boolean).length} von {groups.length} Nachweisarten zugeordnet</p>
          {groups.map((group, i) => <div className="list-row" key={group}><div><strong>{group}</strong><small>{detected[i] ? 'Automatisch zugeordnet' : 'Kein zugehöriger Nachweis'}</small></div>
            <label className="check"><input type="checkbox" checked={!!selected.checks[i]} onChange={event => { const checked = event.target.checked
              void run(() => db.parts.update(selected.id, row => { row.checks[i] = checked }), dialogs)
            }}/>Fachlich geprüft</label></div>)}
        </section>
      </div>
      {edit && edit !== 'new' && <StructureEditor ctx={ctx} kind="part" item={edit} close={() => setEdit(undefined)}/>}
    </>
  }
  const filtered = data.parts.filter(item => (!building || item.buildingId === building.id) && (!category || item.category === category) && (item.name + ' ' + item.short).toLowerCase().includes(search.toLowerCase()))
  return <><Heading title={building ? 'Bauteile · ' + building.name : 'Bauteile'} detail={data.parts.length + ' Bauteile im Bauvorhaben'}
    actions={<button className="primary" onClick={() => setEdit('new')}><Plus size={16}/>Bauteil anlegen</button>}/>
    <div className="tools panel"><Field label="Bauteile suchen"><input type="search" value={search} onChange={e => setSearch(e.target.value)}/></Field>
      <Select label="Kategorie" options={allCategories(project, 'parts')} value={category} blank="Alle Kategorien" onChange={setCategory}/></div>
    <section className="panel list-panel">{filtered.map(part => <div className="list-row" key={part.id}><div><strong>{part.name}</strong><small>{part.category} · {data.buildings.find(item => item.id === part.buildingId)?.name}</small></div>
      <button onClick={() => go('parts', part.id)}>Bauteilakte öffnen</button></div>)}{!filtered.length && <Empty/>}</section>
    {edit && <StructureEditor ctx={ctx} kind="part" item={edit === 'new' ? undefined : edit} close={() => setEdit(undefined)}/>}</>
}
export function Checks(ctx: Context) {
  const { project, data, go } = ctx
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState('')
  const [missing, setMissing] = useState('')
  const detected = (part: Part) => hasEvidence(project, data, part)
  const parts = data.parts.filter(part => part.name.toLowerCase().includes(search.toLowerCase()) && (!category || part.category === category) &&
    (!status || (status === 'Vollständig fachlich geprüft' ? groups.every((_, i) => part.checks[i]) : groups.some((_, i) => !part.checks[i]))) &&
    (!missing || !detected(part)[groups.findIndex(group => group === missing)]))
  return <><Heading title="Nachweisübersicht" actions={<button onClick={() => csvFile(checklistCsv(project, data, parts, detected), 'Nachweisübersicht.csv')}>CSV exportieren</button>}/>
    <div className="tools panel"><Field label="Bauteil suchen"><input type="search" value={search} onChange={event => setSearch(event.target.value)}/></Field>
      <Select label="Kategorie" value={category} options={allCategories(project, 'parts')} onChange={setCategory} blank="Alle"/>
      <Select label="Prüfstatus" value={status} options={['Vollständig fachlich geprüft', 'Prüfung offen']} onChange={setStatus} blank="Alle"/>
      <Select label="Fehlende Nachweisart" value={missing} options={[...groups]} onChange={setMissing} blank="Alle"/>
    </div><div className="panel table-scroll"><table><thead><tr><th>Bauteil</th>{groups.map(group => <th key={group}>{group}</th>)}</tr></thead><tbody>
      {parts.map(part => <tr key={part.id}><th><button onClick={() => go('parts', part.id)}>{part.name}</button></th>{detected(part).map((exists, i) => <td key={i}><span>{exists ? 'Zugeordnet' : 'Fehlt'}</span><small>{part.checks[i] ? 'Fachlich geprüft' : 'Prüfung offen'}</small></td>)}</tr>)}
    </tbody></table>{!parts.length && <Empty/>}</div></>
}
export function CompleteDocument(ctx: Context) {
  const { data, project, location } = ctx
  const initialPart = data.parts.find(part => part.id === location.id)
  const [building, setBuilding] = useState(initialPart?.buildingId ?? '')
  const [part, setPart] = useState(initialPart?.id ?? '')
  const [omit, setOmit] = useState<string[]>([])
  const dialogs = useDialogs()
  const parts = data.parts.filter(item => !building || item.buildingId === building)
  const photos = data.photos.filter(item => (!part || item.partId === part) && (!building || item.buildingId === building))
  const docs = data.docs.filter(item => part ? docParts(item).includes(part) : !building || docParts(item).some(id => parts.some(part => part.id === id)))
  return <><Heading title="Gesamtdokumentation" detail="Bauteilstruktur, Fotos und Qualitätsnachweise in einem PDF."/>
    <section className="panel list-panel"><div className="form-grid"><Select label="Bauwerk" value={building} blank="Gesamtes Projekt" options={data.buildings} onChange={value => { setBuilding(value); setPart('') }}/>
      <Select label="Bauteil" value={part} blank="Alle Bauteile" options={parts} onChange={setPart}/></div>
      <Multi title="Fotos" options={photos} values={photos.filter(item => !omit.includes(item.id)).map(item => item.id)} onChange={ids => setOmit([...omit.filter(id => !photos.some(item => item.id === id)), ...photos.filter(item => !ids.includes(item.id)).map(item => item.id)])}/>
      <Multi title="Qualitätsnachweise" options={docs} values={docs.filter(item => !omit.includes(item.id)).map(item => item.id)} onChange={ids => setOmit([...omit.filter(id => !docs.some(item => item.id === id)), ...docs.filter(item => !ids.includes(item.id)).map(item => item.id)])}/>
      <button className="primary" onClick={() => void run(async () => download(await completeReport(project, data, building, part, photos.filter(item => !omit.includes(item.id)).map(item => item.id), docs.filter(item => !omit.includes(item.id)).map(item => item.id)), 'Gesamtdokumentation.pdf'), dialogs)}>PDF erstellen</button>
    </section></>
}
export function Plans(ctx: Context) {
  const { data, project, go } = ctx
  const [mode, setMode] = useState('Alle Pläne')
  const [target, setTarget] = useState('')
  const [category, setCategory] = useState('')
  const [form, setForm] = useState<Plan>()
  const shown = data.plans.filter(plan => (!target || (mode === 'Nach Bauwerk' ? plan.buildingIds : plan.partIds).includes(target)) &&
    (!category || plan.category === category || plan.category.startsWith(category + '/')))
  const folderNodes = [...new Set(allCategories(project, 'plans').flatMap(path => path.split('/').map((_, i, segments) => segments.slice(0, i + 1).join('/'))))]
  return <><Heading title="Planverwaltung" detail={data.plans.length + ' Pläne im Bauvorhaben'} actions={<button className="primary" onClick={() => setForm({ id: uid(), projectId: project.id, name: '', no: '', type: 'Übersichtsplan', status: 'Freigegeben', category: '', buildingIds: [], partIds: [], revisions: [], active: '' })}><Plus size={16}/>Plan importieren</button>}/>
    <div className="tools panel"><Select label="Ansicht" options={['Alle Pläne', 'Nach Bauwerk', 'Nach Bauteil']} value={mode} onChange={value => { setMode(value); setTarget('') }}/>
      {mode !== 'Alle Pläne' && <Select label={mode === 'Nach Bauwerk' ? 'Bauwerk' : 'Bauteil'} options={mode === 'Nach Bauwerk' ? data.buildings : data.parts} blank="Alle Zuordnungen" value={target} onChange={setTarget}/>}
      <Select label="Ablageordner" options={folderNodes} blank="Alle Ordner" value={category} onChange={setCategory}/></div>
    <section className="panel list-panel">{shown.map(plan => <div className="list-row" key={plan.id}><div><strong>{plan.name}</strong><small>{plan.no} · {plan.type} · {plan.status} · Revision {activeRevision(plan)?.name}</small><small>{plan.buildingIds.length} Bauwerke · {plan.partIds.length} Bauteile{plan.category ? ' · ' + plan.category : ''}</small></div>
      <div className="actions"><button onClick={() => go('viewer', plan.id)}>Plan öffnen</button><button onClick={() => setForm(plan)}>Plan bearbeiten</button></div></div>)}{!shown.length && <Empty/>}</section>
    {form && <PlanEditor ctx={ctx} initial={form} close={() => setForm(undefined)}/>}
  </>
}
function PlanEditor({ ctx, initial, close }: { ctx: Context; initial: Plan; close: () => void }) {
  const { project, data } = ctx
  const dialogs = useDialogs()
  const [form, set] = useState(initial)
  const [file, setFile] = useState<File>()
  const [name, setName] = useState(initial.revisions.length ? '' : '00')
  const [date, setDate] = useState(today())
  const revision = activeRevision(form)
  const currentFile = data.files.find(file => file.id === revision?.fileId)
  return <Modal title={initial.active ? 'Plan bearbeiten' : 'Plan importieren'} onClose={close} wide>
    <form onSubmit={formAction(async () => {
      if (!form.name.trim() || !form.no.trim()) throw new Error('Planbezeichnung und Plannummer sind erforderlich.')
      if (!form.active && !file) throw new Error('Bitte eine Originaldatei wählen.')
      if (file && !name.trim()) throw new Error('Bitte eine Revisionsbezeichnung eingeben.')
      if (form.revisions.some(revision => !revision.name.trim() || !revision.date)) throw new Error('Revisionsbezeichnung und Datum sind erforderlich.')
      if (file) {
        if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
          if (!(await file.slice(0, 1024).text()).includes('%PDF-')) throw new Error('Die Datei hat keinen gültigen PDF-Kopf.')
        } else {
          try { await loadImage(file) } catch { throw new Error('Das Planbild kann in diesem Browser nicht gelesen werden.') }
        }
      }
      const stored = file ? storedFile(project.id, file) : undefined
      const next: Revision | undefined = stored ? { id: uid(), fileId: stored.id, name: name.trim(), date } : undefined
      await db.transaction('rw', db.plans, db.files, db.buildings, db.parts, async () => {
        const selected = [...await db.buildings.bulkGet(form.buildingIds), ...await db.parts.bulkGet(form.partIds)]
        if (selected.some(row => row?.projectId !== project.id)) throw new Error('Eine Zuordnung wurde zwischenzeitlich geändert.')
        const existing = await db.plans.get(form.id)
        if (initial.active && (!existing || JSON.stringify(existing) !== JSON.stringify(initial))) throw new Error('Der Plan wurde in einem anderen Fenster geändert.')
        if (stored) await db.files.add(stored)
        await db.plans.put(next ? { ...form, revisions: [...form.revisions, next], active: next.id } : form)
      })
    }, dialogs, close)}>
      <div className="form-grid">
        <Field label="Planbezeichnung"><input required value={form.name} onChange={e => set({ ...form, name: e.target.value })}/></Field>
        <Field label="Plannummer"><input required value={form.no} onChange={e => set({ ...form, no: e.target.value })}/></Field>
        <Select label="Planebene" value={form.type} options={planTypes} onChange={type => set({ ...form, type })}/>
        <Select label="Status" value={form.status} options={['Freigegeben', 'Vorabzug', 'In Prüfung', 'Archiviert']} onChange={status => set({ ...form, status })}/>
        <Select label="Ablagekategorie" value={form.category} options={categories(project, 'plans', form.category)} onChange={category => set({ ...form, category })} blank="Ohne Kategorie"/>
        {!!form.revisions.length && <Select label="Aktive Revision" value={form.active} options={form.revisions.map(item => ({ id: item.id, name: item.name + ' · ' + item.date }))} onChange={active => set({ ...form, active })}/>}
      </div>
      {revision && <div className="form-grid">
        <Field label="Bezeichnung aktive Revision"><input required value={revision.name} onChange={event => {
          const value = event.target.value
          set({ ...form, revisions: form.revisions.map(item => item.id === revision.id ? { ...item, name: value } : item) })
        }}/></Field>
        <Field label="Datum aktive Revision"><input required type="date" value={revision.date} onChange={event => {
          const date = event.target.value
          set({ ...form, revisions: form.revisions.map(item => item.id === revision.id ? { ...item, date } : item) })
        }}/></Field>
      </div>}
      <Multi title="Bauwerke zuordnen" options={data.buildings} values={form.buildingIds} onChange={buildingIds => set({ ...form, buildingIds })}/>
      <Multi title="Bauteile zuordnen" options={data.parts} values={form.partIds} onChange={partIds => set({ ...form, partIds })}/>
      <div className="actions"><FileButton label={initial.active ? 'Plan ersetzen / Revision hinzufügen' : 'Originaldatei auswählen'} accept=".pdf,image/*" onFile={([file]) => setFile(file)}/>
        {currentFile && <button type="button" onClick={() => download(currentFile.blob, currentFile.name)}>Aktives Original herunterladen</button>}</div>
      {file && <div className="form-grid"><p>{file.name}</p><Field label="Neue Revision"><input required value={name} onChange={e => setName(e.target.value)}/></Field><Field label="Revisionsdatum"><input required type="date" value={date} onChange={e => setDate(e.target.value)}/></Field></div>}
      <div className="actions">
        {initial.active && <button type="button" className="danger" onClick={() => void run(async () => {
          if (!await dialogs.confirm('Plan mit Originalrevisionen, Markierungen und Bestandsänderungen löschen? Leistungsanlagen müssen zuvor gelöst werden.', 'Plan löschen')) return
          await db.transaction('rw', db.tables, async () => {
            const fresh = await readData(project.id)
            if (fresh.entries.some(entry => entry.plans.includes(form.id)) || fresh.drafts.some(draft => draft.entry.plans.includes(form.id))) throw new Error('Dieser Plan ist mit Leistungen oder Entwürfen verknüpft.')
            const persisted = fresh.plans.find(item => item.id === form.id)
            await db.files.bulkDelete(persisted?.revisions.map(item => item.fileId) ?? [])
            await db.markers.where('planId').equals(form.id).delete()
            await db.changes.where('planId').equals(form.id).delete()
            await db.plans.delete(form.id)
          })
          close()
        }, dialogs)}>Plan löschen</button>}
        <button className="primary">Plan speichern</button></div>
    </form>
  </Modal>
}
export function Settings(ctx: Context) {
  const { project } = ctx
  const dialogs = useDialogs()
  const [scope, setScope] = useState<'parts' | 'plans' | 'docs'>('parts')
  const scopeOptions = [{ id: 'parts', name: 'Bauteile' }, { id: 'plans', name: 'Planablage' }, { id: 'docs', name: 'QS-Ablage' }]
  return <><Heading title="Projekteinstellungen"/>
    <section className="panel list-panel"><h2>Darstellung</h2><Select label="Farbschema" value={project.theme} options={[{ id: 'auto', name: 'Automatisch' }, { id: 'light', name: 'Hell' }, { id: 'dark', name: 'Dunkel' }]}
      onChange={theme => void run(() => db.projects.update(project.id, { theme: theme as Project['theme'] }), dialogs)}/></section>
    <section className="panel list-panel"><div className="row spread"><h2>Kategorien und Ablageordner</h2><button onClick={() => void run(async () => {
      const name = (await dialogs.ask(scope === 'parts' ? 'Neue Kategorie' : 'Neuer Ordnerpfad, z. B. Beton/Prüfung'))?.trim()
      if (!name) return
      if (allCategories(project, scope).includes(name)) throw new Error('Dieser Wert ist bereits vorhanden.')
      await db.projects.update(project.id, row => { row.categories[scope] = [...(row.categories[scope] ?? []), name] })
    }, dialogs)}>Hinzufügen</button></div>
      <Select label="Kategorienbereich" value={scope} options={scopeOptions} onChange={value => setScope(value as typeof scope)}/>
      {allCategories(project, scope).map(name => <label className="check" key={name}><input type="checkbox" checked={!project.hidden[scope]?.includes(name)} onChange={event => {
        const visible = event.target.checked
        void run(() => db.projects.update(project.id, row => { row.hidden[scope] = visible ? (row.hidden[scope] ?? []).filter(item => item !== name) : [...(row.hidden[scope] ?? []), name] }), dialogs)
      }}/>{name}</label>)}
    </section>
    <section className="panel list-panel"><div className="row spread"><h2>Dokumentarten</h2><button onClick={() => void run(async () => {
      const name = (await dialogs.ask('Neue Dokumentart'))?.trim()
      if (!name) return
      if (project.docTypes.some(type => type.name === name)) throw new Error('Diese Dokumentart ist bereits vorhanden.')
      await db.projects.update(project.id, row => { row.docTypes.push({ name, group: -1 }) })
    }, dialogs)}>Dokumentart hinzufügen</button></div>
      {project.docTypes.map(type => <div className="list-row" key={type.name}><strong>{type.name}{type.archived ? ' (archiviert)' : ''}</strong><div className="actions">
        <Select label="Nachweisgruppe" value={String(type.group)} options={[{ id: '-1', name: 'Ohne Automatik' }, ...groups.map((name, i) => ({ id: String(i), name }))]} onChange={group => void run(() => db.projects.update(project.id, row => { row.docTypes = row.docTypes.map(item => item.name === type.name ? { ...item, group: +group } : item) }), dialogs)}/>
        <button onClick={() => void run(() => db.projects.update(project.id, row => { row.docTypes = row.docTypes.map(item => item.name === type.name ? { ...item, archived: !item.archived } : item) }), dialogs)}>{type.archived ? 'Aktivieren' : 'Archivieren'}</button>
      </div></div>)}
    </section></>
}
