import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  LoaderCircle,
  UploadCloud,
} from 'lucide-react'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/toastContext'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'

import { downloadUserImportTemplate } from '../import/downloadUserImportTemplate'
import {
  parseUserImportCsv,
  type UserImportParseResult,
} from '../import/parseUserImportCsv'
import {
  USER_IMPORT_COLUMNS,
  type UserImportResult,
  type UserImportValues,
} from '../import/userImportSchema'
import {
  AdminUsersApiError,
  previewManagedUserImport,
  type BulkUserImportResponse,
  type UserImportProgress,
} from '../services/usersClient'
import type { OrganisationReference } from '../types'

type UserImportSubmission = {
  organisationId: string
  rows: UserImportValues[]
  skipExisting: boolean
  onProgress?: (progress: UserImportProgress) => void
}

type UserImportDialogProps = {
  open: boolean
  organisations: Array<OrganisationReference & { emailDomain: string | null }>
  submitting?: boolean
  onOpenChange: (open: boolean) => void
  onImport: (submission: UserImportSubmission) => Promise<BulkUserImportResponse>
}

type ImportOutcome = {
  successful: number
  skipped: number
  duplicate: number
  failed: number
}

const MAX_FILE_SIZE = 5 * 1024 * 1024

function fieldValue(row: UserImportValues, key: keyof UserImportValues): string {
  const value = row[key]
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  return value || '—'
}

