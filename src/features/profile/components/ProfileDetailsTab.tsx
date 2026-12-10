import { useEffect, useRef, useState, type FormEvent } from 'react'
import { CheckCircle2, CircleAlert, LoaderCircle } from 'lucide-react'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PhoneNumberInput, type PhoneNumberInputHandle } from '@/components/ui/phone-number-input'
import SearchableSelect from '@/features/control-lists/components/SearchableSelect'
import { createControlValue, listProfileChoices } from '@/features/control-lists/services/controlListsClient'
import type { ControlListKind } from '@/features/control-lists/types'
import AddressAutocomplete from '@/features/organisations/components/AddressAutocomplete'
import OrganisationBranchField from '@/features/users/components/OrganisationBranchField'
import type { EmploymentPosition } from '@/features/users/types'
import supabase from '@/lib/supabaseClient'

export type ProfileDetails = {
  id?: string | null
  full_name?: string | null
  email?: string | null
  phone?: string | null
  role?: string | null
  org_id?: string | null
  department?: string | null
  branch?: string | null
  manager_id?: string | null
  location_site?: string | null
  job_title?: string | null
  position?: EmploymentPosition | null
  hire_date?: string | null
  username?: string | null
}

export type ProfileDetailsUpdate = {
  full_name: string
  phone: string | null
  department: string | null
  branch: string | null
  manager_id?: string | null
  location_site: string | null
  job_title: string | null
  position: EmploymentPosition | null
  hire_date: string | null
  username: string | null
}

type ManagerOption = { id: string; label: string }

type Props = {
  profile: ProfileDetails | null
  organisationName?: string | null
  onSave: (updates: ProfileDetailsUpdate) => Promise<unknown>
  onCancel?: () => void
  onSaved?: () => void
}

type FormState = {
  fullName: string
  department: string
  branch: string
  managerId: string
  locationSite: string
  jobTitle: string
  position: EmploymentPosition | ''
  hireDate: string
  username: string
}
type EditableField = keyof FormState
type FormErrors = Partial<Record<EditableField | 'phone', string>>

const POSITIONS: EmploymentPosition[] = [
  'Executive', 'Senior Manager', 'Manager', 'Team Lead', 'Supervisor',
  'Senior Employee', 'Employee', 'Intern', 'Contractor', 'Other',
]
const USERNAME_PATTERN = /^[A-Za-z0-9._-]+$/
const ROLE_LABELS: Record<string, string> = {
  superadmin: 'Super Admin', super_admin: 'Super Admin', consultant: 'Consultant',
  client: 'Client', employee: 'Employee',
}
const inputClassName = 'h-11 rounded-[10px] border-[#DCE4EE] bg-white px-3 text-sm text-[#0D1F3C] shadow-none placeholder:text-[#9AA9BC] focus-visible:border-[#1BBFB0] focus-visible:ring-[#1BBFB0]/20 aria-invalid:border-[#D94A3A] aria-invalid:ring-[#D94A3A]/15 read-only:bg-[#F7F9FC] read-only:text-[#8A9BB0]'
const selectClassName = 'h-11 w-full rounded-[10px] border border-[#DCE4EE] bg-white px-3 text-sm text-[#0D1F3C] outline-none transition focus:border-[#1BBFB0] focus:ring-3 focus:ring-[#1BBFB0]/20 aria-invalid:border-[#D94A3A] aria-invalid:ring-3 aria-invalid:ring-[#D94A3A]/15'

function toForm(profile: ProfileDetails | null): FormState {
  return {
    fullName: profile?.full_name ?? '',
    department: profile?.department ?? '', branch: profile?.branch ?? '',
    managerId: profile?.manager_id ?? '', locationSite: profile?.location_site ?? '',
    jobTitle: profile?.job_title ?? '', position: profile?.position ?? '',
    hireDate: profile?.hire_date ?? '', username: profile?.username ?? '',
  }
}

