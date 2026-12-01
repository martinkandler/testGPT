import JSZip from 'jszip'
import { db, parseQuantity, today, uid, type Lv } from './model'

type Imported = Omit<Lv, 'id' | 'projectId' | 'contract'>
const elements = (node: Element, names: string[]) => Array.from(node.children).filter(child => names.includes(child.localName))
const descendants = (node: Element, ...names: string[]) => Array.from(node.getElementsByTagName('*')).filter(child => names.includes(child.localName))
const field = (node: Element, ...names: string[]) => elements(node, names)[0]?.textContent?.trim() ?? ''
const content = (node?: Element) => (node?.textContent ?? '').replace(/\s+/g, ' ').trim()

export function readGaeb(xml: string): Imported[] {
  const root = new DOMParser().parseFromString(xml, 'application/xml').documentElement
  if (root.localName === 'parsererror' || root.getElementsByTagName('parsererror').length) throw new Error('Die XML-Datei ist ungültig.')
  const body = descendants(root, 'BoQBody')[0]
  if (!body) throw new Error('Kein GAEB-Leistungsverzeichnis (BoQBody) gefunden.')
  const result: Imported[] = []
  function traverse(node: Element, parent = '', depth = 0) {
    for (const child of Array.from(node.children)) {
      if (child.localName === 'BoQCtgy') {
        const segment = child.getAttribute('RNoPart') || child.getAttribute('ID') || String(result.length + 1)
        const oz = parent ? parent + '.' + segment : segment
        result.push({ oz, parent, kind: depth ? 'subtitle' : 'title', name: field(child, 'LblTx') || oz, long: '', unit: '', quantity: 0, price: 0, order: result.length })
        traverse(child, oz, depth + 1)
      } else if (child.localName === 'Item') {
        const segment = child.getAttribute('RNoPart') || child.getAttribute('ID') || String(result.length + 1)
        const oz = field(child, 'OZ') || (parent ? parent + '.' + segment : segment)
        const short = descendants(child, 'OutlineText', 'ShortText')[0]
        const long = descendants(child, 'DetailTxt', 'CompleteText')[0]
        const quantity = field(child, 'Qty', 'Quantity')
        const price = field(child, 'UP', 'UnitPrice')
        result.push({ oz, parent, kind: 'item', name: content(short) || oz, long: content(long), unit: field(child, 'QU', 'Unit'),
          quantity: quantity ? Number(quantity) : 0, price: price ? Number(price) : 0, order: result.length })
      } else if (['BoQBody', 'Itemlist', 'ItemList', 'BoQCtgyList'].includes(child.localName)) {
        traverse(child, parent, depth)
      }
    }
  }
  traverse(body)
  return result
}
function csvRows(text: string): string[][] {
  const clean = text.replace(/^\ufeff/, '')
  const header = clean.split(/\r?\n/, 1)[0].replace(/"(?:[^"]|"")*"/g, '')
  const delimiter = [';', '\t', ','].sort((a, b) => header.split(b).length - header.split(a).length)[0]
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < clean.length; i++) {
    const char = clean[i]
    if (char === '"') {
      if (quoted && clean[i + 1] === '"') { cell += '"'; i++ }
      else if (quoted || !cell) quoted = !quoted
      else cell += char
    } else if (!quoted && char === delimiter) {
      row.push(cell); cell = ''
    } else if (!quoted && (char === '\n' || char === '\r')) {
      if (char === '\r' && clean[i + 1] === '\n') i++
      row.push(cell); rows.push(row); row = []; cell = ''
    } else cell += char
  }
  if (quoted) throw new Error('Nicht geschlossenes Anführungszeichen in der CSV-Datei.')
  if (cell || row.length) rows.push([...row, cell])
  return rows
}
const normalize = (value: unknown) => String(value ?? '').toLocaleLowerCase('de-DE').replace(/[^a-zäöüß]/g, '')
function fromGrid(grid: unknown[][]): Imported[] {
  const [header, ...rows] = grid
  if (!header) return []
  const headers = header.map(normalize)
  const index = (...keys: string[]) => headers.findIndex(name => keys.includes(name))
  const ozAt = index('oz', 'ordnungszahl', 'position', 'positionsnummer')
  if (ozAt < 0) throw new Error('Spalte OZ fehlt in der ersten Zeile.')
  const value = (row: unknown[], ...keys: string[]) => row[index(...keys)]
  const txt = (row: unknown[], ...keys: string[]) => String(value(row, ...keys) ?? '').trim()
  const numeric = (row: unknown[], ...keys: string[]) => {
    const item = value(row, ...keys)
    return typeof item === 'number' ? item : item ? parseQuantity(String(item)) : 0
  }
  const result: Imported[] = []
  for (const row of rows) {
    const oz = String(row[ozAt] ?? '').trim().replace(/\.$/, '')
    if (!oz) continue
    const unit = txt(row, 'einheit', 'me', 'mengeneinheit')
    const classification = txt(row, 'typ', 'zeilentyp').toLowerCase()
    const kind = classification === 'titel' || classification === 'title' ? 'title'
      : classification === 'untertitel' || classification === 'subtitle' ? 'subtitle' : 'item'
    result.push({ oz, parent: txt(row, 'übergeordnet', 'parent', 'elternoz'), kind,
      name: txt(row, 'kurztext', 'bezeichnung', 'text') || oz, long: txt(row, 'langtext', 'beschreibung'), unit,
      quantity: numeric(row, 'vertragsmenge', 'menge'), price: numeric(row, 'einheitspreis', 'ep', 'preis'), order: result.length })
  }
  const headersByOz = result.filter(row => row.kind !== 'item').sort((a, b) => b.oz.length - a.oz.length)
  return result.map(row => ({ ...row, parent: row.parent || headersByOz.find(title => row.oz.startsWith(title.oz + '.'))?.oz || '' }))
}
function decodeXml(bytes: Uint8Array) {
  const declaration = new TextDecoder().decode(bytes.subarray(0, 256))
  const bom = bytes[0] === 255 && bytes[1] === 254 ? 'utf-16le'
    : bytes[0] === 254 && bytes[1] === 255 ? 'utf-16be'
    : bytes[1] === 0 ? 'utf-16le' : bytes[0] === 0 ? 'utf-16be' : undefined
  const encoding = bom ?? declaration.match(/encoding=["']([^"']+)["']/i)?.[1] ?? 'utf-8'
  return new TextDecoder(encoding).decode(bytes)
}
export async function importPreview(file: File) {
  const extension = file.name.split('.').pop()?.toLowerCase()
  let rows: Imported[]
  if (extension === 'csv') rows = fromGrid(csvRows(await file.text()))
  else if (extension === 'xlsx') {
    const XLSX = await import('xlsx')
    const book = XLSX.read(await file.arrayBuffer(), { type: 'array' })
    const sheet = book.Sheets[book.SheetNames[0]]
    if (!sheet) throw new Error('Das Arbeitsbuch enthält kein Tabellenblatt.')
    const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' })
    const code = grid[0]?.map(normalize).findIndex(value => ['oz', 'ordnungszahl', 'position', 'positionsnummer'].includes(value)) ?? -1
    if (code >= 0) {
      const formatted = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '', raw: false })
      grid.forEach((row, i) => { if (i > 0) row[code] = formatted[i]?.[code] ?? row[code] })
    }
    rows = fromGrid(grid)
  } else if (['ribx81', 'x81', 'x83', 'x84', 'xml'].includes(extension ?? '')) {
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (bytes[0] === 80 && bytes[1] === 75) {
      const zip = await JSZip.loadAsync(bytes)
      const candidates = Object.values(zip.files).filter(item => !item.dir && /\.(xml|x81|x83|x84|ribx81)$/i.test(item.name))
      let parsed: Imported[] | undefined
      for (const candidate of candidates) {
        try {
          const result = readGaeb(decodeXml(await candidate.async('uint8array')))
          if (result.some(row => row.kind === 'item')) { parsed = result; break }
        } catch { continue }
      }
      if (!parsed) throw new Error('Im Container wurde kein lesbares GAEB-XML gefunden.')
      rows = parsed
    } else {
      rows = readGaeb(decodeXml(bytes))
    }
  } else throw new Error('Bitte CSV, XLSX oder GAEB DA XML wählen.')
  if (!rows.some(row => row.kind === 'item')) throw new Error('Keine Positionen gefunden.')
  const warnings: string[] = []
  const seen = new Set<string>()
  for (const row of rows) {
    if (seen.has(row.oz)) throw new Error('Doppelte OZ: ' + row.oz)
    seen.add(row.oz)
    if (!Number.isFinite(row.quantity) || !Number.isFinite(row.price)) throw new Error('Ungültige Menge oder ungültiger Preis in OZ ' + row.oz)
    if (row.kind === 'item' && !row.unit) warnings.push(row.oz + ': Einheit fehlt.')
  }
  const titles = new Map(rows.filter(row => row.kind !== 'item').map(row => [row.oz, row]))
  for (const row of rows) {
    const parents = new Set([row.oz])
    let parent = row.parent
    while (titles.has(parent)) {
      if (parents.has(parent)) throw new Error('Zyklische Titelzuordnung bei OZ ' + row.oz)
      parents.add(parent)
      parent = titles.get(parent)?.parent ?? ''
    }
    if (row.parent && !titles.has(row.parent)) warnings.push(row.oz + ': Übergeordneter Titel fehlt.')
  }
  return { rows, warnings }
}
export async function replaceLv(projectId: string, contract: string, fileName: string, rows: Imported[]) {
  await db.transaction('rw', db.lv, db.entries, db.drafts, db.imports, async () => {
    const [existing, entries, drafts] = await Promise.all([
      db.lv.where('projectId').equals(projectId).filter(row => row.contract === contract).toArray(),
      db.entries.where('projectId').equals(projectId).toArray(), db.drafts.where('projectId').equals(projectId).toArray(),
    ])
    const references = new Set([...entries.map(entry => entry.lvId), ...drafts.map(draft => draft.entry.lvId)])
    const matched = new Map(existing.map(row => [row.oz + ':' + (row.kind === 'item'), row]))
    const next = rows.map(row => ({ ...row, projectId, contract, id: matched.get(row.oz + ':' + (row.kind === 'item'))?.id ?? uid() }))
    const kept = new Set(next.map(row => row.id))
    for (const old of existing.filter(row => !kept.has(row.id))) {
      if (references.has(old.id)) await db.lv.update(old.id, { archived: true })
      else await db.lv.delete(old.id)
    }
    await db.lv.bulkPut(next)
    await db.imports.add({ id: uid(), projectId, contract, fileName, date: today(), count: next.length })
  })
}
