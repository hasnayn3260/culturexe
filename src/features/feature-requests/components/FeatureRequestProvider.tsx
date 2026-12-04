import { useEffect, useMemo, useState } from 'react'
import { FileText, Lightbulb, Upload, X } from 'lucide-react'
import { useLocation } from 'react-router-dom'

import { useToast } from '@/components/toastContext'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useAuth } from '@/hooks/useAuth'

import { OPEN_FEATURE_REQUEST_EVENT } from '../events'
import { createFeatureRequest } from '../services/featureRequestsClient'
import type { FeatureRequestCategory, FeatureRequestPriority } from '../types'

declare const __APP_VERSION__: string

type FormState = {
  category: FeatureRequestCategory
  priority: FeatureRequestPriority
  title: string
  problem: string
  desiredOutcome: string
  benefit: string
  extraContext: string
  files: File[]
}

const EMPTY: FormState = {
  category: 'workflow', priority: 'important', title: '', problem: '', desiredOutcome: '', benefit: '', extraContext: '', files: [],
}

function browserDetails() {
  const ua = navigator.userAgent
  const browser = ua.match(/Edg\/([\d.]+)/) ? ['Edge', ua.match(/Edg\/([\d.]+)/)?.[1]]
    : ua.match(/Chrome\/([\d.]+)/) ? ['Chrome', ua.match(/Chrome\/([\d.]+)/)?.[1]]
      : ua.match(/Version\/([\d.]+).*Safari/) ? ['Safari', ua.match(/Version\/([\d.]+)/)?.[1]]
        : ua.match(/Firefox\/([\d.]+)/) ? ['Firefox', ua.match(/Firefox\/([\d.]+)/)?.[1]] : ['Unknown', '']
  const os = /Mac OS X/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Linux/.test(ua) ? 'Linux' : 'Unknown'
  const device = /Mobi|Android|iPhone/.test(ua) ? 'mobile' : /iPad|Tablet/.test(ua) ? 'tablet' : 'desktop'
  return { browser_name: browser[0], browser_version: browser[1] || '', os_name: os, device_type: device }
}

function currentOrganisationId(profile: { org_id?: string | null } | null, role: string | null): string | null {
  if (['superadmin', 'super_admin', 'consultant', 'admin'].includes(role || '')) {
    const selected = window.localStorage.getItem('culturexe:consultant-organisation-scope')
    return selected && selected !== 'all' ? selected : null
  }
  return profile?.org_id || null
}

