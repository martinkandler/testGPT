import { useEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  ArrowDownToLine, ArrowLeft, ArrowRight, BookOpen, Building2, Camera, ChevronDown, ChevronRight, ClipboardCheck,
  ClipboardList, CreditCard, FileStack, FileText, FolderClosed, HardHat, Layers3, LayoutGrid, Map, PenLine, Plus,
  Search, Settings2, ShieldCheck, Trash2, type LucideIcon,
} from 'lucide-react'
import { asset, db, demoId, emptyProject, groups, hasEvidence, number, readData, type Project } from './model'
import release from '../release.json'
import { makeDemo } from './demo'
import { decodeBackup, jsonFile, makeBackup, restoreProject } from './io'
import { Billing, EntryEditor, LvArea, type EntryOptions } from './billing'
import { Docs, Photos } from './media'
import { Buildings, Checks, CompleteDocument, Parts, Plans, ProjectEditor, Settings, StructureEditor } from './structure'
import { Viewer } from './viewer'
import { areas, DialogProvider, Empty, FileButton, run, Select, useDialogs, type Area, type Context, type Location } from './ui'
import './style.css'

const icons: Record<Area, LucideIcon> = { dashboard: LayoutGrid, viewer: Map, plans: FolderClosed, changes: PenLine, buildings: Building2,
  parts: Layers3, photos: Camera, docs: ShieldCheck, checks: ClipboardCheck, document: FileStack, lv: ClipboardList, billing: CreditCard, settings: Settings2 }