export default function UserImportDialog({
  open,
  organisations,
  submitting = false,
  onOpenChange,
  onImport,
}: UserImportDialogProps) {
  const showToast = useToast()
  const fileInput = useRef<HTMLInputElement>(null)
  const fileRead = useRef<symbol | null>(null)
  const [organisationId, setOrganisationId] = useState('')
  const [fileName, setFileName] = useState('')
  const [csvText, setCsvText] = useState<string | null>(null)
  const [skipExisting, setSkipExisting] = useState(true)
  const [checkAttempt, setCheckAttempt] = useState(0)
  const [accountCheck, setAccountCheck] = useState<{
    preview: UserImportParseResult
    attempt: number
    skipExisting: boolean
  } & ({ results: UserImportResult[] } | { error: string }) | null>(null)
  const [reading, setReading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [serverFailures, setServerFailures] = useState<UserImportResult[]>([])
  const [importProgress, setImportProgress] = useState<UserImportProgress | null>(null)
  const [importOutcome, setImportOutcome] = useState<ImportOutcome | null>(null)
  const selectedOrganisation = organisations.find(
    (organisation) => organisation.id === organisationId,
  )
  const emailDomain = selectedOrganisation?.emailDomain
  const preview = useMemo(() => csvText === null ? null : parseUserImportCsv(csvText, {
    organisationId,
    emailDomain,
  }), [csvText, organisationId, emailDomain])
  const checkedPreview = accountCheck?.preview === preview && accountCheck.attempt === checkAttempt &&
    accountCheck.skipExisting === skipExisting
    ? accountCheck
    : null
  const checkedResults = checkedPreview && 'results' in checkedPreview ? checkedPreview.results : null
  const checkError = checkedPreview && 'error' in checkedPreview ? checkedPreview.error : null
  const blockedRows = checkedResults?.filter((row) => row.status === 'failed') ?? []
  const managerBlockedRows = blockedRows.filter((row) => row.managerCheck)
  const otherBlockedRows = blockedRows.filter((row) => !row.managerCheck)
  const invalidPhoneRows = preview?.rows.filter((row) => row.errors.phone) ?? []
  const createCount = checkedResults?.filter((row) => row.status === 'created').length ?? 0
  const updateCount = checkedResults?.filter((row) => row.status === 'updated').length ?? 0
  const importCount = createCount + updateCount
  const existingCount = checkedResults?.filter((row) => row.reason === 'existing_account').length ?? 0
  const importDisabled = submitting || reading || !preview?.canImport ||
    importCount === 0 || blockedRows.length > 0

  useEffect(() => {
    if (!open) return
    setOrganisationId('')
    setFileName('')
    setCsvText(null)
    setSkipExisting(true)
    setAccountCheck(null)
    setReading(false)
    setDragging(false)
    setError(null)
    setServerFailures([])
    setImportProgress(null)
    setImportOutcome(null)
    if (fileInput.current) fileInput.current.value = ''
    return () => { fileRead.current = null }
  }, [open])

  useEffect(() => {
    if (!open || reading || !preview?.canImport) return

    const controller = new AbortController()
    void previewManagedUserImport(
      organisationId,
      preview.rows.map((row) => row.values),
      skipExisting,
      controller.signal,
    ).then((results) => {
      if (!controller.signal.aborted) {
        setAccountCheck({ preview, attempt: checkAttempt, skipExisting, results })
      }
    }).catch((requestError: unknown) => {
      if (!controller.signal.aborted) {
        setAccountCheck({
          preview,
          attempt: checkAttempt,
          skipExisting,
          error: requestError instanceof Error ? requestError.message : 'Retry the existing-account check.',
        })
      }
    })

    return () => controller.abort()
  }, [open, reading, preview, organisationId, checkAttempt, skipExisting])

  async function readFile(file: File) {
    if (submitting || fileRead.current) return
    setError(null)
    setServerFailures([])
    setImportProgress(null)
    setImportOutcome(null)
    setFileName('')
    setCsvText(null)

    if (!file.name.toLowerCase().endsWith('.csv')) {
      setError('Select a CSV file ending in .csv.')
      return
    }
    if (file.size > MAX_FILE_SIZE) {
      setError('The CSV must be 5 MB or smaller.')
      return
    }

    const readId = Symbol()
    fileRead.current = readId
    setReading(true)
    try {
      const text = await file.text()
      if (fileRead.current !== readId) return
      setFileName(file.name)
      setCsvText(text)
      setCheckAttempt((attempt) => attempt + 1)
    } catch {
      if (fileRead.current === readId) {
        setError('The CSV could not be read. Save it as UTF-8 and try again.')
      }
    } finally {
      if (fileRead.current === readId) {
        fileRead.current = null
        setReading(false)
      }
    }
  }

  function selectFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) void readFile(file)
  }

  function dropFile(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setDragging(false)
    const file = event.dataTransfer.files?.[0]
    if (file) void readFile(file)
  }

  async function submitImport() {
    if (importDisabled || !preview) return
    setError(null)
    setServerFailures([])
    setImportOutcome(null)
    setImportProgress({
      completed: 0,
      total: preview.validRowCount + preview.duplicateRowCount,
      percentage: 0,
    })

    try {
      const result = await onImport({
        organisationId,
        rows: preview.rows.map((row) => row.values),
        skipExisting,
        onProgress: setImportProgress,
      })
      setImportProgress({
        completed: result.total,
        total: result.total,
        percentage: 100,
      })
      const failures = result.results.filter((item) => item.status === 'failed')
      const outcome = {
        successful: result.created + result.updated,
        skipped: Math.max(0, result.skipped - result.duplicates),
        duplicate: result.duplicates,
        failed: result.failed,
      }
      const outcomeMessage = `Import complete: ${outcome.successful} successful, ${outcome.skipped} skipped, ${outcome.duplicate} duplicate${outcome.duplicate === 1 ? '' : 's'} and ${outcome.failed} failed.`
      setImportOutcome(outcome)

      if (failures.length > 0) {
        const firstFailure = failures[0]
        const message = `${outcomeMessage} Fix the highlighted records before retrying.`

        setError(message)
        setServerFailures(failures)
        setCheckAttempt((attempt) => attempt + 1)
        showToast(
          {
            message: `Row ${firstFailure.rowNumber} · ${firstFailure.email || 'unknown email'} — ${
              firstFailure.message || 'Import failed without further details.'
            }${failures.length > 1 ? ` (+${failures.length - 1} more)` : ''}`,
            code: firstFailure.code,
            reference: firstFailure.reference,
          },
          'error',
        )
        return
      }

      showToast(outcomeMessage)
      onOpenChange(false)
    } catch (requestError) {
      const message = requestError instanceof Error
        ? requestError.message
        : 'The users could not be imported. Please try again.'
      const failures = requestError instanceof AdminUsersApiError
        ? requestError.results.filter((result) => result.status === 'failed')
        : []

      setError(message)
      setServerFailures(failures)
      setCheckAttempt((attempt) => attempt + 1)
      showToast(
        failures.length > 0
          ? `Import blocked: ${failures.length} ${failures.length === 1 ? 'row needs' : 'rows need'} attention.`
          : message,
        'error',
      )
    }
  }

  const checkByRow = new Map(checkedResults?.map((row) => [row.rowNumber, row]))
  const importsManagers = preview?.rows.some(({ rowNumber, values }) => {
    if (values.position !== 'Manager' && values.position !== 'Senior Manager') return false
    const status = checkByRow.get(rowNumber)?.status
    return status === 'created' || status === 'updated'
  })
  const failuresByRow = new Map(serverFailures.map((row) => [row.rowNumber, row]))
  const duplicateCount = checkedResults?.filter((row) => row.reason === 'duplicate').length ??
    preview?.duplicateRowCount ?? 0

  return (
    <Dialog open={open} onOpenChange={submitting ? undefined : onOpenChange}>
      <DialogContent className="flex max-h-[94dvh] w-[96vw] flex-col items-stretch! gap-0 overflow-hidden rounded-[18px] bg-white p-0 text-[#0D1F3C] shadow-[0_24px_64px_rgba(13,31,60,0.20)] ring-0 sm:max-w-[1600px]">
        <DialogHeader className="shrink-0 border-b border-[#E8EDF3] px-4 py-3 pr-12 sm:px-6 sm:pr-12">
          <div className="flex items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#E4F8F6] text-[#0C8C81]">
              <FileSpreadsheet />
            </div>
            <div>
              <DialogTitle className="font-['Plus_Jakarta_Sans'] text-xl font-extrabold tracking-[-0.3px] text-[#0D1F3C]">
                Import users from CSV
              </DialogTitle>
              <DialogDescription className="mt-1 text-[13px] text-[#8A9BB0]">
                Validate employee data before creating accounts and invitations.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {submitting && importProgress && (
          <div
            className="shrink-0 border-b border-[#E8EDF3] bg-white px-4 py-3 sm:px-6"
            aria-live="polite"
          >
            <div className="flex items-center justify-between gap-4 text-sm">
              <span className="font-bold text-[#0D1F3C]">Importing users</span>
              <span className="font-semibold tabular-nums text-[#526A88]">
                {importProgress.completed.toLocaleString()} of{' '}
                {importProgress.total.toLocaleString()} · {importProgress.percentage}%
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="User import progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={importProgress.percentage}
              className="mt-2.5 h-3 overflow-hidden rounded-full bg-[#DCE5EF]"
            >
              <div
                className="h-full rounded-full bg-[#1BBFB0] transition-[width] duration-300 ease-out"
                style={{ width: `${importProgress.percentage}%` }}
              />
            </div>
            <p className="mt-2 text-xs text-[#8A9BB0]">
              Keep this window open while accounts, manager links and invitations are processed.
            </p>
          </div>
        )}

        <div className="min-h-0 space-y-3 overflow-y-auto px-4 py-3 sm:px-6">
          <div className="grid gap-x-4 gap-y-2 rounded-xl border border-[#DFE6EE] bg-[#F8FAFC] p-3 md:grid-cols-2">
            <div className="min-w-0">
              <Label htmlFor="import-organisation" className="mb-1.5 text-[#526A88]">
                Organisation
                <span className="font-extrabold text-[#D94A3A]" aria-hidden="true">*</span>
                <span className="sr-only"> (required)</span>
              </Label>
              <select
                id="import-organisation"
                value={organisationId}
                disabled={submitting}
                onChange={(event) => {
                  setOrganisationId(event.target.value)
                  setError(null)
                  setServerFailures([])
                  setImportProgress(null)
                  setImportOutcome(null)
                }}
                required
                aria-invalid={csvText !== null && !organisationId}
                className="h-10 w-full rounded-[10px] border border-[#DCE4EE] bg-white px-3 text-[14px] text-[#0D1F3C] outline-none transition focus:border-[#1BBFB0] focus:ring-3 focus:ring-[#1BBFB0]/20 aria-invalid:border-[#D94A3A] aria-invalid:ring-3 aria-invalid:ring-[#D94A3A]/15"
              >
                <option value="">Select organisation</option>
                {organisations.map((organisation) => (
                  <option key={organisation.id} value={organisation.id}>
                    {organisation.name}
                  </option>
                ))}
              </select>
              {csvText !== null && !organisationId && (
                <p className="mt-1 text-xs font-medium text-[#D94A3A]">
                  Select the organisation these users belong to.
                </p>
              )}
              {organisationId && selectedOrganisation?.emailDomain && (
                <p className="mt-1 text-xs font-medium text-[#087C72]">
                  Imported users must use @{selectedOrganisation.emailDomain}.
                </p>
              )}
              {organisationId && !selectedOrganisation?.emailDomain && (
                <p className="mt-1 text-xs font-medium text-[#D94A3A]">
                  Configure this organisation’s email domain before importing users.
                </p>
              )}
            </div>

            <div className="min-w-0">
              <Label htmlFor="import-csv" className="mb-1.5 text-[#526A88]">
                User CSV
                <span className="font-extrabold text-[#D94A3A]" aria-hidden="true">*</span>
                <span className="sr-only"> (required)</span>
              </Label>
              <input
                id="import-csv"
                ref={fileInput}
                type="file"
                accept=".csv,text/csv"
                onChange={selectFile}
                disabled={reading || submitting}
                tabIndex={-1}
                className="sr-only"
              />
              <div
                onDragEnter={(event) => {
                  event.preventDefault()
                  setDragging(true)
                }}
                onDragOver={(event) => event.preventDefault()}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
                }}
                onDrop={dropFile}
                className={`flex min-h-10 items-center gap-2 rounded-[10px] border border-dashed px-2.5 py-1 transition ${
                  dragging ? 'border-[#1BBFB0] bg-[#EAF9F7]' : 'border-[#C9D6E3] bg-white'
                }`}
              >
                {reading ? (
                  <LoaderCircle className="size-4 shrink-0 animate-spin text-[#1BBFB0]" aria-hidden="true" />
                ) : (
                  <UploadCloud className="size-4 shrink-0 text-[#3A8FC4]" aria-hidden="true" />
                )}
                <span role="status" title={fileName || undefined} className="min-w-0 flex-1 truncate text-xs font-semibold text-[#314966]">
                  {reading ? 'Reading CSV…' : fileName || 'Drop a CSV here'}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => fileInput.current?.click()}
                  disabled={reading || submitting}
                  className="shrink-0 border-[#D6E0EB] bg-white text-[#526A88]"
                >
                  {fileName ? 'Replace CSV' : 'Choose CSV'}
                </Button>
              </div>
              {!fileName && <p className="mt-1 text-xs text-[#526A88]">CSV only · maximum 5 MB</p>}
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-1 md:col-span-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={downloadUserImportTemplate}
                className="-ml-2 h-7 px-2 font-semibold text-[#087C72] hover:bg-[#EAF8F6] hover:text-[#087C72]"
              >
                <Download />
                Download CSV template
              </Button>
              <details className="text-xs leading-5 text-[#526A88]">
                <summary className="cursor-pointer font-medium">CSV formatting help</summary>
                <p className="mt-1">
                  Align your spreadsheet columns to the template headers. You can ask ChatGPT to map
                  your current columns. Verify the resulting employee data before importing.
                </p>
              </details>
            </div>
          </div>

          {error && (
            <Alert variant="destructive" className="border-[#F4B6AE] bg-[#FFF5F3]">
              <AlertCircle />
              <AlertDescription>
                <p className="font-semibold">{error}</p>
                {serverFailures.length > 0 && (
                  <ul className="mt-2 max-h-36 list-disc space-y-1 overflow-y-auto pl-5">
                    {serverFailures.map((failure) => (
                      <li key={`${failure.rowNumber}-${failure.email}`}>
                        <span className="font-semibold">Row {failure.rowNumber}</span>
                        {failure.email ? ` · ${failure.email}` : ''}
                        {failure.message ? ` — ${failure.message}` : ''}
                      </li>
                    ))}
                  </ul>
                )}
              </AlertDescription>
            </Alert>
          )}

          {preview && (
            <section aria-labelledby="csv-preview-heading" className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <h3 id="csv-preview-heading" className="font-bold text-[#0D1F3C]">
                  CSV preview <span className="ml-1 text-xs font-medium text-[#526A88]">
                    {preview.rows.length.toLocaleString()} {preview.rows.length === 1 ? 'row' : 'rows'}
                  </span>
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  <Label htmlFor="user-import-mode" className="text-xs text-[#526A88]">Import mode</Label>
                  <select
                    id="user-import-mode"
                    className="h-8 max-w-full rounded-md border border-[#D6E0EB] bg-white px-2 text-xs text-[#0D1F3C] focus-visible:outline-2 focus-visible:outline-[#1BBFB0]"
                    value={skipExisting ? 'create-only' : 'create-and-update'}
                    disabled={submitting}
                    onChange={(event) => {
                      setSkipExisting(event.target.value === 'create-only')
                      setCheckAttempt((attempt) => attempt + 1)
                      setImportOutcome(null)
                      setServerFailures([])
                      setError(null)
                    }}
                  >
                    <option value="create-only">Create new users only</option>
                    <option value="create-and-update">Create new and update existing users</option>
                  </select>
                </div>
              </div>
              {preview.canImport && !checkedPreview && (
                <p role="status" className="flex items-center gap-2 text-sm text-[#526A88]">
                  <LoaderCircle className="size-4 animate-spin" />
                  Checking accounts and manager references…
                </p>
              )}

              {invalidPhoneRows.length > 0 && (
                <Alert variant="destructive" className="border-[#F4B6AE] bg-[#FFF5F3]">
                  <AlertCircle />
                  <AlertDescription>
                    <p className="font-semibold">
                      Check phone numbers on {invalidPhoneRows.length} {invalidPhoneRows.length === 1 ? 'row' : 'rows'} before importing.
                    </p>
                    <ul className="mt-1 max-h-24 list-disc space-y-1 overflow-y-auto pl-5">
                      {invalidPhoneRows.map((row) => (
                        <li key={row.rowNumber}>Row {row.rowNumber} · {row.values.email} — {row.errors.phone}</li>
                      ))}
                    </ul>
                  </AlertDescription>
                </Alert>
              )}

              {(checkError || blockedRows.length > 0) && (
                <Alert variant="destructive" className="border-[#F4B6AE] bg-[#FFF5F3]">
                  <AlertCircle />
                  <AlertDescription>
                    <p className="font-semibold">
                      {checkError || (managerBlockedRows.length > 0
                        ? `Check manager emails on ${managerBlockedRows.length} ${managerBlockedRows.length === 1 ? 'row' : 'rows'} before importing.`
                        : 'Resolve the blocked rows before importing.')}
                    </p>
                    {managerBlockedRows.length > 0 && (
                      <ul className="mt-1 max-h-24 list-disc space-y-1 overflow-y-auto pl-5">
                        {managerBlockedRows.map((row) => (
                          <li key={row.rowNumber}>Row {row.rowNumber} · {row.message}</li>
                        ))}
                      </ul>
                    )}
                    {otherBlockedRows.length > 0 && (
                      <details className="mt-1">
                        <summary className="cursor-pointer font-medium">
                          {managerBlockedRows.length > 0 ? 'View other blocked rows' : 'View blocked rows'}
                        </summary>
                        <ul className="mt-1 max-h-36 list-disc space-y-1 overflow-y-auto pl-5">
                          {otherBlockedRows.map((row) => (
                            <li key={row.rowNumber}>Row {row.rowNumber} · {row.email} — {row.message}</li>
                          ))}
                        </ul>
                      </details>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="mt-2"
                      onClick={() => setCheckAttempt((attempt) => attempt + 1)}
                    >
                      Check again
                    </Button>
                  </AlertDescription>
                </Alert>
              )}

              {(preview.fileErrors.length > 0 ||
                preview.missingHeaders.length > 0 ||
                preview.duplicateHeaders.length > 0) && (
                <Alert variant="destructive" className="border-[#F4B6AE] bg-[#FFF5F3]">
                  <AlertCircle />
                  <AlertDescription>
                    <ul className="list-disc space-y-1 pl-4">
                      {preview.fileErrors.map((message) => (
                        <li key={message}>{message}</li>
                      ))}
                      {preview.missingHeaders.length > 0 && (
                        <li>Missing required headers: {preview.missingHeaders.join(', ')}</li>
                      )}
                      {preview.duplicateHeaders.length > 0 && (
                        <li>Duplicate mapped headers: {preview.duplicateHeaders.join(', ')}</li>
                      )}
                    </ul>
                  </AlertDescription>
                </Alert>
              )}

              {preview.unknownHeaders.length > 0 && (
                <Alert className="border-[#E6D7A8] bg-[#FFFCF2] text-[#765F20]">
                  <AlertCircle />
                  <AlertDescription className="text-[#765F20]">
                    Unrecognised columns will be ignored: {preview.unknownHeaders.join(', ')}
                  </AlertDescription>
                </Alert>
              )}

              <div className="flex flex-wrap items-center gap-3" aria-live="polite">
                {importOutcome ? (
                  <>
                    <div className="rounded-full bg-[#E7F9F7] px-3 py-1 text-xs font-bold text-[#087C72]">
                      {importOutcome.successful} successful
                    </div>
                    <div className="rounded-full bg-[#F0F3F6] px-3 py-1 text-xs font-bold text-[#6D7D90]">
                      {importOutcome.skipped} skipped
                    </div>
                    <div className="rounded-full bg-[#FFF7E6] px-3 py-1 text-xs font-bold text-[#9A6500]">
                      {importOutcome.duplicate} duplicate
                    </div>
                    <div className={`rounded-full px-3 py-1 text-xs font-bold ${
                      importOutcome.failed > 0
                        ? 'bg-[#FFF0EE] text-[#C33D2F]'
                        : 'bg-[#F0F3F6] text-[#6D7D90]'
                    }`}>
                      {importOutcome.failed} failed
                    </div>
                  </>
                ) : (
                  <>
                    {checkedResults && (
                      <>
                        <div className="rounded-full bg-[#E7F9F7] px-3 py-1 text-xs font-bold text-[#087C72]">
                          {createCount} to create
                        </div>
                        {skipExisting ? (
                          <div className="rounded-full bg-[#F0F3F6] px-3 py-1 text-xs font-bold text-[#526A88]">
                            {existingCount} existing to skip
                          </div>
                        ) : (
                          <div className="rounded-full bg-[#EBF4FC] px-3 py-1 text-xs font-bold text-[#235E86]">
                            {updateCount} to update
                          </div>
                        )}
                      </>
                    )}
                    <div className="rounded-full bg-[#FFF7E6] px-3 py-1 text-xs font-bold text-[#9A6500]">
                      {duplicateCount} duplicate
                    </div>
                    <div className={`rounded-full px-3 py-1 text-xs font-bold ${
                      preview.invalidRowCount + blockedRows.length > 0
                        ? 'bg-[#FFF0EE] text-[#C33D2F]'
                        : 'bg-[#F0F3F6] text-[#6D7D90]'
                    }`}>
                      {preview.invalidRowCount + blockedRows.length} blocked
                    </div>
                  </>
                )}
                <div className="text-xs text-[#8A9BB0]">
                  Required fields are marked <span className="font-extrabold text-[#D94A3A]">*</span>
                </div>
                {importsManagers && (
                  <p className="text-xs font-medium text-[#526A88]">Managers and senior managers are processed first.</p>
                )}
              </div>

              <div className="max-h-105 overflow-auto rounded-xl border border-[#DFE6EE]">
                <table className="w-full min-w-262.5 table-fixed border-collapse text-left text-[10px] xl:text-[11px]" aria-labelledby="csv-preview-heading">
                  <colgroup>
                    <col className="w-[3%]" />
                    <col className="w-[5%]" />
                    {USER_IMPORT_COLUMNS.map((column) => (
                      <col key={column.key} />
                    ))}
                  </colgroup>
                  <thead className="sticky top-0 z-10 bg-[#F7F9FC]">
                    <tr className="border-b border-[#DFE6EE]">
                      <th className="bg-[#F7F9FC] px-1.5 py-2.5 text-center font-bold text-[#526A88]">
                        Row
                      </th>
                      <th className="px-1.5 py-2.5 font-bold text-[#526A88]">Status</th>
                      {USER_IMPORT_COLUMNS.map((column) => (
                        <th
                          key={column.key}
                          title={column.description}
                          className="wrap-break-word px-1.5 py-2.5 align-middle font-bold leading-4 text-[#526A88]"
                        >
                          {column.label}
                          {column.required && (
                            <span className="ml-0.5 text-[#D94A3A]">*</span>
                          )}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((row) => {
                      const checkedRow = checkByRow.get(row.rowNumber)
                      const serverFailure = failuresByRow.get(row.rowNumber)
                      const blocked = checkedRow?.status === 'failed' ? checkedRow : null
                      const duplicateMessage = row.duplicate?.message ??
                        (checkedRow?.reason === 'duplicate' ? checkedRow.message : undefined)

                      return (
                        <tr
                          key={row.rowNumber}
                          className={`border-b border-[#EDF1F5] last:border-0 ${
                            serverFailure || blocked
                              ? 'bg-[#FFF5F3]'
                              : duplicateMessage
                                ? 'bg-[#FFFCF2]'
                                : ''
                          }`}
                        >
                          <td className="bg-white px-1.5 py-2.5 text-center align-top font-bold text-[#526A88]">
                            {row.rowNumber}
                          </td>
                          <td className="px-1.5 py-2.5 align-top">
                            {serverFailure || blocked ? (
                              <span
                                title={serverFailure?.message ?? blocked?.message}
                                className="inline-flex items-center gap-0.5 font-bold text-[#C33D2F]"
                              >
                                <AlertCircle className="size-3 shrink-0" /> {serverFailure ? 'Failed' : 'Blocked'}
                              </span>
                            ) : duplicateMessage ? (
                              <span
                                title={duplicateMessage}
                                className="inline-flex items-center gap-0.5 font-bold text-[#9A6500]"
                              >
                                <AlertCircle className="size-3 shrink-0" /> Duplicate
                              </span>
                            ) : checkedRow?.reason === 'existing_account' ? (
                              <span title={checkedRow.message} className="font-bold text-[#526A88]">
                                Skip existing
                              </span>
                            ) : checkedRow?.status === 'created' || checkedRow?.status === 'updated' ? (
                              <span className={`inline-flex items-center gap-0.5 font-bold ${
                                checkedRow.status === 'updated' ? 'text-[#235E86]' : 'text-[#087C72]'
                              }`}>
                                <CheckCircle2 className="size-3 shrink-0" />
                                {checkedRow.status === 'updated' ? 'Update' : 'Create'}
                              </span>
                            ) : row.valid ? (
                              <span className="text-[#526A88]">Unchecked</span>
                            ) : (
                              <span
                                title={[
                                  ...Object.values(row.errors),
                                  ...row.rowErrors,
                                ].join('\n')}
                                className="inline-flex items-center gap-0.5 font-bold text-[#C33D2F]"
                              >
                                <AlertCircle className="size-3 shrink-0" /> Invalid
                              </span>
                            )}
                          </td>
                          {USER_IMPORT_COLUMNS.map((column) => {
                            const message = row.errors[column.key]
                            const managerCheck = column.key === 'managerEmail'
                              ? serverFailure?.managerCheck ?? checkedRow?.managerCheck
                              : undefined
                            return (
                              <td
                                key={column.key}
                                title={message}
                                className={`wrap-break-word px-1.5 py-2.5 align-top leading-4 ${
                                  message
                                    ? 'bg-[#FFF0EE] font-semibold text-[#B8372A]'
                                    : 'text-[#526A88]'
                                }`}
                              >
                                <span className="block wrap-break-word">
                                  {fieldValue(row.values, column.key)}
                                </span>
                                {message && (
                                  <span className="mt-1 block whitespace-normal text-[10px] leading-4">
                                    {message}
                                  </span>
                                )}
                                {managerCheck?.status === 'existing' && <span className="block text-[#087C72]">Existing user</span>}
                                {managerCheck?.status === 'in_csv' && (
                                  <span className="block text-[#235E86]">CSV row {managerCheck.rowNumber} · imports first</span>
                                )}
                                {managerCheck && 'message' in managerCheck && (
                                  <span title={managerCheck.message} className="block font-semibold text-[#B8372A]">
                                    {managerCheck.status === 'missing' ? 'Manager missing' : 'Check manager'}
                                  </span>
                                )}
                              </td>
                            )
                          })}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>

        <DialogFooter className="m-0 shrink-0 flex-row flex-wrap justify-end border-t border-[#E8EDF3] bg-[#F8FAFC] px-4 py-2.5 sm:px-6">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
            className="h-10 border-[#D6E0EB] bg-white px-5 text-[#526A88]"
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => void submitImport()}
            disabled={importDisabled}
            className="h-10 bg-[#1BBFB0] px-5 font-bold text-white hover:bg-[#16A99C]"
          >
            {submitting && <LoaderCircle className="animate-spin" />}
            {submitting
              ? `Importing ${importProgress?.completed || 0} of ${
                importProgress?.total ||
                ((preview?.validRowCount || 0) + (preview?.duplicateRowCount || 0))
              }`
              : `Import ${importCount} ${importCount === 1 ? 'user' : 'users'}${
                duplicateCount
                  ? ` · skip ${duplicateCount} duplicate${duplicateCount === 1 ? '' : 's'}`
                  : ''
              }`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