function validate(values: FormState, profile: ProfileDetails | null): FormErrors {
  const errors: FormErrors = {}
  const required = profile?.role === 'client' || profile?.role === 'employee'
  const fullName = values.fullName.trim().replace(/\s+/g, ' ')
  if (fullName.length < 2) errors.fullName = 'Enter your full name.'
  else if (fullName.length > 120) errors.fullName = 'Use 120 characters or fewer.'
  if (required) {
    if (!values.department.trim()) errors.department = 'Department is required.'
    if (profile?.org_id && !values.branch.trim()) errors.branch = 'Branch is required.'
    if (!values.locationSite.trim()) errors.locationSite = 'Location or site is required.'
    if (!values.jobTitle.trim()) errors.jobTitle = 'Job title is required.'
    if (!values.position) errors.position = 'Employment level is required.'
    if (!values.hireDate) errors.hireDate = 'Start date is required.'
  }
  if (profile?.org_id && values.managerId && values.managerId === profile.id) errors.managerId = 'You cannot be your own manager.'
  const username = values.username.trim()
  if (username && (username.length < 3 || username.length > 50)) errors.username = 'Username must be between 3 and 50 characters.'
  else if (username && !USERNAME_PATTERN.test(username)) errors.username = 'Use letters, numbers, dots, underscores or hyphens only.'
  for (const field of ['department', 'branch', 'locationSite', 'jobTitle'] as const) {
    if (field === 'branch' && !profile?.org_id) continue
    if (values[field].trim().length > 120) errors[field] = 'Use 120 characters or fewer.'
  }
  return errors
}

function FieldError({ id, message }: { id?: string; message?: string }) {
  return message ? <p id={id} className="mt-1 text-xs font-medium text-[#D94A3A]">{message}</p> : null
}

function FieldLabel({ htmlFor, children, required = false }: { htmlFor: string; children: string; required?: boolean }) {
  return (
    <Label htmlFor={htmlFor} className="mb-2 text-[#526A88]">
      {children}{required && <span className="ml-1 font-extrabold text-[#D94A3A]" aria-hidden="true">*</span>}
      {required && <span className="sr-only"> (required)</span>}
    </Label>
  )
}