const navGroups: { name: string; links: Area[] }[] = [
  { name: 'PROJEKT', links: ['dashboard'] },
  { name: 'PLÄNE UND BAUTEILE', links: ['viewer', 'plans', 'changes', 'buildings', 'parts'] },
  { name: 'DOKUMENTATION', links: ['photos', 'docs', 'checks', 'document'] },
  { name: 'VERTRAG UND ABRECHNUNG', links: ['lv', 'billing'] },
  { name: 'VERWALTUNG', links: ['settings'] },
]
const initialLocation: Location = { area: 'dashboard' }
function Brand({ home, onClick }: { home?: boolean; onClick: () => void }) {
  return <button className={'brand' + (home ? ' home-brand' : '')} onClick={onClick} aria-label="sbau.akte Startseite">
    <img src={asset('icon.svg')} alt=""/><span><strong>sbau.akte</strong><small>Version {release.version}</small></span>
  </button>
}
function App() {
  const dialogs = useDialogs()
  const [projectId, setProjectId] = useState(() => localStorage.getItem('sbau-current') ?? '')
  const [stack, setStack] = useState<Location[]>([initialLocation])
  const location = stack[stack.length - 1]
  const [editor, setEditor] = useState<Project>()
  const [building, setBuilding] = useState('')
  const [entry, setEntry] = useState<EntryOptions>()
  const [query, setQuery] = useState('')
  const [trash, setTrash] = useState(false)
  const [loadingDemo, setLoadingDemo] = useState(false)
  const [theme, setTheme] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)
  const projects = useLiveQuery(() => db.projects.toArray(), [])
  const project = projects?.find(item => item.id === projectId && !item.trashed)
  const snapshot = useLiveQuery(async () => projectId ? { id: projectId, data: await db.transaction('r', db.tables, () => readData(projectId)) } : undefined, [projectId])
  const data = snapshot?.id === projectId ? snapshot?.data : undefined
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const update = () => setTheme(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  useEffect(() => { document.documentElement.dataset.theme = (project?.theme === 'dark' || (!project || project.theme === 'auto') && theme) ? 'dark' : 'light' }, [project?.theme, !!project, theme])
  useEffect(() => { if (projectId) localStorage.setItem('sbau-current', projectId); else localStorage.removeItem('sbau-current') }, [projectId])
  function openProject(id: string) { setProjectId(id); setStack([initialLocation]); setBuilding(''); setEntry(undefined) }
  function go(area: Area, id?: string) {
    setStack(before => before.at(-1)?.area === area && before.at(-1)?.id === id ? before : [...before, { area, id }])
    window.scrollTo(0, 0)
  }
  function back() {
    if (stack.length > 1) setStack(before => before.slice(0, -1))
    else openProject('')
  }
  async function demo() {
    setLoadingDemo(true)
    try { openProject(await makeDemo()) } finally { setLoadingDemo(false) }
  }
  async function resetDemo() {
    if (!await dialogs.confirm('Das fiktive Musterprojekt inklusive aller Änderungen, Entwürfe und Feldaufmaßnummern zurücksetzen?', 'Musterprojekt zurücksetzen')) return
    openProject(await makeDemo(true))
  }
  async function importProject(file: File) {
    const decoded = decodeBackup(JSON.parse(await file.text()))
    const already = await db.projects.get(decoded.project.id)
    if (already && !await dialogs.confirm('Vorhandenes Bauvorhaben „' + already.name + '“ vollständig überschreiben?', 'Bauvorhaben überschreiben')) return
    await restoreProject(decoded.project, decoded.data, !!already)
    openProject(decoded.project.id)
  }
  const visible = projects?.filter(item => !!item.trashed === trash &&
    (item.name + ' ' + item.place + ' ' + item.cost + ' ' + item.contract).toLowerCase().includes(query.toLowerCase())) ?? []
  const ctx: Context | undefined = project && data ? { project, data, location, go, back, editBuilding: setBuilding, openEntry: setEntry } : undefined
  const screen: Record<Area, (ctx: Context) => ReactNode> = {
    dashboard: Dashboard, viewer: Viewer, plans: Plans, changes: Viewer, buildings: Buildings, parts: Parts,
    photos: Photos, docs: Docs, checks: Checks, document: CompleteDocument, lv: LvArea, billing: Billing, settings: Settings,
  }
  const Screen = screen[location.area]
  const activeBuilding = ctx?.data.buildings.find(item => item.id === building)
  const switchProject = <Select label="Bauvorhaben wechseln" value={projectId} options={projects?.filter(item => !item.trashed) ?? []} onChange={openProject}/>
  return <>
    <header className="topbar"><Brand home={!project} onClick={() => openProject('')}/>
      {project ? <><div className="top-project"><button onClick={back}><ArrowLeft size={16}/>Zurück</button><span className="top-project-name">{project.name}</span></div>
        <div className="header-menus"><details className="header-menu"><summary>Projekt <ChevronDown size={15}/></summary><div className="dropdown" onClick={event => {
          if ((event.target as Element).closest('button')) (event.currentTarget.parentElement as HTMLDetailsElement).open = false
        }}>
          {switchProject}
          <button onClick={() => setEditor(emptyProject())}><Plus size={16}/>Neues Bauvorhaben</button>
          <button onClick={() => setEditor(project)}><PenLine size={16}/>Bauvorhaben bearbeiten</button>
          <button onClick={() => void run(async () => jsonFile(await makeBackup(project.id), 'Bauvorhaben-' + project.name.replace(/[\\/:*?"<>|]/g, '_') + '.json'), dialogs)}><ArrowDownToLine size={16}/>Projektsicherung exportieren</button>
          {project.demo && <button onClick={() => void run(resetDemo, dialogs)}>Musterprojekt zurücksetzen</button>}
          <button className="danger" onClick={() => void run(async () => {
            if (await dialogs.confirm('„' + project.name + '“ in den Papierkorb verschieben?', 'In den Papierkorb')) {
              await db.projects.update(project.id, { trashed: true }); openProject('')
            }
          }, dialogs)}><Trash2 size={16}/>In den Papierkorb</button>
        </div></details><details className="header-menu"><summary>Bereiche <ChevronDown size={15}/></summary><div className="dropdown">
          {Object.entries(areas).map(([key, title]) => { const Icon = icons[key as Area]; return <button key={key} onClick={event => {
            (event.currentTarget.closest('details') as HTMLDetailsElement).open = false
            go(key as Area)
          }}><Icon size={16}/>{title}</button> })}</div></details></div>
      </> : <img className="company-logo" src={asset('sbau-logo.svg')} alt="Sächsische Bau · Ingenieurbau"/>}
    </header>
    {project && ctx ? <div className="workspace">
      <aside className="sidebar" aria-label="Projektbereiche">
        <div className="sidebar-project"><div className="side-symbol"><HardHat size={20}/></div><div><strong>{project.name}</strong><small>{project.demo ? 'Fiktives Musterprojekt' : project.cost || 'Bauvorhaben'}</small></div></div>
        {navGroups.map(group => <div className="nav-group" key={group.name}><p>{group.name}</p>{group.links.map(key => {
          const Icon = icons[key]
          return <button aria-current={location.area === key ? 'page' : undefined} key={key} className={location.area === key ? 'active' : ''} onClick={() => go(key)}><Icon size={17}/>{areas[key]}</button>
        })}</div>)}
      </aside>
      <main className="workspace-main">
        <div className="crumb"><button onClick={() => openProject('')}>Meine Bauvorhaben</button><ChevronRight size={13}/><span>{areas[location.area]}</span></div>
        <Screen key={project.id + ':' + location.area + (['document', 'billing'].includes(location.area) ? ':' + (location.id ?? '') : '')} {...ctx}/>
      </main>
      {project.demo && <Exercises ctx={ctx}/>}
    </div> : projectId && (!projects || project) ? <main className="home"><Empty text="Bauvorhaben wird geladen …"/></main> : <main className="home">
      <section className="home-hero" style={{ backgroundImage: 'linear-gradient(90deg, #132943 24%, #132943ee 47%, #13294300 100%), url("' + asset('demo/foto-05.jpg') + '")' }}>
        <div><p className="eyebrow"><HardHat size={17}/>BAUSTELLENDOKUMENTATION</p><h1>Meine Bauvorhaben</h1><p>Pläne, Nachweise und Aufmaße für jedes Bauvorhaben an einem Ort.</p>
        <div className="actions"><button className="primary" onClick={() => setEditor(emptyProject())}><Plus size={17}/>Neues Bauvorhaben</button>
          <FileButton label="Sicherung importieren" accept=".json,application/json" onFile={([file]) => void run(() => importProject(file), dialogs)}/></div></div>
      </section>
      <section className="home-list"><div className="row spread"><h2>{trash ? 'Papierkorb' : 'Projektübersicht'}</h2><button onClick={() => setTrash(!trash)}><Trash2 size={16}/>{trash ? 'Aktive Bauvorhaben' : 'Papierkorb'}</button></div>
        <label className="searchbox"><Search size={17}/><input aria-label="Bauvorhaben suchen" type="search" placeholder="Bauvorhaben suchen" value={query} onChange={e => setQuery(e.target.value)}/></label>
        <div className="card-grid">
          {visible.map(item => <article className="panel entity" key={item.id}><span className="entity-icon"><Building2 size={23}/></span><h2>{item.name}</h2>
            <p>{[item.place, item.cost].filter(Boolean).join(' · ') || item.description}</p>
            {item.demo && <small className="demo-label">Fiktives Musterprojekt</small>}
            <button onClick={() => trash ? void run(() => db.projects.update(item.id, { trashed: false }), dialogs) : openProject(item.id)}>{trash ? 'Wiederherstellen' : 'Bauvorhaben öffnen'}<ArrowRight size={16}/></button>
          </article>)}
          {!trash && !query && !visible.some(item => item.id === demoId) && <article className="panel entity demo-card"><span className="entity-icon"><BookOpen size={23}/></span>
            <h2>EÜ Lindenstraße – Neustadt</h2><p>Fiktives Musterprojekt mit zwölf PDF-Plänen, Fotos und acht Feldaufmaßen.</p>
            <button disabled={loadingDemo} onClick={() => void run(demo, dialogs)}>{loadingDemo ? 'Musterprojekt wird geladen …' : 'Musterprojekt öffnen'}<ArrowRight size={16}/></button>
          </article>}
        </div>
        {!visible.length && (trash || query) && <Empty/>}
      </section>
      <section className="panel list-panel release"><h2>Funktionen im Überblick</h2><p>Pläne und Revisionen ablegen, Bauteile im Plan markieren, Fotos und QS-Unterlagen zuordnen und Leistungen mit Feldaufmaß zur Abrechnung übergeben.</p>
        <p><strong>Version {release.version}</strong> · {release.changes}</p><small>Daten und Originaldateien bleiben in diesem Browserprofil. Projektsicherungen lassen sich als Datei exportieren.</small>
      </section>
    </main>}
    {editor && <ProjectEditor key={editor.id} item={editor} onClose={() => setEditor(undefined)} onSave={id => { setEditor(undefined); openProject(id) }}/>}
    {ctx && activeBuilding && <StructureEditor key={activeBuilding.id} ctx={ctx} item={activeBuilding} kind="building" close={() => setBuilding('')}/>}
    {ctx && entry && <EntryEditor ctx={ctx} options={entry} close={() => setEntry(undefined)}/>}
  </>
}
function Dashboard(ctx: Context) {
  const { project, data, go, openEntry } = ctx
  const expected = data.parts.length * groups.length
  const filled = data.parts.reduce((sum, part) => sum + hasEvidence(project, data, part).filter(Boolean).length, 0)
  const percent = expected ? Math.round(filled / expected * 100) : 0
  const lv = data.lv.filter(row => row.kind === 'item' && !row.archived)
  const contractValue = lv.filter(row => row.contract === 'Hauptvertrag').reduce((sum, row) => sum + row.quantity * row.price, 0)
  const newest = [...data.photos.map(item => ({ ...item, area: 'photos' as const, type: 'Foto' })),
    ...data.docs.map(item => ({ ...item, area: 'docs' as const, type: item.type })),
    ...data.plans.map(item => ({ ...item, date: item.revisions.find(revision => revision.id === item.active)?.date ?? '', area: 'viewer' as const, type: item.type }))]
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5)
  const billed = data.entries.filter(entry => entry.measure).length
  const metrics = [
    { label: 'Pläne', value: data.plans.length, icon: Map, area: 'plans' },
    { label: 'Bauwerke', value: data.buildings.length, icon: Building2, area: 'buildings' },
    { label: 'Bauteile', value: data.parts.length, icon: Layers3, area: 'parts' },
    { label: 'Qualitätsnachweise', value: data.docs.length, icon: ShieldCheck, area: 'docs' },
  ] as const
  return <>
    <section className="dash-hero">
      <div><p className="eyebrow">{project.demo ? 'FIKTIVES MUSTERPROJEKT' : project.cost || 'BAUVORHABEN'}</p><h1>{project.name}</h1>
        <p>{project.description || [project.place, project.contract].filter(Boolean).join(' · ')}</p>
        <button className="hero-action" onClick={() => go('viewer')}><Map size={17}/>Planviewer öffnen<ArrowRight size={16}/></button></div>
      {project.demo && <img src={asset('demo/foto-05.jpg')} alt="Fiktive Baustellenaufnahme der Eisenbahnüberführung"/>}
    </section>
    <div className="metrics">{metrics.map(({ label, value, icon: Icon, area }) => <button key={label} className="metric panel" onClick={() => go(area)}>
      <span className="entity-icon"><Icon size={20}/></span><span><strong>{value}</strong><small>{label}</small></span><ChevronRight size={16}/></button>)}</div>
    <div className="dashboard-grid">
      <section className="panel list-panel"><div className="row spread"><h2>Dokumentationsstand</h2><span className="progress-value">{percent} %</span></div>
        <progress value={filled} max={Math.max(1, expected)} aria-label="Zugeordnete Nachweisarten"/>
        <div className="list-row"><span>Zugeordnete Nachweise</span><strong>{filled} / {expected}</strong></div>
        <div className="list-row"><span>Fehlende Nachweise</span><strong>{expected - filled}</strong></div>
        <button onClick={() => go('checks')}>Nachweisübersicht öffnen<ArrowRight size={16}/></button>
      </section>
      <section className="panel list-panel"><div className="row spread"><h2>Abrechnungsvorbereitung</h2><CreditCard size={19}/></div>
        <div className="two-metrics"><div><strong>{number(contractValue)} €</strong><small>Vertragswert Hauptvertrag</small></div><div><strong>{lv.length}</strong><small>LV-Positionen inkl. Nachträge</small></div></div>
        <div className="billing-counts"><span><strong>{data.slips.length}</strong> Abrechnungszettel</span><span><strong>{data.entries.length}</strong> Leistungen</span><span><strong>{billed}</strong> Feldaufmaße</span></div>
        <button onClick={() => go('billing')}>Zur Abrechnung<ArrowRight size={16}/></button>
      </section>
      <section className="panel list-panel"><div className="row spread"><h2>Zuletzt hinzugefügt</h2><FileText size={19}/></div>
        {newest.map(item => <div className="list-row" key={item.id}><div><strong>{item.name}</strong><small>{item.type} · {item.date}</small></div>
          <button onClick={() => go(item.area, item.id)} aria-label={item.name + ' öffnen'}><ArrowRight size={16}/></button></div>)}
        {!newest.length && <Empty text="Hier erscheinen importierte Pläne, Fotos und Nachweise."/>}
      </section>
      <section className="panel list-panel"><div className="row spread"><h2>Offene Leistungsentwürfe</h2><PenLine size={19}/></div>
        {data.drafts.slice().sort((a, b) => b.updated.localeCompare(a.updated)).map(draft => <div className="list-row" key={draft.id}><div>
          <strong>{draft.entry.description || data.lv.find(item => item.id === draft.entry.lvId)?.name || 'Neue Leistung'}</strong>
          <small>{data.parts.find(part => part.id === draft.entry.partId)?.name ?? 'Ohne Bauteil'} · {new Date(draft.updated).toLocaleString('de-DE')}</small></div>
          <button onClick={() => openEntry({ entryId: draft.id })}>Weiterbearbeiten</button></div>)}
        {!data.drafts.length && <Empty text="Keine offenen Leistungsentwürfe."/>}
        <button onClick={() => openEntry({})}><Plus size={16}/>Leistung erfassen</button>
      </section>
    </div>
  </>
}
const exercises: { title: string; body: string; area: Area; id?: string }[] = [
  { title: 'Fundament F01 im Plan finden', body: 'Öffne den Lageplan, wechsle auf Seite 2 und tippe auf den blauen Pin. Die Bauteilakte zeigt die Verknüpfungen zu F01.', area: 'viewer', id: 'demo-plan-0' },
  { title: 'Bestandsänderung erkunden', body: 'Wechsle auf Seite 2. BÄ-001 enthält drei gemeinsam gespeicherte Elemente. Blende die Gruppe aus und erstelle einen PDF-Export.', area: 'changes', id: 'demo-plan-0' },
  { title: 'Nachweise prüfen', body: 'Öffne die Frischbetonprüfung und prüfe die Zuordnung zu zwei Bauteilen. Die manuelle Prüfung steht in der Bauteilakte.', area: 'docs', id: 'demo-doc-0' },
  { title: '84,00 m³ für F01 erfassen', body: 'Wähle Fundamentbeton C30/37. Rechne 14,00 × 5,00 × 1,20 und füge ein Foto zur Feldskizze hinzu. Setze den lokal gesicherten Entwurf im Dashboard fort.', area: 'parts', id: 'demo-part-0' },
  { title: 'Abrechnung prüfen und ausgeben', body: 'Öffne die Prüfansicht eines Abrechnungszettels und kontrolliere Position, Menge, Feldaufmaß und Anlagen vor dem Export.', area: 'billing', id: 'demo-slip-0' },
]
function Exercises({ ctx }: { ctx: Context }) {
  const [open, setOpen] = useState(false)
  const step = ctx.project.exercise ?? 0
  const current = exercises[step]
  const dialogs = useDialogs()
  const goStep = (next: number) => void run(() => db.projects.update(ctx.project.id, { exercise: Math.max(0, Math.min(exercises.length, next)) }), dialogs)
  if (!open) return <button className="exercise-button primary" onClick={() => setOpen(true)}><BookOpen size={17}/>{step ? 'Übungen fortsetzen' : 'Übungen starten'}</button>
  return <aside className="panel exercise-panel" aria-label="Geführte Übungen">
    <div className="row spread"><strong>{current ? 'Übung ' + (step + 1) + ' von ' + exercises.length : 'Übungen abgeschlossen'}</strong><button onClick={() => setOpen(false)}>Einklappen</button></div>
    {current && <><h2>{current.title}</h2><p>{current.body}</p><button className="primary" onClick={() => ctx.go(current.area, current.id)}>Bereich öffnen <ArrowRight size={16}/></button></>}
    <div className="actions">{step > 0 && <button onClick={() => goStep(step - 1)}>Vorherige Übung</button>}
      {current ? <button onClick={() => goStep(step + 1)}>{step === exercises.length - 1 ? 'Abschließen' : 'Nächste Übung'}</button> : <button onClick={() => goStep(0)}>Neu starten</button>}</div>
  </aside>
}
createRoot(document.getElementById('root')!).render(<DialogProvider><App/></DialogProvider>)
