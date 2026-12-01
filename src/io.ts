import { backupFormat, backupSchema } from './backup-schema'
import { db, docParts, readData, tables, type Data, type Project, type Row } from './model'

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
export function jsonFile(value: unknown, name: string) {
  download(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }), name)
}
export function csvFile(rows: unknown[][], name: string) {
  const quoted = (value: unknown) => {
    const cell = String(value ?? '')
    return '"' + (/^[=+@\-\t\r]/.test(cell) && typeof value !== 'number' ? "'" : '') + cell.replaceAll('"', '""') + '"'
  }
  download(new Blob(['\ufeff' + rows.map(row => row.map(quoted).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), name)
}
type EncodedFile = Omit<Data['files'][number], 'blob'> & { mime: string; base64: string }
type Backup = { format: string; project: Project; data: Omit<Data, 'files'> & { files: EncodedFile[] } }
export async function makeBackup(projectId: string): Promise<Backup> {
  const [project, data] = await db.transaction('r', db.tables, () => Promise.all([db.projects.get(projectId), readData(projectId)]))
  if (!project) throw new Error('Das Bauvorhaben fehlt.')
  const files = await Promise.all(data.files.map(async ({ blob, ...file }) => {
    const bytes = new Uint8Array(await blob.arrayBuffer())
    let binary = ''
    for (let offset = 0; offset < bytes.length; offset += 16384) binary += String.fromCharCode(...bytes.subarray(offset, offset + 16384))
    return { ...file, mime: blob.type, base64: btoa(binary) }
  }))
  return { format: backupFormat, project, data: { ...data, files } }
}
export function decodeBackup(raw: unknown) {
  if (!raw || typeof raw !== 'object' || !('format' in raw) || raw.format !== backupFormat) {
    throw new Error('Sicherungsformat nicht unterstützt. Erwartet wird ' + backupFormat + '.')
  }
  const parsed = backupSchema.safeParse(raw)
  if (!parsed.success) throw new Error('Ungültige Sicherung bei ' + parsed.error.issues[0]?.path.join('.') + '.')
  const { project, data: incoming } = parsed.data
  const ids = new Map<string, Set<string>>()
  for (const key of tables) {
    const seen = new Set<string>()
    for (const row of incoming[key]) {
      if (row.projectId !== project.id || seen.has(row.id)) throw new Error('Ungültige ID oder Fremdzuordnung in ' + key + '.')
      seen.add(row.id)
    }
    ids.set(key, seen)
  }
  const files = incoming.files.map(({ mime, base64, ...file }) => {
    return { ...file, blob: new Blob([Uint8Array.from(atob(base64), char => char.charCodeAt(0))], { type: mime }) }
  })
  const data = { ...incoming, files }
  const check = (table: keyof Data, values: string[], optional = false) => {
    if (!Array.isArray(values) || values.some(id => typeof id !== 'string' || !(optional && id === '') && !ids.get(table)?.has(id))) {
      throw new Error('Ungültige Zuordnung zu ' + table + '.')
    }
  }
  const measureNos = new Set<number>()
  for (const plan of data.plans) {
    check('buildings', plan.buildingIds); check('parts', plan.partIds)
    if (!Array.isArray(plan.revisions) || !plan.revisions.some(r => r.id === plan.active) ||
      new Set(plan.revisions.map(r => r.id)).size !== plan.revisions.length) throw new Error('Ungültige Planrevision.')
    check('files', plan.revisions.map(r => r.fileId))
  }
  for (const part of data.parts) check('buildings', [part.buildingId])
  for (const marker of data.markers) {
    check('plans', [marker.planId]); check(marker.target === 'part' ? 'parts' : 'buildings', [marker.targetId])
  }
  for (const change of data.changes) {
    check('plans', [change.planId]); check('parts', [change.partId], true)
  }
  const buildingFor = new Map(data.parts.map(part => [part.id, part.buildingId]))
  const lvItems = new Set(data.lv.filter(row => row.kind === 'item').map(row => row.id))
  for (const photo of data.photos) {
    check('files', [photo.fileId]); check('parts', [photo.partId], true); check('buildings', [photo.buildingId], true)
    if (photo.partId && buildingFor.get(photo.partId) !== photo.buildingId) throw new Error('Foto mit unpassender Bauwerkszuordnung.')
  }
  for (const doc of data.docs) {
    check('files', [doc.fileId]); check('parts', docParts(doc))
  }
  for (const [entry, draft] of [...data.entries.map(entry => [entry, false] as const), ...data.drafts.map(draft => [draft.entry, draft] as const)]) {
    if (entry.projectId !== project.id || draft && draft.id !== entry.id) throw new Error('Ungültiger Leistungsentwurf.')
    check('slips', [entry.slipId], !!draft)
    if ((!draft || entry.lvId) && !lvItems.has(entry.lvId)) throw new Error('Ungültige LV-Position in einer Leistung.')
    check('buildings', [entry.buildingId], true); check('parts', [entry.partId], true)
    if (entry.partId && buildingFor.get(entry.partId) !== entry.buildingId) throw new Error('Leistung mit unpassender Bauwerkszuordnung.')
    check('plans', entry.plans); check('photos', entry.photos); check('docs', entry.docs)
    if (entry.measure) {
      check('photos', entry.measure.photos.map(photo => photo.photoId))
      if (!draft) {
        const no = entry.measure.no
        if (!no || !Number.isSafeInteger(no) || no < 1 || no >= project.counter || measureNos.has(no)) throw new Error('Ungültige Feldaufmaßnummer.')
        measureNos.add(no)
      }
    }
  }
  return { project, data }
}
export async function restoreProject(project: Project, data: Data, overwrite = false) {
  await db.transaction('rw', db.tables, async () => {
    if (await db.projects.get(project.id) && !overwrite) throw new Error('Das Bauvorhaben existiert bereits.')
    for (const key of tables) {
      const table = db[key] as unknown as import('dexie').Table<Row, string>
      const conflicts = await table.bulkGet(data[key].map(row => row.id))
      if (conflicts.some(row => row && row.projectId !== project.id)) throw new Error('ID-Kollision mit einem anderen Bauvorhaben.')
      if (overwrite) await table.where('projectId').equals(project.id).delete()
      await table.bulkAdd(data[key])
    }
    await db.projects.put({ ...project, trashed: false })
  })
}