export default function ProfileDetailsTab({ profile, organisationName, onSave, onCancel, onSaved }: Props) {
  const [form, setForm] = useState<FormState>(() => toForm(profile))
  const [errors, setErrors] = useState<FormErrors>({})
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [choices, setChoices] = useState<Awaited<ReturnType<typeof listProfileChoices>> | null>(null)
  const [choicesError, setChoicesError] = useState(false)
  const [choicesAttempt, setChoicesAttempt] = useState(0)
  const [managerChoices, setManagerChoices] = useState<{ profileId: string; organisationId: string; options: ManagerOption[] }>()
  const phoneField = useRef<PhoneNumberInputHandle>(null)
  const required = profile?.role === 'client' || profile?.role === 'employee'
  const canManageChoices = profile?.role === 'superadmin'
  const profileId = profile?.id
  const organisationId = profile?.org_id
  const managerOptions = managerChoices?.profileId === profileId && managerChoices?.organisationId === organisationId
    ? managerChoices?.options ?? []
    : []

  useEffect(() => { setForm(toForm(profile)); setErrors({}) }, [profile])

  useEffect(() => {
    if (!profileId || !organisationId) return
    const controller = new AbortController()
    void supabase.rpc('list_my_profile_managers').abortSignal(controller.signal).then(({ data, error }) => {
      if (!error && !controller.signal.aborted) {
        setManagerChoices({ profileId, organisationId, options: data ?? [] })
      }
    })
    return () => controller.abort()
  }, [profileId, organisationId])

  useEffect(() => {
    if (!profile?.id) return
    const controller = new AbortController()
    setChoices(null)
    setChoicesError(false)
    void listProfileChoices(controller.signal).then((result) => {
      if (!controller.signal.aborted) setChoices(result)
    }).catch(() => {
      if (!controller.signal.aborted) setChoicesError(true)
    })
    return () => controller.abort()
  }, [profile?.id, profile?.org_id, choicesAttempt])

  async function addChoice(kind: ControlListKind, value: string) {
    await createControlValue(kind, value)
    setChoicesAttempt((attempt) => attempt + 1)
  }

  function setField<Key extends EditableField>(key: Key, value: FormState[Key]) {
    setForm((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
    setSaved(false); setSubmitError('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextErrors = validate(form, profile)
    const phone = phoneField.current?.read() ?? { value: profile?.phone ?? '', error: null }
    if (phone.error) nextErrors.phone = phone.error
    if (Object.keys(nextErrors).length) { setErrors(nextErrors); return }
    setSaving(true); setSaved(false); setSubmitError('')
    const nullable = (value: string) => value.trim() || null
    try {
      await onSave({
        full_name: form.fullName.trim().replace(/\s+/g, ' '), phone: nullable(phone.value),
        department: nullable(form.department), branch: nullable(form.branch),
        ...(organisationId && { manager_id: form.managerId || null }),
        location_site: nullable(form.locationSite),
        job_title: nullable(form.jobTitle), position: form.position || null,
        hire_date: form.hireDate || null, username: form.username.trim().toLowerCase() || null,
      })
      setSaved(true); onSaved?.()
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Failed to save profile.')
    } finally { setSaving(false) }
  }

  return (
    <form onSubmit={submit} noValidate className="w-full space-y-6">
      <div>
        <h2 className="font-['Plus_Jakarta_Sans'] text-lg font-extrabold text-[#0D1F3C]">Personal and employment details</h2>
        <p className="mt-1 text-sm text-[#8A9BB0]">Fields marked with <span className="font-bold text-[#D94A3A]">*</span> are required{required ? ' for employee accounts.' : '.'}</p>
      </div>

      {choicesError && (
        <div role="status" className="flex flex-wrap items-center gap-2 text-sm text-[#526A88]">
          Profile choices could not be loaded.
          <Button type="button" size="sm" variant="outline" onClick={() => setChoicesAttempt((attempt) => attempt + 1)}>Retry</Button>
        </div>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2"><FieldLabel htmlFor="profile-full-name" required>Full name</FieldLabel><Input id="profile-full-name" value={form.fullName} onChange={(e) => setField('fullName', e.target.value)} aria-invalid={Boolean(errors.fullName)} className={inputClassName} autoComplete="name" /><FieldError message={errors.fullName} /></div>
        <div><FieldLabel htmlFor="profile-email" required>Email</FieldLabel><Input id="profile-email" type="email" value={profile?.email ?? ''} readOnly className={inputClassName} /></div>
        <div>
          <FieldLabel htmlFor="profile-phone">Phone</FieldLabel>
          <PhoneNumberInput
            ref={phoneField}
            id="profile-phone"
            initialValue={profile?.phone ?? ''}
            className={inputClassName}
            invalid={Boolean(errors.phone)}
            disabled={saving}
            onEdit={() => {
              setErrors((current) => current.phone ? { ...current, phone: undefined } : current)
              setSaved(false)
              setSubmitError('')
            }}
          />
          <FieldError id="profile-phone-error" message={errors.phone} />
        </div>
        <div><FieldLabel htmlFor="profile-role">Platform role</FieldLabel><Input id="profile-role" value={profile?.role ? ROLE_LABELS[profile.role] || profile.role : 'Not assigned'} readOnly className={inputClassName} /></div>
        <div><FieldLabel htmlFor="profile-organisation" required={required}>Organisation</FieldLabel><Input id="profile-organisation" value={organisationName || 'Not assigned'} readOnly className={inputClassName} /></div>
        <div>
          <FieldLabel htmlFor="profile-department" required={required}>Department</FieldLabel>
          <SearchableSelect
            id="profile-department"
            value={form.department}
            options={(choices?.values ?? []).filter((item) => item.kind === 'department').map((item) => ({ value: item.value }))}
            placeholder="Search departments"
            onValueChange={(value) => setField('department', value)}
            invalid={Boolean(errors.department)}
            required={required}
            createLabel="department"
            onCreate={canManageChoices ? (value) => addChoice('department', value) : undefined}
          />
          <FieldError message={errors.department} />
        </div>
        <div>
          <FieldLabel htmlFor="profile-branch" required={required && Boolean(profile?.org_id)}>Branch</FieldLabel>
          <OrganisationBranchField
            id="profile-branch"
            organisationId={profile?.org_id}
            value={form.branch}
            options={choices?.branches ?? []}
            className={inputClassName}
            onValueChange={(value) => setField('branch', value)}
            canAdd={canManageChoices}
            required={required}
            disabled={saving || !choices}
            invalid={Boolean(errors.branch)}
          />
          <FieldError message={errors.branch} />
        </div>
        <div>
          <FieldLabel htmlFor="profile-manager">Manager</FieldLabel>
          <SearchableSelect
            key={organisationId ?? ''}
            id="profile-manager"
            value={organisationId ? form.managerId : ''}
            options={organisationId ? [{ value: '', label: 'No manager' }, ...managerOptions.map((manager) => ({ value: manager.id, label: manager.label }))] : []}
            missingValueLabel="Previously assigned manager"
            placeholder={organisationId ? 'Search managers' : 'Assign an organisation to select a manager'}
            onValueChange={(value) => setField('managerId', value)}
            invalid={Boolean(errors.managerId)}
            disabled={!organisationId || saving}
          />
          <FieldError message={errors.managerId} />
        </div>
        <div>
          <FieldLabel htmlFor="profile-location" required={required}>Location/site</FieldLabel>
          <AddressAutocomplete
            mode="site"
            id="profile-location"
            value={form.locationSite}
            options={choices?.sites ?? []}
            className={inputClassName}
            onValueChange={(value) => setField('locationSite', value)}
            invalid={Boolean(errors.locationSite)}
            disabled={saving}
          />
          <FieldError message={errors.locationSite} />
        </div>
        <div>
          <FieldLabel htmlFor="profile-job-title" required={required}>Job title</FieldLabel>
          <SearchableSelect
            id="profile-job-title"
            value={form.jobTitle}
            options={(choices?.values ?? []).filter((item) => item.kind === 'job_title').map((item) => ({ value: item.value }))}
            placeholder="Search job titles"
            onValueChange={(value) => setField('jobTitle', value)}
            invalid={Boolean(errors.jobTitle)}
            required={required}
            createLabel="job title"
            onCreate={canManageChoices ? (value) => addChoice('job_title', value) : undefined}
          />
          <FieldError message={errors.jobTitle} />
        </div>
        <div><FieldLabel htmlFor="profile-position" required={required}>Employment level</FieldLabel><select id="profile-position" value={form.position} onChange={(e) => setField('position', e.target.value as FormState['position'])} aria-invalid={Boolean(errors.position)} className={selectClassName}><option value="">Select level</option>{POSITIONS.map((position) => <option key={position} value={position}>{position}</option>)}</select><FieldError message={errors.position} /></div>
        <div><FieldLabel htmlFor="profile-hire-date" required={required}>Start date</FieldLabel><Input id="profile-hire-date" type="date" value={form.hireDate} onChange={(e) => setField('hireDate', e.target.value)} aria-invalid={Boolean(errors.hireDate)} className={inputClassName} /><FieldError message={errors.hireDate} /></div>
        <div><FieldLabel htmlFor="profile-username">Username</FieldLabel><Input id="profile-username" value={form.username} onChange={(e) => setField('username', e.target.value)} aria-invalid={Boolean(errors.username)} className={inputClassName} placeholder="e.g. jane.smith" autoComplete="username" /><FieldError message={errors.username} /></div>
      </div>

      {submitError && <Alert className="border-[rgba(232,86,58,0.25)] bg-[#FDE8E3] text-[#C0392B]"><CircleAlert /><AlertDescription className="text-[#C0392B]">{submitError}</AlertDescription></Alert>}
      {saved && <Alert className="border-[rgba(27,191,176,0.30)] bg-[#E0F7F5] text-[#0A5550]"><CheckCircle2 /><AlertDescription className="font-medium text-[#0A5550]">Profile saved successfully.</AlertDescription></Alert>}
      <div className="flex flex-col-reverse gap-2 border-t border-[#E8EDF3] pt-5 sm:flex-row sm:justify-end">
        {onCancel && <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>Cancel</Button>}
        <Button type="submit" disabled={saving} className="bg-[#1BBFB0] px-6 font-bold text-white hover:bg-[#16AFA1]">{saving && <LoaderCircle className="animate-spin" />}{saving ? 'Saving…' : 'Save changes'}</Button>
      </div>
    </form>
  )
}
