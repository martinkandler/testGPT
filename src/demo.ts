import { asset, db, demoId, emptyProject, newEntry, type Building, type Data, type Lv, type Part, type Shape } from './model'
import { restoreProject } from './io'

const date = '2026-06-18'
const row = (id: string) => ({ id: 'demo-' + id, projectId: demoId })
const main = 'Hauptvertrag'
const plans = [
  'Lageplan und Fundament West', 'Schalplan Widerlager West', 'Bewehrung Fundament West', 'Schalplan Widerlager Ost',
  'Bewehrung Fundament Ost', 'Stahlüberbau Gesamtansicht', 'Lagerdetail', 'Flügelwände', 'Entwässerungsplan',
  'Gleisachsen', 'Straßenquerschnitt', 'Abdichtungsdetail',
]
const buildingNames = ['Widerlager West', 'Widerlager Ost', 'Stahlüberbau', 'Verkehrsanlagen']
const partsSource = [
  ['F01', 'Fundament West', 0, 'Ingenieurbau'], ['W01', 'Widerlagerwand West', 0, 'Ingenieurbau'], ['FW1', 'Flügelwand Nord West', 0, 'Ingenieurbau'],
  ['FW2', 'Flügelwand Süd West', 0, 'Ingenieurbau'], ['F02', 'Fundament Ost', 1, 'Ingenieurbau'], ['W02', 'Widerlagerwand Ost', 1, 'Ingenieurbau'],
  ['FO1', 'Flügelwand Nord Ost', 1, 'Ingenieurbau'], ['FO2', 'Flügelwand Süd Ost', 1, 'Ingenieurbau'],
  ['T01', 'Hauptträger Nord', 2, 'Stahlbau'], ['T02', 'Hauptträger Süd', 2, 'Stahlbau'], ['Q01', 'Querträger', 2, 'Stahlbau'],
  ['L01', 'Lager West', 2, 'Ingenieurbau'], ['L02', 'Lager Ost', 2, 'Ingenieurbau'], ['G01', 'Gleis 1', 3, 'Gleisbau'],
  ['G02', 'Gleis 2', 3, 'Gleisbau'], ['E01', 'Entwässerung West', 3, 'Entwässerung'], ['S01', 'Straßenanschluss', 3, 'Außenanlagen'],
  ['A01', 'Abdichtung Überbau', 2, 'Ingenieurbau'],
] as const
const lvs: [string, Lv['kind'], string, string, string, number, number, string?][] = [
  ['01', 'title', 'Ingenieurbau', '', '', 0, 0],
  ['01.01', 'subtitle', 'Widerlager und Fundamente', '01', '', 0, 0],
  ['01.01.0010', 'item', 'Fundamentbeton C30/37', '01.01', 'm³', 168, 189.5],
  ['01.01.0020', 'item', 'Beton Widerlagerwand', '01.01', 'm³', 75, 235],
  ['01.02', 'subtitle', 'Flügelwände', '01', '', 0, 0],
  ['01.02.0010', 'item', 'Schalung Flügelwand', '01.02', 'm²', 144, 58.2],
  ['02', 'title', 'Stahlüberbau', '', '', 0, 0],
  ['02.01', 'subtitle', 'Stahlbau und Lager', '02', '', 0, 0],
  ['02.01.0010', 'item', 'Hauptträger montieren', '02.01', 't', 82, 4520],
  ['02.01.0020', 'item', 'Brückenlager einsetzen', '02.01', 'St', 4, 3210],
  ['03', 'title', 'Verkehrsanlagen', '', '', 0, 0],
  ['03.01', 'subtitle', 'Entwässerung', '03', '', 0, 0],
  ['03.01.0010', 'item', 'Drainage DN 100 verlegen', '03.01', 'm', 62, 53.8],
  ['99.0010', 'item', 'Einmessprotokoll', '', 'St', 1, 180],
  ['01', 'title', 'Anpassung Baugrund', '', '', 0, 0, 'NT 01 · Baugrund'],
  ['01.01', 'subtitle', 'Geotechnik', '01', '', 0, 0, 'NT 01 · Baugrund'],
  ['01.01.0010', 'item', 'Bodenaustausch West', '01.01', 'm³', 14, 72.1, 'NT 01 · Baugrund'],
  ['01', 'title', 'Ergänzung Entwässerung', '', '', 0, 0, 'NT 02 · Entwässerung'],
  ['01.0010', 'item', 'Zusätzlicher Revisionsschacht', '01', 'St', 1, 970, 'NT 02 · Entwässerung'],
]
const photoNames = ['Bewehrung und Schalung Fundament West', 'Betonage Fundament West', 'Bewehrungsdetail am Widerlager West',
  'Widerlager Ost im Bau', 'Stahlüberbau und Montagekran', 'Fundament West nach der Betonage']
