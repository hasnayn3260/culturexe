import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Check, ChevronDown, Plus, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { reportClientError } from '@/lib/errors/normaliseClientError'

type Option = { value: string; label?: string }
type Props = {
  id: string; value: string; options: Option[]; placeholder: string
  onValueChange: (value: string) => void; disabled?: boolean; invalid?: boolean
  required?: boolean; missingValueLabel?: string
  createLabel?: string; createDescription?: string; onCreate?: (value: string) => Promise<unknown> | unknown
}

export default function SearchableSelect({ id, value, options, placeholder, onValueChange, disabled, invalid, required, missingValueLabel, createLabel, createDescription, onCreate }: Props) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const filtered = useMemo(() => options.filter((option) => `${option.label || option.value} ${option.value}`.toLowerCase().includes(query.trim().toLowerCase())), [options, query])
  const selected = options.find((option) => option.value === value)
  const display = selected?.label || selected?.value || (value ? missingValueLabel || value : placeholder)

  function select(option: Option) {
    onValueChange(option.value)
    setOpen(false)
    setQuery('')
    trigger.current?.focus()
  }

  function handleKeys(event: KeyboardEvent<HTMLDivElement>) {
    if (!open) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
      trigger.current?.focus()
      return
    }
    if (event.key === 'Enter' && event.target === search.current) {
      event.preventDefault()
      if (filtered.length === 1) select(filtered[0])
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return

    const items = Array.from(root.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? [])
    const index = items.indexOf(document.activeElement as HTMLButtonElement)
    if (event.target !== search.current && index === -1) return
    event.preventDefault()
    const next = event.key === 'ArrowDown' ? index + 1 : index - 1
    if (next < 0) search.current?.focus()
    else items[next]?.focus()
  }

  useEffect(() => {
    const close = (event: MouseEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  async function create() {
    const next = draft.trim()
    if (!next || !onCreate) return
    setSaving(true)
    setCreateError(null)
    try {
      await onCreate(next)
      onValueChange(next)
      setCreateOpen(false)
      setDraft('')
    } catch (error) {
      setCreateError(reportClientError(error, `Could not add this ${createLabel || 'option'}.`))
    } finally {
      setSaving(false)
    }
  }

  return <>
    <div ref={root} className="relative" onKeyDown={handleKeys} onBlur={(event) => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false)
    }}>
      <button ref={trigger} id={id} type="button" role="combobox" aria-expanded={open} aria-controls={open ? `${id}-options` : undefined} aria-required={required} aria-invalid={invalid} disabled={disabled} onClick={() => { setQuery(''); setOpen((current) => !current) }} onKeyDown={(event) => {
        if (!open && event.key === 'ArrowDown') {
          event.preventDefault()
          setQuery('')
          setOpen(true)
        }
      }} className="flex h-10 w-full items-center justify-between rounded-[10px] border border-[#DCE4EE] bg-white px-3 text-left text-[14px] text-[#0D1F3C] outline-none focus:border-[#1BBFB0] focus:ring-3 focus:ring-[#1BBFB0]/20 aria-invalid:border-[#D94A3A] disabled:bg-[#F3F6FA]">
        <span className="truncate">{display}</span><ChevronDown className="ml-2 size-4 shrink-0" />
      </button>
      {open && <div className="absolute z-50 mt-1 w-full overflow-hidden rounded-xl border border-[#DCE4EE] bg-white shadow-xl">
        <div className="relative border-b p-2"><Search className="absolute left-4 top-4 size-4 text-[#8A9BB0]" /><Input ref={search} autoFocus value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search options" placeholder="Search…" className="h-9 pl-9" /></div>
        <div id={`${id}-options`} role="listbox" aria-labelledby={id} className="max-h-52 overflow-y-auto p-1">
          {filtered.map((option) => <button type="button" role="option" aria-selected={option.value === value} key={option.value} onClick={() => select(option)} className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-[#EEF8F7] focus-visible:bg-[#EEF8F7]"><span>{option.label || option.value}</span>{option.value === value && <Check className="size-4 text-[#0A8A7E]" />}</button>)}
        </div>
        {!filtered.length && <p role="status" className="px-3 py-3 text-sm text-[#8A9BB0]">No matching options.</p>}
        {onCreate && <button type="button" onClick={() => { setDraft(query.trim()); setOpen(false); setCreateOpen(true) }} className="flex w-full items-center gap-2 border-t px-3 py-2.5 text-sm font-bold text-[#087C72] hover:bg-[#EEF8F7]"><Plus className="size-4" />Add new {createLabel?.toLowerCase() || 'option'}</button>}
      </div>}
    </div>
    <Dialog
      open={createOpen}
      onOpenChange={(nextOpen) => {
        setCreateOpen(nextOpen)
        if (!nextOpen) setCreateError(null)
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add {createLabel || 'option'}</DialogTitle>
          <DialogDescription>
            {createDescription || 'This value will be selected and added to the shared platform control list.'}
          </DialogDescription>
        </DialogHeader>
        <div>
          <Label htmlFor={`${id}-new`} className="mb-2">Name</Label>
          <Input
            id={`${id}-new`}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void create()
              }
            }}
            autoFocus
          />
          {createError && (
            <p role="alert" className="mt-2 text-sm text-[#B83A2B]">{createError}</p>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
            Cancel
          </Button>
          <Button type="button" disabled={saving || !draft.trim()} onClick={() => void create()}>
            {saving ? 'Adding…' : 'Add'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>
}
