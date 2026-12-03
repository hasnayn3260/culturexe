import { useEffect, useMemo, useState } from 'react'
import { Bug, FileText, Upload, X } from 'lucide-react'
import { useLocation } from 'react-router-dom'

import { useToast } from '@/components/toastContext'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useAuth } from '@/hooks/useAuth'
import { OPEN_BUG_REPORT_EVENT, openBugReport } from '../events'
import { createBugReport } from '../services/bugReportsClient'
import type { BugCategory, BugSeverity } from '../types'

declare const __APP_VERSION__: string

type ContextMenu = { x: number; y: number; target: Element | null } | null
type FormState = { category: BugCategory; severity: BugSeverity; summary: string; description: string; extraContext: string; files: File[] }
const EMPTY: FormState = { category: 'ui', severity: 'warning', summary: '', description: '', extraContext: '', files: [] }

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

function targetDetails(target: Element | null) {
  if (!target) return {}
  const element = target.closest('[data-slot],button,a,input,select,textarea') || target
  return {
    tag: element.tagName.toLowerCase(),
    id: element.id || null,
    name: element.getAttribute('name'),
    role: element.getAttribute('role'),
    aria_label: element.getAttribute('aria-label'),
    data_slot: element.getAttribute('data-slot'),
  }
}

function currentOrganisationId(profile: { org_id?: string | null } | null, role: string | null): string | null {
  if (role === 'superadmin' || role === 'super_admin' || role === 'consultant' || role === 'admin') {
    const selected = window.localStorage.getItem('culturexe:consultant-organisation-scope')
    return selected && selected !== 'all' ? selected : null
  }
  return profile?.org_id || null
}

