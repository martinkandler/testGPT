import { z } from 'zod'

const text = z.string()
const id = text.min(1)
const real = z.number().finite()
const revision = z.number().int().nonnegative()
const natural = z.number().int().positive()
const ids = z.array(id)
const row = z.object({ id, projectId: id })
const shape = z.object({
  id, tool: z.enum(['free', 'line', 'rect', 'circle', 'arrow', 'text']),
  points: z.array(z.object({ x: real, y: real })).min(1),
  color: text, width: real.positive(), opacity: real.min(0).max(1), fill: text.optional(), text: text.optional(),
})
const shapes = z.array(shape)
const building = row.extend({ name: text, short: text.max(5), description: text })
const entry = row.extend({
  slipId: text, lvId: text, buildingId: text, partId: text, date: text, description: text,
  basis: text, quantity: text, unit: text, status: text, notes: text, plans: ids, photos: ids, docs: ids, revision,
  measure: z.object({ no: natural.optional(), trade: text, dimensions: text, calculation: text, shapes,
    photos: z.array(z.object({ id, photoId: id, x: real, y: real, width: real.positive(), height: real.positive() })),
  }).optional(),
})
const marker = row.extend({
  planId: id, page: natural, target: z.enum(['building', 'part']), targetId: id, shape: z.enum(['pin', 'polygon']),
  points: z.array(z.object({ x: real.min(0).max(1), y: real.min(0).max(1) })),
  color: text, opacity: real.min(0).max(1), pinStyle: z.enum(['point', 'diamond']).optional(),
}).refine(value => value.shape === 'pin' ? value.points.length === 1 : value.points.length >= 3)
const catalog = z.object({ parts: z.array(text).optional(), docs: z.array(text).optional(), plans: z.array(text).optional() })

export const backupFormat = 'sbau.akte-independent-1'
export const backupSchema = z.object({
  format: z.literal(backupFormat),
  project: z.object({ id, name: text.min(1), cost: text, contract: text, client: text, contractor: text, place: text, start: text, end: text,
    contact: text, description: text, notes: text, counter: natural, trashed: z.boolean().optional(), demo: z.boolean().optional(), exercise: revision.optional(),
    theme: z.enum(['auto', 'light', 'dark']), categories: catalog, hidden: catalog,
    docTypes: z.array(z.object({ name: text, group: z.number().int().min(-1).max(5), archived: z.boolean().optional() })),
  }),
  data: z.object({
    buildings: z.array(building),
    parts: z.array(building.extend({ buildingId: id, category: text, checks: z.record(z.boolean()) })),
    plans: z.array(row.extend({ name: text, no: text, type: text, status: text, category: text, buildingIds: ids, partIds: ids,
      revisions: z.array(z.object({ id, name: text, date: text, fileId: id })).min(1), active: id })),
    markers: z.array(marker),
    changes: z.array(row.extend({ planId: id, page: natural, no: text, name: text, description: text, date: text, status: text,
      partId: text, categories: z.array(text), shapes, hidden: z.boolean().optional() })),
    files: z.array(row.extend({ name: text, date: text, mime: text, base64: text })),
    photos: z.array(row.extend({ name: text, description: text, date: text, place: text, buildingId: text, partId: text, category: text, fileId: id, shapes })),
    docs: z.array(row.extend({ name: text, type: text, category: text, partIds: ids.default([]), partId: id.optional(), fileId: id, date: text })),
    lv: z.array(row.extend({ contract: text, oz: id, parent: text, kind: z.enum(['title', 'subtitle', 'item']), name: text, long: text,
      unit: text, quantity: real, price: real, archived: z.boolean().optional(), order: revision })),
    imports: z.array(row.extend({ contract: text, fileName: text, date: text, count: revision })),
    slips: z.array(row.extend({ name: text, start: text, end: text, status: z.enum(['Entwurf', 'Übergeben', 'Abgeschlossen']) })),
    entries: z.array(entry),
    drafts: z.array(row.extend({ entry, updated: text, revision: natural })),
  }),
})