const docNames = [['betonpruefung.pdf', 'Frischbetonprüfung C30/37 · F01', 'Frischbetonprüfung', 'Beton/Prüfung'],
  ['lieferschein.pdf', 'Lieferschein L-016 · 8,00 m³ Einzellieferung', 'Lieferschein', 'Beton/Lieferung'],
  ['feldaufmass.pdf', 'Muster Feldaufmaß Nr. 1 · F01', 'Feldaufmaß', 'Beton/Prüfung']]
const fileId = (name: string) => row('file-' + name).id
const id = (kind: string, index: number) => row(kind + '-' + index).id
const pad = (index: number) => String(index).padStart(2, '0')
const shape = (key: string, tool: Shape['tool'], x: number, y: number, xx: number, yy: number): Shape => ({
  id: row('shape-' + key).id, tool, points: [{ x, y }, { x: xx, y: yy }], color: '#c33432', width: 3, opacity: 0.9,
})
export async function makeDemo(force = false) {
  const existing = await db.projects.get(demoId)
  if (existing && !force) {
    if (existing.trashed) await db.projects.update(demoId, { trashed: false })
    return demoId
  }
  const project = { ...emptyProject(), id: demoId, name: 'EÜ Lindenstraße – Neustadt', cost: 'MUSTER-001',
    contract: 'ELN-MUSTER-2026', client: 'Stadt Neustadt (fiktiv)', contractor: 'Musterbau Ingenieurbau', place: 'Neustadt',
    start: '2026-05-04', end: '2026-11-30', contact: 'Muster-Bauleitung',
    description: 'Fiktives Übungsprojekt zum Ersatzneubau einer Eisenbahnüberführung über die Lindenstraße.',
    notes: 'Alle Personen, Zuordnungen, Fotos, Mengen, Preise und Unterlagen sind fiktive Beispieldaten.',
    demo: true, counter: 9, docTypes: [...emptyProject().docTypes, { name: 'Feldaufmaß', group: -1 }] }
  const buildingDescriptions = ['Westliches Widerlager mit Fundament, Wand und Flügelwänden.', 'Östliches Widerlager mit Fundament und Flügelwänden.',
    'Stahlträger mit Querträgern und Lagern.', 'Gleis, Straßenanschluss und Entwässerung.']
  const buildings: Building[] = buildingNames.map((name, i) => ({ ...row('building-' + i), name, short: ['WL-W', 'WL-O', 'ÜB', 'VA'][i], description: buildingDescriptions[i] }))
  const parts: Part[] = partsSource.map(([short, name, building, category], i): Part => ({ ...row('part-' + i), name: short + ' – ' + name, short,
    description: i === 0 ? 'Stahlbeton C30/37. 14,00 m × 5,00 m × 1,20 m = 84,00 m³.' : 'Fiktives Bauteil der EÜ Lindenstraße.',
    buildingId: buildings[building].id, category, checks: i === 0 ? { 0: true, 1: true, 2: true } : {} }))
  const assetNames = [...plans.map((_, i) => 'plan-' + pad(i + 1) + '.pdf'), 'plan-01-vorabzug.pdf', 'bildplan.png',
    ...photoNames.map((_, i) => 'foto-' + pad(i + 1) + '.jpg'), ...docNames.map(row => row[0])]
  const files = await Promise.all(assetNames.map(async name => {
    const response = await fetch(asset('demo/' + name))
    if (!response.ok) throw new Error('Musterdatei fehlt: ' + name)
    const raw = await response.arrayBuffer()
    const mime = name.endsWith('.pdf') ? 'application/pdf' : name.endsWith('.png') ? 'image/png' : 'image/jpeg'
    return { id: fileId(name), projectId: demoId, name, date, blob: new Blob([raw], { type: mime }) }
  }))
  const planPartIndices = [[0, 1, 4, 5], [0, 1, 2, 3], [0], [4, 5, 6, 7], [4], [8, 9, 10], [11, 12], [2, 3, 6, 7], [15], [13, 14], [16], [17]]
  const demoPlans: Data['plans'] = plans.map((name, i) => {
    const partIds = planPartIndices[i].map(index => parts[index].id)
    const buildingIds = [...new Set(parts.filter(part => partIds.includes(part.id)).map(part => part.buildingId))]
    return { ...row('plan-' + i), name, no: 'ELN-' + pad(i + 1), type: i === 0 ? 'Übersichtsplan' : i === 1 || i === 3 || i === 5 ? 'Bauwerksplan' : i === 6 || i === 11 ? 'Detailplan' : 'Bauteilplan',
      status: 'Freigegeben', category: i === 0 ? 'Planung/Übersicht' : i === 2 || i === 4 ? 'Planung/Bewehrung' : 'Planung/Schalung',
      buildingIds, partIds, active: id('revision', i), revisions: [
        ...(i === 0 ? [{ id: row('revision-v0').id, name: 'V0 · archivierter Vorabzug', date: '2026-05-12', fileId: fileId('plan-01-vorabzug.pdf') }] : []),
        { id: id('revision', i), name: '01', date, fileId: fileId('plan-' + pad(i + 1) + '.pdf') },
      ] }
  })
  demoPlans.push({ ...row('plan-raster'), name: 'Rasterplan Baustelleneinrichtung', no: 'ELN-B01', type: 'Übersichtsplan', status: 'Freigegeben',
    category: 'Planung/Übersicht', buildingIds: [buildings[0].id], partIds: [parts[0].id], active: row('revision-raster').id,
    revisions: [{ id: row('revision-raster').id, name: '00', date, fileId: fileId('bildplan.png') }] })
  const photoParts = [0, 0, 1, 4, 8, 0]
  const photos: Data['photos'] = photoNames.map((name, i) => {
    const part = parts[photoParts[i]]
    return { ...row('photo-' + i), name, partId: part.id, buildingId: part.buildingId, category: part.category, fileId: fileId('foto-' + pad(i + 1) + '.jpg'),
      date: i === 0 ? '2026-06-17' : date, place: 'EÜ Lindenstraße, Neustadt', description: 'Fiktive, synthetisch erzeugte Baustellenaufnahme.',
      shapes: i === 2 ? [shape('photo-3', 'arrow', 0.29, 0.25, 0.47, 0.48)] : [] }
  })
  const docs: Data['docs'] = docNames.map(([name, label, type, category], i) => ({ ...row('doc-' + i), name: label, fileId: fileId(name), type, category, date,
    partIds: i === 0 ? [parts[0].id, parts[1].id] : [parts[0].id] }))
  const lv = lvs.map(([oz, kind, name, parent, unit, quantity, price, contract = main], order) => ({
    ...row('lv-' + order), oz, kind, name, parent, unit, quantity, price, contract, order, long: kind === 'item' ? name + ' gemäß fiktiver Leistungsbeschreibung.' : '',
  }))
  const slips: Data['slips'] = [
    { ...row('slip-0'), name: 'AZ 01 · Juni 2026', status: 'Übergeben', start: '2026-06-01', end: '2026-06-30' },
    { ...row('slip-1'), name: 'AZ 02 · Juli 2026', status: 'Entwurf', start: '2026-07-01', end: '2026-07-31' },
  ]
  const marker = (key: number, page: number, target: 'part' | 'building', targetId: string, points: number[][]): Data['markers'][number] => ({
    ...row('marker-' + key), planId: demoPlans[0].id, page, target, targetId, shape: points.length > 1 ? 'polygon' : 'pin',
    points: points.map(([x, y]) => ({ x, y })), color: target === 'part' ? '#2563eb' : '#167449', opacity: 0.92,
  })
  const entries = [
    [0, 2, '84,00'], [1, 3, '25,00'], [2, 5, '36,00'], [4, 2, '84,00'],
    [5, 3, '28,00'], [8, 8, '42,00'], [11, 9, '2,00'], [15, 12, '38,00'],
  ].map(([partIndex, lvIndex, quantity], i) => {
    const part = parts[Number(partIndex)], item = lv[Number(lvIndex)]
    const no = i + 1
    const plan = demoPlans.find(candidate => candidate.partIds.includes(part.id))
    const entryId = id('entry', i)
    return newEntry(demoId, { id: entryId, slipId: slips[i < 4 ? 0 : 1].id, lvId: item.id,
      buildingId: part.buildingId, partId: part.id, date: i < 4 ? date : '2026-07-16', description: item.name, basis: 'Feldaufmaß Nr. ' + no,
      quantity: String(quantity), unit: item.unit, status: i < 4 ? 'Übergeben' : 'Erfasst', plans: plan ? [plan.id] : [],
      photos: i === 0 ? [photos[0].id, photos[1].id] : photos.filter(photo => photo.partId === part.id).map(photo => photo.id).slice(0, 1),
      docs: i === 0 ? docs.map(doc => doc.id) : [], revision: 1,
      measure: { no, trade: part.category, dimensions: i === 0 ? 'Länge 14,00 m · Breite 5,00 m · Dicke 1,20 m' : 'Fiktives Teilaufmaß ' + no,
        calculation: i === 0 ? '14,00 × 5,00 × 1,20 = 84,00 m³' : quantity + ' ' + item.unit, shapes: [shape('measure-' + no, 'rect', 0.53, 0.25, 0.91, 0.71)],
        photos: i === 0 ? [{ id: row('sketch-img').id, photoId: photos[0].id, x: 0.06, y: 0.09, width: 0.42, height: 0.443 }] : [] },
    })
  })
  const data: Data = { buildings, parts, plans: demoPlans, files, photos, docs, lv, entries, slips, drafts: [],
    imports: [{ ...row('lv-import'), contract: main, fileName: 'Fiktives Muster-LV', date, count: lv.filter(row => row.contract === main).length }],
    markers: [
      marker(1, 1, 'building', buildings[0].id, [[0.21, 0.33], [0.35, 0.33], [0.35, 0.61], [0.21, 0.61]]),
      marker(2, 1, 'building', buildings[1].id, [[0.67, 0.33], [0.83, 0.33], [0.83, 0.61], [0.67, 0.61]]),
      marker(3, 1, 'part', parts[0].id, [[0.29, 0.52]]),
      marker(4, 2, 'part', parts[0].id, [[0.43, 0.51]]),
      marker(5, 2, 'part', parts[0].id, [[0.25, 0.38], [0.64, 0.38], [0.64, 0.59], [0.25, 0.59]]),
      { ...marker(6, 1, 'part', parts[0].id, [[0.53, 0.55]]), planId: demoPlans[12].id },
    ],
    changes: [{ ...row('change-0'), planId: demoPlans[0].id, page: 2, no: 'BÄ-001', name: 'Aussparung Einbauteil F01', description: 'Lage und Abmessungen zur Dokumentation markiert.',
      date, status: 'Geprüft', partId: parts[0].id, categories: ['Ingenieurbau'], shapes: [shape('change-1', 'rect', 0.53, 0.47, 0.57, 0.52), shape('change-2', 'arrow', 0.7, 0.62, 0.57, 0.52),
        { ...shape('change-3', 'text', 0.67, 0.65, 0.67, 0.65), text: 'Aussparung' }] }],
  }
  try {
    await restoreProject(project, data, force)
  } catch (error) {
    if (force || !(await db.projects.get(demoId))) throw error
  }
  return demoId
}
