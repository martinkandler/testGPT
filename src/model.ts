import Dexie, { type Table } from 'dexie'

export const uid = () => crypto.randomUUID()
export const today = () => new Date().toLocaleDateString('sv-SE')
export const number = (value: number) => value.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 3 })
export const demoId = 'lindenstrasse-fiktiv'
export const asset = (path: string) => new URL(import.meta.env.BASE_URL + path, document.baseURI).href
export const projectFields = {
  name: 'Bezeichnung', cost: 'Kostenstelle', contract: 'Vertragsnummer', client: 'Bauherr',
  contractor: 'Auftragnehmer', place: 'Ort', start: 'Beginn', end: 'Ende',
  contact: 'Ansprechpartner', description: 'Beschreibung', notes: 'Bemerkungen',
} as const
export const groups = ['Fotos', 'Lieferscheine', 'Prüfzeugnisse/QS', 'Material- bzw. CE-Nachweise', 'Bestandsplanung', 'Abnahme/Freigabe'] as const
export const planTypes = ['Übersichtsplan', 'Bauwerksplan', 'Bauteilplan', 'Detailplan']
export const defaults = {
  parts: ['Ingenieurbau', 'Stahlbau', 'Erdbau', 'Spezialtiefbau', 'Gleisbau', 'Hochbau', 'Entwässerung', 'Elektrotechnik', 'Außenanlagen', 'Sonstiges'],
  plans: ['Planung/Übersicht', 'Planung/Schalung', 'Planung/Bewehrung', 'Bestand'],
  docs: ['Beton/Prüfung', 'Beton/Lieferung', 'Material', 'Abnahme'],
}
export const palette = ['#2563eb', '#4338ca', '#a65326', '#a52e93', '#167449', '#667685', '#007d9b', '#a06b00', '#48771a', '#8e4358']
type Scope = keyof typeof defaults
export type Point = { x: number; y: number }
export type Tool = 'free' | 'line' | 'rect' | 'circle' | 'arrow' | 'text'
export type Shape = { id: string; tool: Tool; points: Point[]; color: string; width: number; opacity: number; fill?: string; text?: string }
export type Row = { id: string; projectId: string }
export type Project = Record<keyof typeof projectFields, string> & {
  id: string; trashed?: boolean; demo?: boolean; counter: number
  theme: 'auto' | 'light' | 'dark'; categories: Partial<Record<Scope, string[]>>
  hidden: Partial<Record<Scope, string[]>>; docTypes: { name: string; group: number; archived?: boolean }[]
  exercise?: number
}
export type Building = Row & { name: string; short: string; description: string }
export type Part = Building & { buildingId: string; category: string; checks: Record<number, boolean> }
export type Revision = { id: string; name: string; date: string; fileId: string }
export type Plan = Row & { name: string; no: string; type: string; status: string; category: string; buildingIds: string[]; partIds: string[]; revisions: Revision[]; active: string }
export type Marker = Row & { planId: string; page: number; target: 'building' | 'part'; targetId: string; shape: 'pin' | 'polygon'; points: Point[]; color: string; opacity: number; pinStyle?: 'point' | 'diamond' }
export type Change = Row & { planId: string; page: number; no: string; name: string; description: string; date: string; status: string; partId: string; categories: string[]; shapes: Shape[]; hidden?: boolean }
export type StoredFile = Row & { name: string; blob: Blob; date: string }
export type Photo = Row & { name: string; description: string; date: string; place: string; buildingId: string; partId: string; category: string; fileId: string; shapes: Shape[] }
export type QDoc = Row & { name: string; type: string; category: string; partIds: string[]; partId?: string; fileId: string; date: string }
export type Lv = Row & { contract: string; oz: string; parent: string; kind: 'title' | 'subtitle' | 'item'; name: string; long: string; unit: string; quantity: number; price: number; archived?: boolean; order: number }
export type LvImport = Row & { contract: string; fileName: string; date: string; count: number }
export type Slip = Row & { name: string; start: string; end: string; status: 'Entwurf' | 'Übergeben' | 'Abgeschlossen' }
export type SketchPhoto = { id: string; photoId: string; x: number; y: number; width: number; height: number }
export type Measure = { no?: number; trade: string; dimensions: string; calculation: string; shapes: Shape[]; photos: SketchPhoto[] }
export type Entry = Row & { slipId: string; lvId: string; buildingId: string; partId: string; date: string; description: string; basis: string; quantity: string; unit: string; status: string; notes: string; plans: string[]; photos: string[]; docs: string[]; measure?: Measure; revision: number }
export type Draft = Row & { entry: Entry; updated: string; revision: number }

