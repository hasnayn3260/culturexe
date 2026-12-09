import { useEffect, useMemo, useRef, useState } from 'react'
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
  createLabel?: string; onCreate?: (value: string) => Promise<unknown> | unknown
}

export default function SearchableSelect({ id, value, options, placeholder, onValueChange, disabled, invalid, createLabel, onCreate }: Props) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const filtered = useMemo(() => options.filter((option) => `${option.label || option.value} ${option.value}`.toLowerCase().includes(query.trim().toLowerCase())), [options, query])
  const selected = options.find((option) => option.value === value)
  const exact = options.some((option) => option.value.localeCompare(query.trim(), undefined, { sensitivity: 'base' }) === 0)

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
    <div ref={root} className="relative">
      <button id={id} type="button" role="combobox" aria-expanded={open} aria-invalid={invalid} disabled={disabled} onClick={() => setOpen((current) => !current)} className="flex h-10 w-full items-center justify-between rounded-[10px] border border-[#DCE4EE] bg-white px-3 text-left text-[14px] text-[#0D1F3C] outline-none focus:border-[#1BBFB0] focus:ring-3 focus:ring-[#1BBFB0]/20 aria-invalid:border-[#D94A3A] disabled:bg-[#F3F6FA]">
        <span className={value ? '' : 'text-[#9AA9BC]'}>{selected?.label || selected?.value || value || placeholder}</span><ChevronDown className="size-4" />
      </button>
      {open && <div className="absolute z-50 mt-1 w-full overflow-hidden rounded-xl border border-[#DCE4EE] bg-white shadow-xl">
        <div className="relative border-b p-2"><Search className="absolute left-4 top-4 size-4 text-[#8A9BB0]" /><Input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search…" className="h-9 pl-9" /></div>
        <div className="max-h-52 overflow-y-auto p-1">
          {filtered.map((option) => <button type="button" key={option.value} onClick={() => { onValueChange(option.value); setOpen(false); setQuery('') }} className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-[#EEF8F7]"><span>{option.label || option.value}</span>{option.value === value && <Check className="size-4 text-[#0A8A7E]" />}</button>)}
          {!filtered.length && <p className="px-3 py-3 text-sm text-[#8A9BB0]">No matching options.</p>}
        </div>
        {onCreate && query.trim() && !exact && <button type="button" onClick={() => { setDraft(query.trim()); setOpen(false); setCreateOpen(true) }} className="flex w-full items-center gap-2 border-t px-3 py-2.5 text-sm font-bold text-[#087C72] hover:bg-[#EEF8F7]"><Plus className="size-4" />Add {createLabel?.toLowerCase() || 'option'} “{query.trim()}”</button>}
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
            This value will be selected and retained in the organisation's control list.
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