export default function BugReportProvider() {
  const { user, profile, role } = useAuth()
  const location = useLocation()
  const showToast = useToast()
  const [open, setOpen] = useState(false)
  const [source, setSource] = useState<'button' | 'context-menu'>('button')
  const [target, setTarget] = useState<Element | null>(null)
  const [menu, setMenu] = useState<ContextMenu>(null)
  const [form, setForm] = useState<FormState>(EMPTY)
  const [sending, setSending] = useState(false)
  const [reportNumber, setReportNumber] = useState<number | null>(null)

  const portalPage = location.pathname.startsWith('/app') || location.pathname.startsWith('/client')
  const pageName = useMemo(() => document.title || (location.pathname.startsWith('/client') ? 'CultureXe Client Portal' : 'CultureXe'), [location.pathname])

  useEffect(() => {
    const openFromEvent = (event: Event) => {
      if (!user) return
      const detail = (event as CustomEvent<{ source?: 'button' | 'context-menu'; target?: Element | null }>).detail
      setSource(detail?.source || 'button')
      setTarget(detail?.target || null)
      setForm({ ...EMPTY, summary: `Page issue on ${pageName}` })
      setReportNumber(null)
      setMenu(null)
      setOpen(true)
    }
    window.addEventListener(OPEN_BUG_REPORT_EVENT, openFromEvent)
    return () => window.removeEventListener(OPEN_BUG_REPORT_EVENT, openFromEvent)
  }, [pageName, user])

  useEffect(() => {
    if (!user || !portalPage) return undefined
    const contextMenu = (event: MouseEvent) => {
      // Never replace the browser's standard context menu. It contains copy,
      // paste, inspect and accessibility actions that must remain available.
      // Option/Alt + right-click is the explicit issue-reporting shortcut.
      if (!event.altKey) return
      event.preventDefault()
      setMenu({ x: Math.min(event.clientX, window.innerWidth - 210), y: Math.min(event.clientY, window.innerHeight - 60), target: event.target instanceof Element ? event.target : null })
    }
    const dismiss = () => setMenu(null)
    document.addEventListener('contextmenu', contextMenu)
    document.addEventListener('click', dismiss)
    window.addEventListener('blur', dismiss)
    return () => { document.removeEventListener('contextmenu', contextMenu); document.removeEventListener('click', dismiss); window.removeEventListener('blur', dismiss) }
  }, [portalPage, user])

  async function submit() {
    if (form.summary.trim().length < 3 || form.description.trim().length < 3) { showToast('Add a summary and describe what happened.', 'error'); return }
    setSending(true)
    try {
      let recentError: Record<string, unknown> | null = null
      try {
        const saved = window.sessionStorage.getItem('culturexe:last-error')
        const parsed = saved ? JSON.parse(saved) as Record<string, unknown> : null
        if (parsed && Date.now() - Number(parsed.timestamp || 0) < 30 * 60_000) recentError = parsed
      } catch { recentError = null }
      const context = {
        source,
        url: window.location.href,
        route: `${location.pathname}${location.search}${location.hash}`,
        page_title: pageName,
        component: target?.closest('[data-slot]')?.getAttribute('data-slot') || target?.tagName?.toLowerCase() || null,
        status_code: recentError?.code || null,
        app_version: import.meta.env.DEV ? `local-${__APP_VERSION__}` : __APP_VERSION__,
        viewport: { width: window.innerWidth, height: window.innerHeight },
        target: targetDetails(target),
        user_agent: navigator.userAgent,
        occurred_at: new Date().toISOString(),
        ...browserDetails(),
        extra: { support_reference: recentError?.reference || null, previous_safe_error: recentError?.message || null },
      }
      const result = await createBugReport({ organisationId: currentOrganisationId(profile, role), ...form, context })
      setReportNumber(result.reportNumber)
      showToast(result.warnings.length ? `Issue #${result.reportNumber} was saved. ${result.warnings.join(' ')}` : `Issue #${result.reportNumber} was received. A confirmation email has been sent.`)
    } catch (error) { showToast(error, 'error') } finally { setSending(false) }
  }

  function addFiles(files: FileList | null) {
    if (!files) return
    const next = [...form.files, ...Array.from(files)].slice(0, 3)
    setForm({ ...form, files: next })
  }

  return <>
    {menu && <button type="button" onClick={(event) => { event.stopPropagation(); openBugReport('context-menu', menu.target) }} className="fixed z-[10000] flex w-48 items-center gap-2 rounded-lg border border-[#DCE5EF] bg-white px-3 py-2.5 text-left text-sm font-semibold text-[#0D1F3C] shadow-xl hover:bg-[#F3FCFB]" style={{ left: menu.x, top: menu.y }}><Bug className="size-4 text-[#E8563A]" />Report page issue</button>}
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle className="text-xl text-[#0D1F3C]">Report page issue</DialogTitle><DialogDescription>The current route, application version, browser, device and selected interface element are captured automatically. Survey answers and typed page content are not captured. Normal right-click remains available; Option/Alt + right-click opens this reporter.</DialogDescription></DialogHeader>
      {reportNumber ? <div className="rounded-xl border border-[#A9E1DB] bg-[#F3FCFB] p-6 text-center"><div className="mx-auto flex size-12 items-center justify-center rounded-full bg-[#DFF7F4]"><FileText className="size-6 text-[#07877B]" /></div><h3 className="mt-3 text-lg font-extrabold text-[#0D1F3C]">Issue #{reportNumber} received</h3><p className="mt-2 text-sm leading-6 text-[#526A88]">We have received your issue and are attending to it. Thank you for your time and patience.</p></div> : <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2"><div><Label>Category</Label><Select value={form.category} onValueChange={(category) => setForm({ ...form, category: category as BugCategory })}><SelectTrigger className="mt-1 w-full"><SelectValue /></SelectTrigger><SelectContent>{[['ui','Interface / layout'],['functionality','Functionality'],['data','Incorrect data'],['performance','Performance'],['access','Access / permissions'],['other','Other']].map(([value,label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select></div><div><Label>Impact</Label><Select value={form.severity} onValueChange={(severity) => setForm({ ...form, severity: severity as BugSeverity })}><SelectTrigger className="mt-1 w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="minor">Minor inconvenience</SelectItem><SelectItem value="warning">Work affected</SelectItem><SelectItem value="blocking">Cannot continue</SelectItem></SelectContent></Select></div></div>
        <div><Label htmlFor="bug-summary">Summary</Label><Input id="bug-summary" className="mt-1" value={form.summary} onChange={(event) => setForm({ ...form, summary: event.target.value })} maxLength={200} /></div>
        <div><Label htmlFor="bug-description">What happened?</Label><textarea id="bug-description" className="mt-1 min-h-32 w-full rounded-lg border border-input bg-white px-3 py-2 text-sm outline-none focus:ring-3 focus:ring-[#1BBFB0]/20" placeholder="Describe what you were trying to do and what went wrong" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} maxLength={5000} /></div>
        <div><Label htmlFor="bug-context">Extra context</Label><textarea id="bug-context" className="mt-1 min-h-24 w-full rounded-lg border border-input bg-white px-3 py-2 text-sm outline-none focus:ring-3 focus:ring-[#1BBFB0]/20" placeholder="Optional expected result, account used or steps to reproduce" value={form.extraContext} onChange={(event) => setForm({ ...form, extraContext: event.target.value })} maxLength={5000} /></div>
        <div><Label htmlFor="bug-files">Files</Label><label htmlFor="bug-files" className="mt-1 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#B9CADB] bg-[#F8FAFC] px-4 py-5 text-sm font-semibold text-[#526A88] hover:border-[#1BBFB0]"><Upload className="size-4" />Attach screenshots, PDF or diagnostic files</label><input id="bug-files" className="sr-only" type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,text/plain,text/csv,application/json" onChange={(event) => addFiles(event.target.files)} />{form.files.length > 0 && <div className="mt-2 space-y-1">{form.files.map((file, index) => <div key={`${file.name}-${index}`} className="flex items-center justify-between rounded-lg bg-[#F4F8FB] px-3 py-2 text-xs text-[#526A88]"><span className="truncate">{file.name} · {(file.size / 1024).toFixed(0)} KB</span><button type="button" aria-label={`Remove ${file.name}`} onClick={() => setForm({ ...form, files: form.files.filter((_, fileIndex) => fileIndex !== index) })}><X className="size-4" /></button></div>)}</div>}<p className="mt-1 text-xs text-[#8A9BB0]">Up to three files, 5 MB each and 10 MB combined.</p></div>
      </div>}
      <DialogFooter showCloseButton={!reportNumber}>{reportNumber ? <Button onClick={() => setOpen(false)}>Done</Button> : <Button onClick={() => void submit()} disabled={sending}>{sending ? 'Sending…' : 'Send report'}</Button>}</DialogFooter>
    </DialogContent></Dialog>
  </>
}