class Database extends Dexie {
  projects!: Table<Project, string>
  buildings!: Table<Building, string>
  parts!: Table<Part, string>
  plans!: Table<Plan, string>
  markers!: Table<Marker, string>
  changes!: Table<Change, string>
  files!: Table<StoredFile, string>
  photos!: Table<Photo, string>
  docs!: Table<QDoc, string>
  lv!: Table<Lv, string>
  imports!: Table<LvImport, string>
  slips!: Table<Slip, string>
  entries!: Table<Entry, string>
  drafts!: Table<Draft, string>
  constructor() {
    super('sbau-akte-independent')
    this.version(1).stores({
      projects: 'id', buildings: 'id,projectId', parts: 'id,projectId', plans: 'id,projectId',
      markers: 'id,projectId,planId', changes: 'id,projectId,planId', files: 'id,projectId',
      photos: 'id,projectId', docs: 'id,projectId', lv: 'id,projectId', imports: 'id,projectId',
      slips: 'id,projectId', entries: 'id,projectId', drafts: 'id,projectId',
    })
  }
}
export const db = new Database()
export const tables = ['buildings', 'parts', 'plans', 'markers', 'changes', 'files', 'photos', 'docs', 'lv', 'imports', 'slips', 'entries', 'drafts'] as const
export type Data = { buildings: Building[]; parts: Part[]; plans: Plan[]; markers: Marker[]; changes: Change[]; files: StoredFile[]; photos: Photo[]; docs: QDoc[]; lv: Lv[]; imports: LvImport[]; slips: Slip[]; entries: Entry[]; drafts: Draft[] }
export async function readData(projectId: string): Promise<Data> {
  const values = await Promise.all(tables.map(key => db[key].where('projectId').equals(projectId).toArray()))
  return Object.fromEntries(tables.map((key, index) => [key, values[index]])) as Data
}
export function emptyProject(): Project {
  return {
    id: uid(), name: '', cost: '', contract: '', client: '', contractor: '', place: '', start: '', end: '',
    contact: '', description: '', notes: '', counter: 1, theme: 'auto', categories: {}, hidden: {},
    docTypes: [
      { name: 'Frischbetonprüfung', group: 2 }, { name: 'Lieferschein', group: 1 },
      { name: 'CE-Nachweis', group: 3 }, { name: 'Abnahmeprotokoll', group: 5 }, { name: 'Sonstiges', group: -1 },
    ],
  }
}
export function allCategories(project: Project, scope: Scope) {
  return [...new Set([...defaults[scope], ...(project.categories[scope] ?? [])])]
}
export function categories(project: Project, scope: Scope, current?: string) {
  return allCategories(project, scope).filter(item => item === current || !project.hidden[scope]?.includes(item))
}
export const docParts = (doc: QDoc) => [...new Set([...(doc.partIds ?? []), ...(doc.partId ? [doc.partId] : [])])]
export const source = (data: Data, id: string) => data.files.find(file => file.id === id)
export const activeRevision = (plan: Plan) => plan.revisions.find(revision => revision.id === plan.active)
export const hasEvidence = (project: Project, data: Data, part: Part) => groups.map((_, index) => {
  if (index === 0) return data.photos.some(photo => photo.partId === part.id)
  if (index === 4) return data.changes.some(change => change.partId === part.id)
  return data.docs.some(doc => docParts(doc).includes(part.id) && project.docTypes.find(type => type.name === doc.type)?.group === index)
})
export const storedFile = (projectId: string, file: File): StoredFile => ({ id: uid(), projectId, name: file.name, blob: file, date: today() })
export const parseQuantity = (value: string) => {
  const clean = value.trim().replace(/\s/g, '')
  if (!/^[+-]?(?:\d+(?:[.,]\d+)?|\d{1,3}(?:\.\d{3})+,\d+)$/.test(clean)) return NaN
  return Number(clean.includes(',') ? clean.replaceAll('.', '').replace(',', '.') : clean)
}
export function newEntry(projectId: string, defaults: Partial<Entry> = {}): Entry {
  return { id: uid(), projectId, slipId: '', lvId: '', buildingId: '', partId: '', date: today(), description: '', basis: '',
    quantity: '', unit: '', status: 'Erfasst', notes: '', plans: [], photos: [], docs: [], revision: 0, ...defaults }
}
export async function saveDraft(entry: Entry, expected: number) {
  return db.transaction('rw', db.drafts, db.projects, db.entries, async () => {
    const [current, saved] = await Promise.all([db.drafts.get(entry.id), db.entries.get(entry.id)])
    if ((saved?.revision ?? 0) !== entry.revision) throw new Error('Die gespeicherte Leistung wurde in einem anderen Fenster geändert.')
    if ((current?.revision ?? 0) !== expected) throw new Error('Dieser Entwurf wurde in einem anderen Fenster geändert.')
    const project = await db.projects.get(entry.projectId)
    if (!project || project.trashed) throw new Error('Das Bauvorhaben ist nicht verfügbar.')
    const revision = expected + 1
    await db.drafts.put({ id: entry.id, projectId: entry.projectId, entry, updated: new Date().toISOString(), revision })
    return revision
  })
}
export async function commitEntry(entry: Entry, draftRevision: number) {
  return db.transaction('rw', [db.projects, db.entries, db.drafts, db.slips, db.lv, db.buildings, db.parts, db.plans, db.photos, db.docs], async () => {
    const [persisted, draft, project, slip, item] = await Promise.all([
      db.entries.get(entry.id), db.drafts.get(entry.id), db.projects.get(entry.projectId), db.slips.get(entry.slipId), db.lv.get(entry.lvId),
    ])
    if ((persisted?.revision ?? 0) !== entry.revision || (draft?.revision ?? 0) !== draftRevision) {
      throw new Error('Die Leistung oder der Entwurf wurde in einem anderen Fenster geändert.')
    }
    if (!project || project.trashed || slip?.projectId !== project.id || item?.projectId !== project.id || item.kind !== 'item') {
      throw new Error('Bitte einen verfügbaren Abrechnungszettel und eine LV-Position wählen.')
    }
    const [building, part, ...attachments] = await Promise.all([
      entry.buildingId ? db.buildings.get(entry.buildingId) : undefined,
      entry.partId ? db.parts.get(entry.partId) : undefined,
      db.plans.bulkGet(entry.plans), db.photos.bulkGet([...new Set([...entry.photos, ...entry.measure?.photos.map(photo => photo.photoId) ?? []])]),
      db.docs.bulkGet(entry.docs),
    ])
    if (entry.buildingId && building?.projectId !== project.id ||
        entry.partId && (part?.projectId !== project.id || part.buildingId !== entry.buildingId) ||
        attachments.flat().some(row => row?.projectId !== project.id)) {
      throw new Error('Bitte die fehlende Anlage oder ungültige Zuordnung entfernen.')
    }
    const saved = { ...entry, unit: item.unit, revision: entry.revision + 1 }
    if (entry.measure) {
      const no = persisted?.measure?.no ?? project.counter
      saved.measure = { ...entry.measure, no }
      if (!persisted?.measure?.no) await db.projects.update(project.id, { counter: no + 1 })
    }
    await db.entries.put(saved)
    await db.drafts.delete(saved.id)
    return saved
  })
}
export async function discardDraft(id: string, revision: number) {
  await db.transaction('rw', db.drafts, async () => {
    const draft = await db.drafts.get(id)
    if ((draft?.revision ?? 0) !== revision) throw new Error('Dieser Entwurf wurde in einem anderen Fenster geändert.')
    await db.drafts.delete(id)
  })
}
