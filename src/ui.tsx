import { cloneElement, createContext, isValidElement, useContext, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X, ChevronDown, type LucideIcon } from 'lucide-react'
import type { Data, Project } from './model'

export type Dialogs = { alert: (message: string) => Promise<void>; confirm: (message: string, label?: string) => Promise<boolean>; ask: (message: string, value?: string) => Promise<string | null> }
const DialogContext = createContext<Dialogs | null>(null)
export const useDialogs = () => useContext(DialogContext)!
type Question = { message: string; kind: string; label?: string; initial?: string; done: (value: string | null) => void }
export function DialogProvider({ children }: { children: ReactNode }) {
  const [question, setQuestion] = useState<Question>()
  const open = (message: string, kind: string, initial?: string, label?: string) => new Promise<string | null>(done => setQuestion({ message, kind, initial, label, done }))
  const close = (value: string | null) => { question?.done(value); setQuestion(undefined) }
  return <DialogContext.Provider value={{
    alert: async message => { await open(message, 'alert') },
    confirm: async (message, label) => (await open(message, 'confirm', undefined, label)) !== null,
    ask: (message, initial) => open(message, 'ask', initial),
  }}>{children}{question && <Modal title={question.kind === 'alert' ? 'Hinweis' : question.kind === 'ask' ? question.message : 'Bitte bestätigen'} onClose={() => close(null)}>
    <form onSubmit={event => { event.preventDefault(); close(String(new FormData(event.currentTarget).get('answer') ?? '')) }}>
      {question.kind === 'ask' ? <Field label="Eingabe"><input name="answer" defaultValue={question.initial} required autoFocus /></Field> : <p>{question.message}</p>}
      <div className="actions">{question.kind !== 'alert' && <button type="button" onClick={() => close(null)}>Abbrechen</button>}
        <button className="primary">{question.label ?? (question.kind === 'confirm' ? 'Bestätigen' : 'OK')}</button></div>
    </form>
  </Modal>}</DialogContext.Provider>
}
export function Modal({ title, children, onClose, wide }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const heading = useId()
  useEffect(() => { ref.current?.showModal() }, [])
  return createPortal(<dialog ref={ref} aria-labelledby={heading} className={wide ? 'wide' : ''} onCancel={event => { event.preventDefault(); onClose() }}>
    <div className="modal-head"><h2 id={heading}>{title}</h2><IconButton icon={X} title="Schließen" onClick={onClose}/></div>{children}
  </dialog>, document.body)
}
export function IconButton({ icon: Icon, title, onClick, active, disabled }: { icon: LucideIcon; title: string; onClick: () => void; active?: boolean; disabled?: boolean }) {
  return <button type="button" className={'icon-button' + (active ? ' chosen' : '')} title={title} aria-label={title} aria-pressed={active} disabled={disabled} onClick={onClick}><Icon size={17}/></button>
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  const generated = useId()
  if (!isValidElement<{ id?: string }>(children)) return <div className="field"><span>{label}</span>{children}</div>
  const id = children.props.id ?? generated
  return <div className="field"><label htmlFor={id}>{label}</label>{cloneElement(children, { id })}</div>
}
export function Select({ label, value, options, onChange, blank }: { label: string; value: string; options: (string | { id: string; name: string })[]; onChange: (value: string) => void; blank?: string }) {
  return <Field label={label}><select aria-label={label} value={value} onChange={event => onChange(event.target.value)}>
    {blank !== undefined && <option value="">{blank}</option>}
    {options.map(item => typeof item === 'string' ? <option key={item}>{item}</option> : <option key={item.id} value={item.id}>{item.name}</option>)}
  </select></Field>
}
export function Multi({ title, options, values, onChange }: { title: string; options: { id: string; name: string }[]; values: string[]; onChange: (items: string[]) => void }) {
  return <details className="multi"><summary>{title} <small>{values.length ? '(' + values.length + ')' : ''}</small><ChevronDown size={15}/></summary><div>
    {options.length ? options.map(option => <label className="check" key={option.id}><input type="checkbox" checked={values.includes(option.id)} onChange={event => onChange(event.target.checked ? [...values, option.id] : values.filter(id => id !== option.id))}/>{option.name}</label>) : <small>Keine Einträge vorhanden</small>}
  </div></details>
}
export function FileButton({ label, accept, onFile, multiple, capture }: { label: string; accept?: string; onFile: (files: File[]) => void; multiple?: boolean; capture?: 'environment' }) {
  const ref = useRef<HTMLInputElement>(null)
  return <><button type="button" onClick={() => ref.current?.click()}>{label}</button><input ref={ref} aria-label={label} type="file" accept={accept} multiple={multiple} capture={capture} hidden onChange={event => {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (files.length) onFile(files)
  }}/></>
}
export function Heading({ title, detail, actions }: { title: string; detail?: string; actions?: ReactNode }) {
  return <div className="heading"><div><h1>{title}</h1>{detail && <p>{detail}</p>}</div>{actions && <div className="actions">{actions}</div>}</div>
}
export function Empty({ text = 'Keine Einträge vorhanden.' }: { text?: string }) { return <div className="empty">{text}</div> }
export function useBlob(blob?: Blob) {
  const [value, setValue] = useState('')
  useEffect(() => {
    if (!blob) { setValue(''); return }
    const url = URL.createObjectURL(blob)
    setValue(url)
    return () => URL.revokeObjectURL(url)
  }, [blob])
  return value
}
export function formAction(action: () => Promise<unknown>, dialogs: Dialogs, finish?: () => void) {
  return (event: FormEvent) => { event.preventDefault(); void run(action, dialogs, finish) }
}
export async function run(action: () => Promise<unknown>, dialogs: Dialogs, finish?: () => void) {
  try { await action(); finish?.() } catch (error) { await dialogs.alert(error instanceof Error ? error.message : String(error)) }
}
export type Area = 'dashboard' | 'viewer' | 'plans' | 'changes' | 'buildings' | 'parts' | 'photos' | 'docs' | 'checks' | 'document' | 'lv' | 'billing' | 'settings'
export const areas: Record<Area, string> = {
  dashboard: 'Dashboard', viewer: 'Planviewer', plans: 'Planverwaltung', changes: 'Bestandsplanung',
  buildings: 'Bauwerke', parts: 'Bauteile', photos: 'Fotodokumentation', docs: 'Qualitätsnachweise', checks: 'Nachweisübersicht',
  document: 'Gesamtdokumentation', lv: 'Leistungsverzeichnis', billing: 'Abrechnung', settings: 'Projekteinstellungen',
}
export type Location = { area: Area; id?: string }
export type Context = { project: Project; data: Data; location: Location; go: (area: Area, id?: string) => void; back: () => void; editBuilding: (id: string) => void; openEntry: (options: { partId?: string; entryId?: string; slipId?: string; copy?: boolean }) => void }