export default function FeatureRequestProvider() {
  const { user, profile, role } = useAuth()
  const location = useLocation()
  const showToast = useToast()
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<FormState>(EMPTY)
  const [sending, setSending] = useState(false)
  const [requestNumber, setRequestNumber] = useState<number | null>(null)
  const pageName = useMemo(() => document.title || 'CultureXe', [location.pathname])

  useEffect(() => {
    const openDialog = () => {
      if (!user) return
      setForm(EMPTY)
      setRequestNumber(null)
      setOpen(true)
    }
    window.addEventListener(OPEN_FEATURE_REQUEST_EVENT, openDialog)
    return () => window.removeEventListener(OPEN_FEATURE_REQUEST_EVENT, openDialog)
  }, [user])

  function addFiles(files: FileList | null) {
    if (!files) return
    setForm((current) => ({ ...current, files: [...current.files, ...Array.from(files)].slice(0, 3) }))
  }

  async function submit() {
    if (form.title.trim().length < 3 || form.problem.trim().length < 3 || form.desiredOutcome.trim().length < 3) {
      showToast('Add a title, explain the need and describe the desired outcome.', 'error')
      return
    }
    setSending(true)
    try {
      const result = await createFeatureRequest({
        organisationId: currentOrganisationId(profile, role),
        ...form,
        context: {
          url: window.location.href,
          route: `${location.pathname}${location.search}${location.hash}`,
          page_title: pageName,
          app_version: import.meta.env.DEV ? `local-${__APP_VERSION__}` : __APP_VERSION__,
          viewport: { width: window.innerWidth, height: window.innerHeight },
          occurred_at: new Date().toISOString(),
          ...browserDetails(),
        },
      })
      setRequestNumber(result.requestNumber)
      showToast(result.warnings.length ? `Suggestion FEAT-${String(result.requestNumber).padStart(5, '0')} was saved. ${result.warnings.join(' ')}` : `Suggestion FEAT-${String(result.requestNumber).padStart(5, '0')} was received.`)
    } catch (error) {
      showToast(error, 'error')
    } finally {
      setSending(false)
    }
  }

  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-xl text-[#0D1F3C]"><Lightbulb className="size-5 text-[#B27915]" /> Suggest a feature</DialogTitle>
        <DialogDescription>Tell us about the problem or opportunity and the outcome you need. The current page, application version and device are attached automatically; survey answers and typed page content are not captured.</DialogDescription>
      </DialogHeader>
      {requestNumber ? <div className="rounded-xl border border-[#A9E1DB] bg-[#F3FCFB] p-6 text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-[#DFF7F4]"><FileText className="size-6 text-[#07877B]" /></div>
        <h3 className="mt-3 text-lg font-extrabold text-[#0D1F3C]">FEAT-{String(requestNumber).padStart(5, '0')} received</h3>
        <p className="mt-2 text-sm leading-6 text-[#526A88]">Thank you. Your suggestion has been sent to the product team for review, and its progress will appear under My Suggestions.</p>
      </div> : <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div><Label>Area</Label><Select value={form.category} onValueChange={(category) => setForm({ ...form, category: category as FeatureRequestCategory })}><SelectTrigger className="mt-1 w-full"><SelectValue /></SelectTrigger><SelectContent>{[['workflow','Workflow'],['reporting','Reports and exports'],['analytics','Analytics'],['integration','Integration'],['accessibility','Accessibility'],['other','Other']].map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select></div>
          <div><Label>Value</Label><Select value={form.priority} onValueChange={(priority) => setForm({ ...form, priority: priority as FeatureRequestPriority })}><SelectTrigger className="mt-1 w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="nice_to_have">Nice to have</SelectItem><SelectItem value="important">Important improvement</SelectItem><SelectItem value="high_value">High-value need</SelectItem></SelectContent></Select></div>
        </div>
        <div><Label htmlFor="feature-title">Short title</Label><Input id="feature-title" className="mt-1" placeholder="What should CultureXe help you do?" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} maxLength={200} /></div>
        <div><Label htmlFor="feature-problem">Problem or opportunity</Label><textarea id="feature-problem" className="mt-1 min-h-28 w-full rounded-lg border border-input bg-white px-3 py-2 text-sm outline-none focus:ring-3 focus:ring-[#1BBFB0]/20" placeholder="Explain what is difficult today, who it affects and how often it happens" value={form.problem} onChange={(event) => setForm({ ...form, problem: event.target.value })} maxLength={5000} /></div>
        <div><Label htmlFor="feature-outcome">Desired outcome</Label><textarea id="feature-outcome" className="mt-1 min-h-28 w-full rounded-lg border border-input bg-white px-3 py-2 text-sm outline-none focus:ring-3 focus:ring-[#1BBFB0]/20" placeholder="Describe the result you need rather than prescribing a technical implementation" value={form.desiredOutcome} onChange={(event) => setForm({ ...form, desiredOutcome: event.target.value })} maxLength={5000} /></div>
        <div><Label htmlFor="feature-benefit">Expected benefit <span className="font-normal text-[#8295AC]">(optional)</span></Label><textarea id="feature-benefit" className="mt-1 min-h-20 w-full rounded-lg border border-input bg-white px-3 py-2 text-sm outline-none focus:ring-3 focus:ring-[#1BBFB0]/20" placeholder="Time saved, people helped or decision improved" value={form.benefit} onChange={(event) => setForm({ ...form, benefit: event.target.value })} maxLength={5000} /></div>
        <div><Label htmlFor="feature-context">Extra context <span className="font-normal text-[#8295AC]">(optional)</span></Label><textarea id="feature-context" className="mt-1 min-h-20 w-full rounded-lg border border-input bg-white px-3 py-2 text-sm outline-none focus:ring-3 focus:ring-[#1BBFB0]/20" placeholder="Examples, constraints or related workflows" value={form.extraContext} onChange={(event) => setForm({ ...form, extraContext: event.target.value })} maxLength={5000} /></div>
        <div><Label htmlFor="feature-files">Supporting files</Label><label htmlFor="feature-files" className="mt-1 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#B9CADB] bg-[#F8FAFC] px-4 py-5 text-sm font-semibold text-[#526A88] hover:border-[#1BBFB0]"><Upload className="size-4" />Attach mock-ups, examples, PDF or data files</label><input id="feature-files" className="sr-only" type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,text/plain,text/csv,application/json" onChange={(event) => addFiles(event.target.files)} />{form.files.length > 0 && <div className="mt-2 space-y-1">{form.files.map((file, index) => <div key={`${file.name}-${index}`} className="flex items-center justify-between rounded-lg bg-[#F4F8FB] px-3 py-2 text-xs text-[#526A88]"><span className="truncate">{file.name} · {(file.size / 1024).toFixed(0)} KB</span><button type="button" aria-label={`Remove ${file.name}`} onClick={() => setForm({ ...form, files: form.files.filter((_, fileIndex) => fileIndex !== index) })}><X className="size-4" /></button></div>)}</div>}<p className="mt-1 text-xs text-[#8A9BB0]">Up to three files, 5 MB each and 10 MB combined.</p></div>
      </div>}
      <DialogFooter showCloseButton={!requestNumber}>{requestNumber ? <Button onClick={() => setOpen(false)}>Done</Button> : <Button onClick={() => void submit()} disabled={sending}>{sending ? 'Sending…' : 'Send suggestion'}</Button>}</DialogFooter>
    </DialogContent>
  </Dialog>
}
