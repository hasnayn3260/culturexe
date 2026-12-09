import { useState, useEffect, useRef } from 'react'
import { useAuth } from '../hooks/useAuth'
import {
  ALL_ORGANISATIONS,
  useOrganisationScope,
} from '../context/OrganisationScopeContext'
import { useAdminData } from '../hooks/useAdminData'
import { useSurvey } from '../hooks/useSurvey'
import supabase from '../lib/supabaseClient'
import { useSurveys } from '../features/survey/hooks/useSurveys'
import { QUESTION_TYPES, CHOICE_TYPES, typeInfo, parseQuestionsCSV, CSV_TEMPLATE } from '../data/surveyTypes'
import { getEffectiveSurveyStatus } from '../features/survey/utils/surveyStatus'
import {
  signedSurveyFileUrl,
  surveyFileName,
} from '../features/survey/services/surveyFilesClient'
import ConsultantSidebar from '../features/navigation/components/ConsultantSidebar'
import CultureXeMark from '../features/navigation/components/CultureXeMark'
import OrganisationsPage from '../features/organisations/pages/OrganisationsPage'
import SurveyManagementPage from '../features/survey/pages/SurveyManagementPage'
import SurveyTemplatesPage from '../features/survey-templates/pages/SurveyTemplatesPage'
import SurveyUsersTable, { sortSurveyUsers } from '../features/survey/components/SurveyUsersTable'
import UsersPage from '../features/users/pages/UsersPage'
import ProfilePage from '../features/profile/pages/ProfilePage'
import SettingsPage from '../features/profile/pages/SettingsPage'
import ControlListManagementPage from '../features/control-lists/pages/ControlListManagementPage'
import NewsManagementPage from '../features/news/pages/NewsManagementPage'
import IssuesPage from '../features/bug-reporting/pages/IssuesPage'
import MyIssuesPage from '../features/bug-reporting/pages/MyIssuesPage'
import { openBugReport } from '../features/bug-reporting/events'
import FeatureRequestsPage from '../features/feature-requests/pages/FeatureRequestsPage'
import MyFeatureRequestsPage from '../features/feature-requests/pages/MyFeatureRequestsPage'
import { openFeatureRequest } from '../features/feature-requests/events'
import ConsultantHomePage from '../features/home/pages/ConsultantHomePage'
import ResultThemeManager from '../features/client/components/ResultThemeManager'
import PercentageBar from '../features/analytics/components/PercentageBar'
import ScoreBar from '../features/analytics/components/ScoreBar'
import AnalysisScopeFilter from '../features/analytics/components/AnalysisScopeFilter'
import SubmissionQualitySummary from '../features/analytics/components/SubmissionQualitySummary'
import SurveyEngagementSummary from '../features/analytics/components/SurveyEngagementSummary'
import { calculateLikertMetrics } from '../features/analytics/utils/likertScore'
import {
  calculateDescriptiveStatistics,
  calculateLikertDistribution,
} from '../features/analytics/exports/analysisStatistics'
import { createAnalysedWorkbook } from '../features/analytics/exports/analysedWorkbook'
import {
  calculateSubmissionQuality,
  submissionQualityLabel,
} from '../features/analytics/utils/submissionQuality'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '../components/ui/sidebar'
import { Badge } from '../components/ui/badge'
import { Card } from '../components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs'
import { Button } from '../components/ui/button'
import { BarChart3, Bug, LayoutDashboard, Lightbulb, MailCheck, MessageSquareText, Users } from 'lucide-react'
import { showErrorToast } from '../lib/errors/normaliseClientError'
import './consultant.css'

// ── Helpers ────────────────────────────────────────────────

function calcTiming(submittedAt, liveStart, liveEnd) {
  if (!submittedAt) return null
  const sub = new Date(submittedAt).getTime()
  if (liveEnd && sub > new Date(liveEnd).getTime()) return 'late'
  if (liveStart && liveEnd) {
    const mid = new Date(liveStart).getTime() + (new Date(liveEnd).getTime() - new Date(liveStart).getTime()) / 2
    return sub < mid ? 'early' : 'on_time'
  }
  return 'on_time'
}

function surveyUrl(token) { return `${window.location.origin}/assess/${token}` }

function scoreColor(s) {
  if (s == null) return 'var(--text3)'
  if (s >= 70) return '#0A8A7E'
  if (s >= 50) return '#7A6030'
  return '#9A3825'
}

const ANALYSIS_GROUP_FIELDS = [
  { key: 'department', label: 'Department' },
  { key: 'branch', label: 'Team / Branch' },
  { key: 'position', label: 'Grade / Employment Level' },
  { key: 'location_site', label: 'Location / Site' },
  { key: 'job_title', label: 'Job Title' },
  { key: 'tenure', label: 'Tenure' },
]

const ALL_SURVEYS = 'all'
const MINIMUM_ANALYSIS_GROUP_SIZE = 5

// ── Export helpers (CSV / Excel / PDF) ─────────────────────

function downloadBlob(filename, content, mime) {
  const blob = new Blob([content], { type: mime })
  const url  = URL.createObjectURL(blob)
  const a    = document.createElement('a')
  a.href = url; a.download = filename
  document.body.appendChild(a); a.click(); document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

function cellToString(v) {
  if (v == null) return ''
  if (Array.isArray(v)) return v.join('; ')
  if (typeof v === 'object') {
    if (v.kind === 'survey_file') return surveyFileName(v)
    return Object.entries(v).map(([k, val]) => `${k}: ${val}`).join('; ')
  }
  return String(v)
}

function rowsToCSV(rows) {
  if (!rows.length) return ''
  const headers = Object.keys(rows[0])
  const esc = (v) => { const s = cellToString(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
  return [headers.map(esc).join(','), ...rows.map(r => headers.map(h => esc(r[h])).join(','))].join('\r\n')
}

async function downloadWorkbook(sheets, filename) {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()

  sheets.forEach(({ name, rows }) => {
    const ws = wb.addWorksheet(name.slice(0, 31))
    if (!rows.length) {
      ws.addRow(['No data available'])
      return
    }

    const headers = Object.keys(rows[0])
    ws.columns = headers.map(header => ({
      header,
      key: header,
      width: Math.min(
        Math.max(
          header.length + 2,
          ...rows.map(row => cellToString(row[header]).length + 2),
          12,
        ),
        60,
      ),
    }))
    rows.forEach(row => ws.addRow(headers.reduce((output, header) => {
      output[header] = cellToString(row[header])
      return output
    }, {})))

    const headerRow = ws.getRow(1)
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1A3560' } }
    headerRow.alignment = { vertical: 'middle' }
    ws.views = [{ state: 'frozen', ySplit: 1 }]
    ws.autoFilter = { from: 'A1', to: `${ws.getColumn(headers.length).letter}1` }
  })

  const buf = await wb.xlsx.writeBuffer()
  downloadBlob(filename, buf, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
}

// Real .xlsx via ExcelJS (so Excel doesn't warn about format/extension mismatch).
async function downloadXLSX(rows, filename) {
  await downloadWorkbook([{ name: 'Export', rows }], filename)
}

// Builds a real (text/vector) PDF using jsPDF + autotable — selectable text,
// not an image snapshot. `buildPdf(doc, autoTable)` draws the content.
async function exportToPDF(buildPdf, filename, orientation = 'portrait') {
  const { default: jsPDF }     = await import('jspdf')
  const { default: autoTable } = await import('jspdf-autotable')
  const doc = new jsPDF(orientation === 'landscape' ? 'l' : 'p', 'mm', 'a4')
  buildPdf(doc, autoTable)
  doc.save(filename)
}

function ExportMenu({ filename = 'export', getRows, buildPdf, pdfOrientation = 'portrait', exportExcel, options }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    function onDoc(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [])
  const date = new Date().toISOString().slice(0, 10)

  async function run(kind) {
    setOpen(false)
    try {
      setBusy(true)
      if (kind === 'pdf') {
        if (!buildPdf) { showErrorToast('Nothing to export yet.'); return }
        await exportToPDF(buildPdf, `${filename}-${date}.pdf`, pdfOrientation)
        return
      }
      if (kind === 'excel' && exportExcel) {
        await exportExcel(`${filename}-${date}.xlsx`)
        return
      }
      const rows = getRows ? getRows() : []
      if (!rows.length) { showErrorToast('Nothing to export yet.'); return }
      if (kind === 'csv')   downloadBlob(`${filename}-${date}.csv`, '﻿' + rowsToCSV(rows), 'text/csv;charset=utf-8;')
      if (kind === 'excel') await downloadXLSX(rows, `${filename}-${date}.xlsx`)
    } catch (e) {
      console.error('Export error:', e); showErrorToast(e)
    } finally { setBusy(false) }
  }

  async function runCustom(option) {
    setOpen(false)
    try {
      setBusy(true)
      await option.action(`${filename}-${date}`)
    } catch (error) {
      console.error('Export error:', error)
      showErrorToast(error)
    } finally {
      setBusy(false)
    }
  }

  const defaultOptions = [
    { k: 'excel', label: 'Excel (.xlsx)' },
    { k: 'csv', label: 'CSV (.csv)' },
    { k: 'pdf', label: 'PDF (.pdf)' },
  ]

  return (
    <div ref={ref} className="export-toolbar" style={{ position: 'relative', display: 'inline-block' }}>
      <button className="btn btn-outline btn-sm" onClick={() => setOpen(o => !o)} disabled={busy}>
        {busy ? 'Exporting…' : '⤓ Export ▾'}
      </button>
      {open && (
        <div style={{ position: 'absolute', right: 0, top: '100%', marginTop: 4, background: 'var(--white)', border: '1px solid var(--border)', borderRadius: 8, boxShadow: '0 4px 16px rgba(0,0,0,0.14)', zIndex: 50, minWidth: options ? 230 : 150, overflow: 'hidden' }}>
          {(options || defaultOptions).map((option, index, menuOptions) => (
            <div key={option.k}>
              {options && (index === 0 || option.group !== menuOptions[index - 1].group) && (
                <div style={{ padding: '8px 14px 4px', borderTop: index === 0 ? 'none' : '1px solid var(--border)', color: 'var(--text3)', fontSize: 10, fontWeight: 800, letterSpacing: 0.8, textTransform: 'uppercase' }}>
                  {option.group}
                </div>
              )}
              <button onClick={() => options ? runCustom(option) : run(option.k)}
                style={{ display: 'block', width: '100%', textAlign: 'left', padding: options ? '7px 14px 9px' : '9px 14px', background: 'none', border: 'none', cursor: 'pointer', fontSize: 13, color: 'var(--navy)', fontFamily: 'inherit' }}
                onMouseEnter={e => e.currentTarget.style.background = 'var(--bg)'} onMouseLeave={e => e.currentTarget.style.background = 'none'}>
                {option.label}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Option sub-editors ─────────────────────────────────────

function ChoicesEditor({ choices, onChange }) {
  return (
    <div className="form-group">
      <label className="form-label">Options</label>
      {choices.map((c, i) => (
        <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
          <input
            className="form-input"
            type="text"
            placeholder={`Option ${i + 1}`}
            value={c}
            onChange={e => onChange(choices.map((x, j) => j === i ? e.target.value : x))}
            style={{ flex: 1, padding: '8px 12px', fontSize: 13 }}
          />
          <button
            onClick={() => onChange(choices.filter((_, j) => j !== i))}
            disabled={choices.length <= 2}
            style={{ background: 'none', border: '1px solid var(--border)', borderRadius: 7, padding: '0 10px', cursor: choices.length <= 2 ? 'not-allowed' : 'pointer', color: 'var(--coral)', opacity: choices.length <= 2 ? 0.3 : 1 }}
          >×</button>
        </div>
      ))}
      <button className="btn btn-outline btn-sm" style={{ marginTop: 4 }} onClick={() => onChange([...choices, ''])}>
        + Add Option
      </button>
    </div>
  )
}

function RatingEditor({ config, onChange }) {
  const set = (k, v) => onChange({ ...config, [k]: v })
  return (
    <div className="form-group">
      <label className="form-label">Scale Configuration</label>
      <div className="form-row" style={{ marginBottom: 8 }}>
        <div>
          <label className="form-label" style={{ fontSize: 12 }}>Min Value</label>
          <input className="form-input" type="number" value={config.min} onChange={e => set('min', e.target.value)} style={{ padding: '8px 12px' }} />
        </div>
        <div>
          <label className="form-label" style={{ fontSize: 12 }}>Max Value</label>
          <input className="form-input" type="number" value={config.max} onChange={e => set('max', e.target.value)} style={{ padding: '8px 12px' }} />
        </div>
      </div>
      <div className="form-row">
        <div>
          <label className="form-label" style={{ fontSize: 12 }}>Min Label <span style={{ color: 'var(--text3)', fontWeight: 400 }}>(optional)</span></label>
          <input className="form-input" type="text" placeholder="e.g. Not at all" value={config.min_label} onChange={e => set('min_label', e.target.value)} style={{ padding: '8px 12px' }} />
        </div>
        <div>
          <label className="form-label" style={{ fontSize: 12 }}>Max Label <span style={{ color: 'var(--text3)', fontWeight: 400 }}>(optional)</span></label>
          <input className="form-input" type="text" placeholder="e.g. Extremely" value={config.max_label} onChange={e => set('max_label', e.target.value)} style={{ padding: '8px 12px' }} />
        </div>
      </div>
      <div style={{ marginTop: 8, padding: '10px 14px', background: 'var(--bg)', borderRadius: 8, fontSize: 12.5, color: 'var(--text3)' }}>
        Preview: {config.min_label && <strong style={{ color: 'var(--text2)' }}>{config.min_label} </strong>}
        {Array.from({ length: Math.min(Number(config.max) - Number(config.min) + 1, 10) }, (_, i) => (
          <span key={i} style={{ display: 'inline-block', width: 28, height: 28, lineHeight: '28px', textAlign: 'center', margin: '0 2px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 12, color: 'var(--navy)' }}>{Number(config.min) + i}</span>
        ))}
        {Number(config.max) - Number(config.min) >= 10 && <span>…{config.max}</span>}
        {config.max_label && <strong style={{ color: 'var(--text2)' }}> {config.max_label}</strong>}
      </div>
    </div>
  )
}

function MatrixEditor({ rows, cols, onChangeRows, onChangeCols }) {
  return (
    <div className="form-row" style={{ alignItems: 'flex-start' }}>
      <div className="form-group">
        <label className="form-label">Row Labels</label>
        {rows.map((r, i) => (
          <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
            <input className="form-input" type="text" placeholder={`Row ${i + 1}`} value={r} onChange={e => onChangeRows(rows.map((x, j) => j === i ? e.target.value : x))} style={{ flex: 1, padding: '8px 12px', fontSize: 13 }} />
            <button onClick={() => onChangeRows(rows.filter((_, j) => j !== i))} disabled={rows.length <= 1} style={{ background: 'none', border: '1px solid var(--border)', borderRadius: 7, padding: '0 10px', cursor: rows.length <= 1 ? 'not-allowed' : 'pointer', color: 'var(--coral)', opacity: rows.length <= 1 ? 0.3 : 1 }}>×</button>
          </div>
        ))}
        <button className="btn btn-outline btn-sm" style={{ marginTop: 4 }} onClick={() => onChangeRows([...rows, ''])}>+ Row</button>
      </div>
      <div className="form-group">
        <label className="form-label">Column Labels</label>
        {cols.map((c, i) => (
          <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
            <input className="form-input" type="text" placeholder={`Col ${i + 1}`} value={c} onChange={e => onChangeCols(cols.map((x, j) => j === i ? e.target.value : x))} style={{ flex: 1, padding: '8px 12px', fontSize: 13 }} />
            <button onClick={() => onChangeCols(cols.filter((_, j) => j !== i))} disabled={cols.length <= 2} style={{ background: 'none', border: '1px solid var(--border)', borderRadius: 7, padding: '0 10px', cursor: cols.length <= 2 ? 'not-allowed' : 'pointer', color: 'var(--coral)', opacity: cols.length <= 2 ? 0.3 : 1 }}>×</button>
          </div>
        ))}
        <button className="btn btn-outline btn-sm" style={{ marginTop: 4 }} onClick={() => onChangeCols([...cols, ''])}>+ Column</button>
      </div>
    </div>
  )
}

// ── Question Form ──────────────────────────────────────────

function QuestionForm({ initial, onSave, onCancel }) {
  const [form, setForm] = useState({
    text:          initial?.text          || '',
    hint:          initial?.hint          || '',
    question_type: initial?.question_type || 'LIKERT',
    dimension:     initial?.dimension     || '',
  })
  const [choices,     setChoices]     = useState(initial?.options?.choices      || ['', ''])
  const [rating,      setRating]      = useState({ min: initial?.options?.min ?? 1, max: initial?.options?.max ?? 10, min_label: initial?.options?.min_label || '', max_label: initial?.options?.max_label || '' })
  const [matrixRows,  setMatrixRows]  = useState(initial?.options?.rows         || ['', ''])
  const [matrixCols,  setMatrixCols]  = useState(initial?.options?.cols         || ['', '', ''])

  const type = form.question_type
  const valid = form.text.trim().length > 0

  function buildOptions() {
    if (CHOICE_TYPES.includes(type)) {
      const filtered = choices.filter(c => c.trim())
      return filtered.length ? { choices: filtered } : null
    }
    if (type === 'RATING_SCALE') return { min: Number(rating.min), max: Number(rating.max), min_label: rating.min_label, max_label: rating.max_label }
    if (type === 'MATRIX') return { rows: matrixRows.filter(r => r.trim()), cols: matrixCols.filter(c => c.trim()) }
    return null
  }

  return (
    <div style={{ background: 'var(--bg)', borderRadius: 10, padding: 20, border: '1px solid var(--border)' }}>
      {/* Question text */}
      <div className="form-group">
        <label className="form-label">Question Text *</label>
        <textarea
          className="form-input"
          style={{ height: 72, resize: 'vertical', fontFamily: 'inherit' }}
          placeholder="e.g. I feel proud to work for this organisation."
          value={form.text}
          onChange={e => setForm(p => ({ ...p, text: e.target.value }))}
        />
      </div>

      {/* Type + dimension */}
      <div className="form-row">
        <div className="form-group">
          <label className="form-label">Question Type</label>
          <select
            className="form-input"
            value={type}
            onChange={e => setForm(p => ({ ...p, question_type: e.target.value }))}
          >
            {QUESTION_TYPES.map(t => (
              <option key={t.value} value={t.value}>{t.icon}  {t.label} — {t.desc}</option>
            ))}
          </select>
        </div>
        <div className="form-group">
          <label className="form-label">Dimension / Theme <span style={{ color: 'var(--text3)', fontWeight: 400 }}>(optional)</span></label>
          <input
            className="form-input"
            type="text"
            placeholder="e.g. Leadership, Culture…"
            value={form.dimension}
            onChange={e => setForm(p => ({ ...p, dimension: e.target.value }))}
          />
        </div>
      </div>

      {/* Hint */}
      <div className="form-group">
        <label className="form-label">Hint / Sub-text <span style={{ color: 'var(--text3)', fontWeight: 400 }}>(optional)</span></label>
        <input
          className="form-input"
          type="text"
          placeholder="Shown below the question to guide respondents…"
          value={form.hint}
          onChange={e => setForm(p => ({ ...p, hint: e.target.value }))}
        />
      </div>

      {/* Conditional options UI */}
      {CHOICE_TYPES.includes(type) && (
        <ChoicesEditor choices={choices} onChange={setChoices} />
      )}
      {type === 'RATING_SCALE' && (
        <RatingEditor config={rating} onChange={setRating} />
      )}
      {type === 'MATRIX' && (
        <MatrixEditor rows={matrixRows} cols={matrixCols} onChangeRows={setMatrixRows} onChangeCols={setMatrixCols} />
      )}

      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
        <button className="btn btn-outline btn-sm" onClick={onCancel}>Cancel</button>
        <button className="btn btn-teal btn-sm" onClick={() => onSave({ ...form, options: buildOptions() })} disabled={!valid}>
          {initial ? 'Update Question' : 'Add Question'} →
        </button>
      </div>
    </div>
  )
}

// ── CSV Import Modal ───────────────────────────────────────

function CSVImportModal({ onImport, onClose }) {
  const [csvText, setCsvText]   = useState('')
  const [preview, setPreview]   = useState(null)
  const [errors, setErrors]     = useState([])
  const [importing, setImporting] = useState(false)
  const fileRef = useRef(null)

  function handleParse() {
    const { questions, errors: errs } = parseQuestionsCSV(csvText)
    setErrors(errs)
    setPreview(questions)
  }

  function handleFileRead(e) {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = ev => { setCsvText(ev.target.result); setPreview(null); setErrors([]) }
    reader.readAsText(file)
  }

  function downloadTemplate() {
    const blob = new Blob([CSV_TEMPLATE], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a'); a.href = url; a.download = 'survey_questions_template.csv'; a.click()
    URL.revokeObjectURL(url)
  }

  async function handleImport() {
    if (!preview?.length || importing) return
    setImporting(true)
    try {
      await onImport(preview)
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ width: 640, maxWidth: '95vw' }} onClick={e => e.stopPropagation()}>
        <div className="modal-title">Import Questions from CSV</div>
        <div className="modal-sub">Upload or paste a CSV file. Each row becomes one question.</div>

        {/* Template download + column guide */}
        <div style={{ background: 'var(--bg)', borderRadius: 10, padding: '14px 16px', marginBottom: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--navy)' }}>CSV Column Format</span>
            <button className="btn btn-outline btn-sm" onClick={downloadTemplate}>⬇ Download Template</button>
          </div>
          <div style={{ fontFamily: 'monospace', fontSize: 11.5, color: 'var(--text2)', lineHeight: 1.8, overflowX: 'auto', whiteSpace: 'nowrap' }}>
            <span style={{ color: 'var(--teal)', fontWeight: 700 }}>type</span>
            <span style={{ color: 'var(--text3)' }}>, </span>
            <span style={{ color: 'var(--navy)', fontWeight: 700 }}>text</span>
            <span style={{ color: 'var(--text3)' }}>, hint, dimension, options</span>
            <br />
            {[
              { t: 'SINGLE_CHOICE / MULTI_CHOICE / DROPDOWN', o: 'Choice A|Choice B|Choice C' },
              { t: 'RATING_SCALE', o: 'min|max|min_label|max_label   e.g. 1|10|Not likely|Highly likely' },
              { t: 'MATRIX', o: 'rows=R1,R2;cols=C1,C2,C3' },
              { t: 'LIKERT / SHORT_TEXT / LONG_TEXT / DATE / TIME / FILE', o: '(no options needed)' },
            ].map(({ t, o }) => (
              <div key={t}>
                <span style={{ color: 'var(--blue)', fontWeight: 600 }}>{t}</span>
                <span style={{ color: 'var(--text3)' }}>  →  {o}</span>
              </div>
            ))}
          </div>
        </div>

        {/* File input */}
        <div style={{ display: 'flex', gap: 10, marginBottom: 12 }}>
          <input ref={fileRef} type="file" accept=".csv,text/csv" style={{ display: 'none' }} onChange={handleFileRead} />
          <button className="btn btn-outline btn-sm" onClick={() => fileRef.current.click()}>📂 Upload CSV File</button>
          <span style={{ fontSize: 12, color: 'var(--text3)', alignSelf: 'center' }}>or paste below</span>
        </div>

        <div className="form-group">
          <textarea
            className="form-input"
            style={{ height: 160, fontFamily: 'monospace', fontSize: 12.5, resize: 'vertical' }}
            placeholder={`type,text,hint,dimension,options\nLIKERT,"How do you rate leadership?","Consider your manager","Leadership",\nSINGLE_CHOICE,"What is your department?",,,HR|Finance|IT`}
            value={csvText}
            onChange={e => { setCsvText(e.target.value); setPreview(null); setErrors([]) }}
          />
        </div>

        {errors.length > 0 && (
          <div className="insight alert mb-16">
            <div className="insight-title">⚠ Parse errors</div>
            {errors.map((e, i) => <div key={i} className="insight-text">{e}</div>)}
          </div>
        )}

        {/* Preview */}
        {preview && preview.length > 0 && (
          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--navy)', marginBottom: 8 }}>
              Preview — {preview.length} question{preview.length !== 1 ? 's' : ''} to import
            </div>
            <div style={{ maxHeight: 200, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
              {preview.map((q, i) => {
                const info = typeInfo(q.question_type)
                return (
                  <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, background: 'var(--bg)', borderRadius: 8, padding: '10px 14px' }}>
                    <span style={{ fontSize: 16, flexShrink: 0, marginTop: 1 }}>{info.icon}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--navy)', lineHeight: 1.45 }}>{q.text}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 2 }}>
                        {info.label}{q.dimension ? ` · ${q.dimension}` : ''}
                        {q.options?.choices ? ` · ${q.options.choices.length} options` : ''}
                        {q.options?.rows ? ` · ${q.options.rows.length} rows × ${q.options.cols?.length || 0} cols` : ''}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button className="btn btn-outline" onClick={onClose} disabled={importing}>Cancel</button>
          {!preview && (
            <button className="btn btn-outline" onClick={handleParse} disabled={!csvText.trim()}>Parse →</button>
          )}
          {preview && preview.length > 0 && (
            <button className="btn btn-teal" onClick={handleImport} disabled={importing}>
              {importing
                ? 'Importing…'
                : `Import ${preview.length} Question${preview.length !== 1 ? 's' : ''} →`}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Analytics: per-question card ───────────────────────────

function SurveyFileLink({ value, index }) {
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState('')

  async function openFile() {
    const downloadWindow = window.open('about:blank', '_blank')
    if (downloadWindow) downloadWindow.opener = null
    setOpening(true)
    setError('')
    try {
      const url = await signedSurveyFileUrl(value)
      if (downloadWindow) downloadWindow.location.replace(url)
      else window.location.assign(url)
    } catch (openError) {
      downloadWindow?.close()
      setError(openError?.message || 'The survey file could not be opened.')
    } finally {
      setOpening(false)
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={openFile}
        disabled={opening}
        style={{ width: '100%', border: 0, color: 'var(--teal)', fontSize: 13, textAlign: 'left', wordBreak: 'break-all', display: 'block', padding: '6px 10px', background: 'var(--bg)', borderRadius: 7, cursor: opening ? 'wait' : 'pointer', fontFamily: 'inherit' }}
      >
        📎 {opening ? 'Preparing secure download…' : surveyFileName(value, `File ${index + 1}`)}
      </button>
      {error && <div style={{ marginTop: 4, fontSize: 11.5, color: 'var(--coral)' }}>{error}</div>}
    </div>
  )
}

function QuestionAnalyticsHeader({ q }) {
  const info = typeInfo(q.question_type)

  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <span style={{ fontSize: 14 }}>{info.icon}</span>
        <span className="badge badge-slate" style={{ fontSize: 10.5 }}>{info.label}</span>
        {q.dimension && <span className="badge badge-teal" style={{ fontSize: 10.5 }}>{q.dimension}</span>}
      </div>
      <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--navy)', lineHeight: 1.5 }}>Q{q.order_num + 1}. {q.text}</div>
      {q.hint && <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 2 }}>{q.hint}</div>}
    </div>
  )
}

function QuestionAnalyticsCard({ q, responses }) {
  const rawAnswers = responses.map(r => r.answers?.[q.id]).filter(v => v != null)
  const type = q.question_type

  function scoreColor(s) {
    if (s == null) return 'var(--text3)'
    if (s >= 70) return '#0A8A7E'
    if (s >= 50) return '#7A6030'
    return '#9A3825'
  }

  const cardStyle = { marginBottom: 16, padding: '20px 24px', background: 'var(--white)', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border)' }

  if (rawAnswers.length === 0) {
    return (
      <div style={cardStyle}>
        <QuestionAnalyticsHeader q={q} />
        <div style={{ fontSize: 13, color: 'var(--text3)', fontStyle: 'italic' }}>No responses yet.</div>
      </div>
    )
  }

  // TEXT types
  if (['SHORT_TEXT', 'LONG_TEXT', 'text'].includes(type)) {
    return (
      <div style={cardStyle}>
        <QuestionAnalyticsHeader q={q} />
        <div style={{ maxHeight: 260, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {rawAnswers.map((t, i) => (
            <div key={i} style={{ background: 'var(--bg)', borderRadius: 8, padding: '10px 14px', fontSize: 13.5, color: 'var(--text)', lineHeight: 1.6 }}>"{t}"</div>
          ))}
        </div>
      </div>
    )
  }

  // DATE / TIME
  if (['DATE', 'TIME'].includes(type)) {
    const counts = rawAnswers.reduce((acc, v) => { acc[v] = (acc[v] || 0) + 1; return acc }, {})
    const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1])
    return (
      <div style={cardStyle}>
        <QuestionAnalyticsHeader q={q} />
        <div style={{ maxHeight: 200, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
          {sorted.map(([val, count]) => (
            <div key={val} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 10px', background: 'var(--bg)', borderRadius: 7, fontSize: 13 }}>
              <span style={{ color: 'var(--navy)' }}>{val}</span>
              <span style={{ fontWeight: 700, color: 'var(--teal)' }}>{count}</span>
            </div>
          ))}
        </div>
      </div>
    )
  }

  // FILE
  if (type === 'FILE') {
    return (
      <div style={cardStyle}>
        <QuestionAnalyticsHeader q={q} />
        <div style={{ maxHeight: 200, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
          {rawAnswers.map((file, i) => (
            <SurveyFileLink key={`${surveyFileName(file)}-${i}`} value={file} index={i} />
          ))}
        </div>
      </div>
    )
  }

  // SINGLE_CHOICE / DROPDOWN
  if (['SINGLE_CHOICE', 'DROPDOWN'].includes(type)) {
    const choices = q.options?.choices || [...new Set(rawAnswers)]
    const maxCount = Math.max(...choices.map(c => rawAnswers.filter(a => a === c).length), 1)
    return (
      <div style={cardStyle}>
        <QuestionAnalyticsHeader q={q} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {choices.map(c => {
            const count = rawAnswers.filter(a => a === c).length
            const pct = Math.round((count / rawAnswers.length) * 100)
            return (
              <div key={c}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                  <span style={{ color: 'var(--navy)' }}>{c}</span>
                  <span style={{ fontWeight: 700, color: 'var(--text2)' }}>{count} <span style={{ fontWeight: 400, color: 'var(--text3)' }}>({pct}%)</span></span>
                </div>
                <PercentageBar value={(count / maxCount) * 100} height={8} label={`${c} response distribution`} />
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  // MULTI_CHOICE
  if (type === 'MULTI_CHOICE') {
    const choices = q.options?.choices || [...new Set(rawAnswers.flat())]
    const totalResponded = rawAnswers.length
    const maxCount = Math.max(...choices.map(c => rawAnswers.filter(a => Array.isArray(a) && a.includes(c)).length), 1)
    return (
      <div style={cardStyle}>
        <QuestionAnalyticsHeader q={q} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {choices.map(c => {
            const count = rawAnswers.filter(a => Array.isArray(a) && a.includes(c)).length
            const pct = Math.round((count / totalResponded) * 100)
            return (
              <div key={c}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                  <span style={{ color: 'var(--navy)' }}>{c}</span>
                  <span style={{ fontWeight: 700, color: 'var(--text2)' }}>{count} <span style={{ fontWeight: 400, color: 'var(--text3)' }}>({pct}%)</span></span>
                </div>
                <PercentageBar value={(count / maxCount) * 100} height={8} fill="linear-gradient(90deg,#3A8FC4,#5AADD4)" label={`${c} response distribution`} />
              </div>
            )
          })}
          <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 4 }}>% of respondents who selected each option</div>
        </div>
      </div>
    )
  }

  // RATING_SCALE
  if (type === 'RATING_SCALE') {
    const { min = 1, max = 10, min_label = '', max_label = '' } = q.options || {}
    const nums = rawAnswers.map(Number).filter(n => !isNaN(n))
    const avg = nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null
    const scale = Array.from({ length: Number(max) - Number(min) + 1 }, (_, i) => Number(min) + i)
    const dist = scale.map(v => nums.filter(n => n === v).length)
    const maxDist = Math.max(...dist, 1)
    const barColors = ['#E8563A', '#C9B882', '#8A9BB0', '#3A8FC4', '#1BBFB0']
    return (
      <div style={cardStyle}>
        <QuestionAnalyticsHeader q={q} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 20, marginBottom: 16 }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 36, fontWeight: 800, color: '#1BBFB0', lineHeight: 1 }}>{avg?.toFixed(1) ?? '—'}</div>
            <div style={{ fontSize: 11, color: 'var(--text3)' }}>avg out of {max}</div>
          </div>
          <div style={{ flex: 1 }}>
            {min_label && <div style={{ fontSize: 12, color: 'var(--text3)', marginBottom: 4 }}>{min_label} → {max_label}</div>}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 4, alignItems: 'flex-end', height: 64 }}>
          {dist.map((count, i) => {
            const v = Number(min) + i
            const color = barColors[Math.floor((i / scale.length) * barColors.length)] || barColors[4]
            return (
              <div key={v} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                <div style={{ fontSize: 9.5, fontWeight: 700, color: count > 0 ? 'var(--text2)' : 'transparent' }}>{count}</div>
                <div style={{ width: '100%', borderRadius: '3px 3px 0 0', height: Math.max(4, (count / maxDist) * 48), background: color }} />
                <div style={{ fontSize: 9, color: 'var(--text3)', textAlign: 'center' }}>{v}</div>
              </div>
            )
          })}
        </div>
        {(min_label || max_label) && (
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--text3)', marginTop: 4 }}>
            <span>{min_label}</span><span>{max_label}</span>
          </div>
        )}
      </div>
    )
  }

  // MATRIX
  if (type === 'MATRIX') {
    const { rows = [], cols = [] } = q.options || {}
    return (
      <div style={cardStyle}>
        <QuestionAnalyticsHeader q={q} />
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left', padding: '8px 12px', color: 'var(--text3)', fontWeight: 500, borderBottom: '1px solid var(--border)', minWidth: 120 }}>Row</th>
                {cols.map(c => (
                  <th key={c} style={{ textAlign: 'center', padding: '8px 10px', color: 'var(--text3)', fontWeight: 500, borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' }}>{c}</th>
                ))}
                <th style={{ textAlign: 'center', padding: '8px 10px', color: 'var(--teal)', fontWeight: 600, borderBottom: '1px solid var(--border)' }}>Most Chosen</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => {
                const rowAnswers = rawAnswers.map(a => a?.[row]).filter(Boolean)
                const colCounts = cols.map(c => rowAnswers.filter(v => v === c).length)
                const maxIdx = colCounts.indexOf(Math.max(...colCounts))
                return (
                  <tr key={row}>
                    <td style={{ padding: '8px 12px', fontWeight: 500, color: 'var(--navy)', borderBottom: ri < rows.length - 1 ? '1px solid var(--border)' : 'none' }}>{row}</td>
                    {colCounts.map((count, ci) => (
                      <td key={ci} style={{ textAlign: 'center', padding: '8px 10px', borderBottom: ri < rows.length - 1 ? '1px solid var(--border)' : 'none', fontWeight: ci === maxIdx && count > 0 ? 700 : 400, color: ci === maxIdx && count > 0 ? '#0A8A7E' : 'var(--text2)', background: ci === maxIdx && count > 0 ? 'var(--teal-light)' : 'transparent' }}>
                        {count}
                      </td>
                    ))}
                    <td style={{ textAlign: 'center', padding: '8px 10px', borderBottom: ri < rows.length - 1 ? '1px solid var(--border)' : 'none', fontSize: 12, color: '#0A8A7E', fontWeight: 600 }}>
                      {colCounts[maxIdx] > 0 ? cols[maxIdx] : '—'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    )
  }

  // LIKERT (and legacy 'likert')
  const vals = rawAnswers.map(Number).filter(n => !isNaN(n) && n >= 1 && n <= 5)
  const metrics = calculateLikertMetrics(vals)
  const avg = metrics?.average ?? null
  const score = metrics ? Math.round(metrics.percentage) : null
  const dist = [1, 2, 3, 4, 5].map(n => vals.filter(v => v === n).length)
  const maxDist = Math.max(...dist, 1)
  const barColors = ['#E8563A', '#C9B882', '#8A9BB0', '#3A8FC4', '#1BBFB0']
  return (
    <div style={cardStyle}>
      <QuestionAnalyticsHeader q={q} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <div style={{ flex: 1 }}><ScoreBar score={score} height={8} label={`Normalised score for ${q.text}`} /></div>
        <span style={{ fontWeight: 800, fontSize: 18, color: scoreColor(score), minWidth: 48, textAlign: 'right' }}>{score != null ? `${score}%` : '—'}</span>
      </div>
      <div style={{ display: 'flex', gap: 4, alignItems: 'flex-end', height: 56 }}>
        {dist.map((count, i) => (
          <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
            <div style={{ fontSize: 9.5, fontWeight: 700, color: count > 0 ? 'var(--text2)' : 'transparent' }}>{count}</div>
            <div style={{ width: '100%', borderRadius: '3px 3px 0 0', height: Math.max(4, (count / maxDist) * 44), background: barColors[i] }} />
            <div style={{ fontSize: 9.5, color: 'var(--text3)' }}>{i + 1}</div>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9.5, color: 'var(--text3)', marginTop: 3 }}>
        <span>Strongly Disagree</span><span>Strongly Agree</span>
      </div>
      <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 6 }}>Average: {avg?.toFixed(2) ?? '—'} / 5</div>
    </div>
  )
}

// ── Main Portal ────────────────────────────────────────────

export default function ConsultantPortal() {
  const { profile, role } = useAuth()
  const { organisationScope, setOrganisationScope } = useOrganisationScope()
  const [surveyScope, setSurveyScope] = useState(ALL_SURVEYS)
  const { users, organisations, loading: usersLoading } = useAdminData()
  const {
    surveys: managedSurveys,
    loading: managedSurveysLoading,
  } = useSurveys(
    organisationScope === ALL_ORGANISATIONS ? null : organisationScope,
  )
  const currentManagedSurveys = managedSurveys.filter(item => !item.archivedAt)
  const effectiveSurveyScope = (
    surveyScope === ALL_SURVEYS ||
    managedSurveysLoading ||
    currentManagedSurveys.some(({ id }) => id === surveyScope)
  ) ? surveyScope : ALL_SURVEYS
  const {
    survey, surveys, questions, respondents: rawRespondents, responses: rawResponses, loading,
    updateSurvey, addQuestion, updateQuestion, deleteQuestion, deleteAllQuestions, moveQuestion,
    addRespondents, removeRespondent, sendReminders,
  } = useSurvey(organisationScope, effectiveSurveyScope)
  const analyticsManagedSurveys = managedSurveys.filter(item => !item.analyticsExcluded)
  const dashboardManagedSurveys = analyticsManagedSurveys.filter(item => (
    effectiveSurveyScope === ALL_SURVEYS || item.id === effectiveSurveyScope
  ))

  // Every response must belong to a respondent in the organisation-scoped survey.
  // Keeping that comparison here prevents a mismatched response row from
  // affecting Dashboard, Analytics, exports, or reminders.
  const respondents  = rawRespondents
  const respondentIds = new Set(respondents.map(respondent => respondent.id))
  const responses    = rawResponses.filter(response => respondentIds.has(response.respondent_id))

  const [screen, setScreen] = useState('home')
  const [dashboardTab, setDashboardTab] = useState('overview')
  const [surveyUserSort, setSurveyUserSort] = useState({
    key: 'firstName',
    direction: 'asc',
  })
  const isSuperAdmin = role === 'superadmin' || role === 'super_admin'

  function changeScreen(nextScreen) {
    const permittedScreen = nextScreen === 'survey-templates' && !isSuperAdmin
      ? 'dashboard'
      : nextScreen
    setScreen(permittedScreen)
    if (permittedScreen !== 'survey') {
      const url = new URL(window.location.href)
      url.searchParams.delete('surveyId')
      url.searchParams.delete('surveyTab')
      window.history.replaceState(window.history.state, '', url)
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }

  useEffect(() => {
    if (
      usersLoading ||
      organisationScope === ALL_ORGANISATIONS ||
      organisations.some(({ id }) => id === organisationScope)
    ) return

    setOrganisationScope(ALL_ORGANISATIONS)
  }, [organisationScope, organisations, setOrganisationScope, usersLoading])

  // Export targets (for PDF capture)
  const dashboardRef = useRef(null)
  const analyticsRef = useRef(null)

  // Survey form
  const [surveyForm, setSurveyForm]     = useState({ title: '', description: '', live_start: '', live_end: '' })
  const [savingSurvey, setSavingSurvey] = useState(false)

  // Question builder
  const [addingQ, setAddingQ]         = useState(false)
  const [editingQId, setEditingQId]   = useState(null)

  // CSV import
  const [showCSV, setShowCSV]         = useState(false)

  // Invite
  const [inviteRows, setInviteRows]   = useState([{ email: '', name: '', department: '', job_title: '' }])
  const [inviting, setInviting]       = useState(false)
  const [inviteMsg, setInviteMsg]     = useState(null)
  const [reminderMsg, setReminderMsg] = useState(null)
  const [reminderSending, setReminderSending] = useState(false)
  const [openLinkCopied, setOpenLinkCopied] = useState(false)

  // Analytics filter
  const [analysisGroupField, setAnalysisGroupField] = useState('')
  const [analysisGroupValue, setAnalysisGroupValue] = useState('')
  const [analyticsTab, setAnalyticsTab] = useState('responses')

  function handleOrganisationScopeChange(nextOrganisationScope) {
    setOrganisationScope(nextOrganisationScope)
    setSurveyScope(ALL_SURVEYS)
    setAnalysisGroupField('')
    setAnalysisGroupValue('')
  }

  function handleSurveyScopeChange(nextSurveyScope) {
    setSurveyScope(nextSurveyScope)
    setAnalysisGroupField('')
    setAnalysisGroupValue('')
  }

  function handleHomeNavigate(destination) {
    if (destination.organisation_id) setOrganisationScope(destination.organisation_id)
    if (destination.survey_id) setSurveyScope(destination.survey_id)

    if (destination.destination_type === 'review-comment') {
      const url = new URL(window.location.href)
      url.searchParams.set('surveyId', destination.survey_id)
      url.searchParams.set('surveyTab', 'builder')
      if (destination.question_id) url.searchParams.set('questionId', destination.question_id)
      window.history.replaceState(window.history.state, '', url)
      setScreen('survey')
      return
    }
    if (destination.destination_type === 'reported-issue') return changeScreen('issues')
    if (destination.destination_type === 'my-issue') return changeScreen('my-issues')
    if (destination.destination_type === 'feature-request') return changeScreen('feature-requests')
    if (destination.destination_type === 'my-feature-request') return changeScreen('my-feature-requests')
    if (destination.destination_type === 'news-update') return changeScreen('news-updates')
    if (destination.destination_type === 'survey') return changeScreen('survey')
  }


  useEffect(() => {
    if (!survey) return undefined

    const syncSurveyForm = window.setTimeout(() => {
      setSurveyForm({
        title:       survey.title || '',
        description: survey.description || '',
        live_start:  survey.live_start ? survey.live_start.slice(0, 16) : '',
        live_end:    survey.live_end   ? survey.live_end.slice(0, 16)   : '',
      })
    }, 0)

    return () => window.clearTimeout(syncSurveyForm)
  }, [survey])

  // The stored status can remain `live` after the scheduled closing time. Use
  // the dates as the authority so the UI never presents an expired survey as
  // live while the database cleanup catches up.
  const surveyStatus = getEffectiveSurveyStatus(survey)
  const isLive       = surveyStatus === 'live'
  const isClosed     = surveyStatus === 'closed'
  const isDraft      = surveyStatus === 'draft'
  const isScheduled  = surveyStatus === 'scheduled'

  // Single source of truth for "completed" = every submitted response (one row
  // per respondent in survey_responses). This includes responses submitted
  // against an earlier version of the survey: those participants are real and
  // their data is still valuable, so they count. Because both the Dashboard and
  // the Analytics tab derive their totals from this same `responses` list, the
  // headline counts always match. (Per-question Analytics may legitimately show
  // fewer answers for a question that was edited after some people responded —
  // that's a per-question detail, not the overall total.)
  const respondedIds   = new Set(responses.map(r => r.respondent_id))
  const hasResponded   = (r) => respondedIds.has(r.id)
  const totalResponded = respondedIds.size
  const totalPending   = respondents.filter(r => !hasResponded(r)).length

  // Portfolio totals deliberately use every survey in scope. The detailed
  // engagement cards below still describe the currently selected legacy survey
  // and are preserved as separate metrics.
  const portfolioAssessmentCount = dashboardManagedSurveys.length
  const portfolioOrganisationCount = new Set(
    dashboardManagedSurveys.map(item => item.organisationId),
  ).size
  const portfolioInvitedCount = dashboardManagedSurveys.reduce(
    (total, item) => total + item.respondentCount,
    0,
  )
  const portfolioStartedCount = dashboardManagedSurveys.reduce(
    (total, item) => total + item.startedCount,
    0,
  )
  const portfolioCompletedCount = dashboardManagedSurveys.reduce(
    (total, item) => total + item.completedCount,
    0,
  )
  const portfolioCompletionRate = portfolioInvitedCount > 0
    ? Math.round((portfolioCompletedCount / portfolioInvitedCount) * 100)
    : 0
  const portfolioActiveCount = dashboardManagedSurveys.filter(
    (item) => item.effectiveStatus === 'live',
  ).length
  const portfolioPendingCount = Math.max(0, portfolioInvitedCount - portfolioCompletedCount)
  const hasSpecificSurveyScope = effectiveSurveyScope !== ALL_SURVEYS && Boolean(survey)

  // ── Registration & engagement funnel (client-requested metrics) ──────────
  // "Registered" = a plain count of the profiles table. Nothing else — no role
  // filter, no email filter.
  const scopedUsers = organisationScope === ALL_ORGANISATIONS
    ? users
    : users.filter(user => user.org_id === organisationScope)
  const selectedSurveyEmails = new Set(
    respondents
      .map(respondent => respondent.email?.trim().toLowerCase())
      .filter(Boolean),
  )
  const totalRegistered = effectiveSurveyScope === ALL_SURVEYS
    ? scopedUsers.length
    : scopedUsers.filter(user => selectedSurveyEmails.has(user.email?.trim().toLowerCase())).length
  // "Completed" = respondents who fully submitted the survey.
  const totalCompleted    = totalResponded
  // "Started, not completed" = opened the survey link but never submitted.
  const totalInProgress   = respondents.filter(r =>
    !hasResponded(r) && (r.started_at || r.draft_saved_at),
  ).length
  const totalRepeatAccesses = respondents.reduce(
    (total, respondent) => total + Math.max(0, (respondent.access_count || 0) - 1),
    0,
  )
  const totalIncompleteAccesses = respondents.reduce(
    (total, respondent) => total + (hasResponded(respondent) ? 0 : (respondent.access_count || 0)),
    0,
  )
  // Drafts are intentionally excluded from completion counts. Once the survey
  // closes, however, they become reportable partial responses for authorised
  // consultant analytics and exports.
  const partialResponses = isClosed
    ? respondents
        .filter(respondent =>
          !hasResponded(respondent) &&
          respondent.draft_answers &&
          typeof respondent.draft_answers === 'object' &&
          Object.keys(respondent.draft_answers).length > 0,
        )
        .map(respondent => ({
          id: `draft-${respondent.id}`,
          survey_id: respondent.survey_id,
          respondent_id: respondent.id,
          answers: respondent.draft_answers,
          submitted_at: null,
          draft_saved_at: respondent.draft_saved_at,
          _isPartial: true,
        }))
    : []
  const reportableResponses = [
    ...responses.map(response => ({ ...response, _isPartial: false })),
    ...partialResponses,
  ]

  // Detect which question represents "department" (first choice/dropdown/text Q whose text or dimension mentions "department")
  const deptQuestion = questions.find(q =>
    ['SINGLE_CHOICE', 'DROPDOWN', 'SHORT_TEXT', 'LONG_TEXT'].includes(q.question_type) &&
    (q.text?.toLowerCase().includes('department') || q.dimension?.toLowerCase().includes('department'))
  )
  const responseByRespId = new Map(reportableResponses.map(resp => [resp.respondent_id, resp]))
  const profileByEmail = new Map(
    scopedUsers
      .filter(user => user.email)
      .map(user => [user.email.trim().toLowerCase(), user]),
  )

  function profileForRespondent(respondent) {
    const email = respondent?.email?.trim().toLowerCase()
    return email ? profileByEmail.get(email) : null
  }

  // Department for a respondent: prefer what they actually typed/selected on the
  // "Which division or department do you work in?" survey question, then their
  // linked profile's department (matched by email), then the invite-time value
  // stored on survey_respondents.
  function resolveDept(r) {
    if (!r) return null
    const resp = responseByRespId.get(r.id)
    const fromAnswer = deptQuestion ? (resp?.answers?.[deptQuestion.id] ?? null) : null
    if (fromAnswer) return fromAnswer
    const respondentProfile = profileForRespondent(r)
    return respondentProfile?.department || r.department || null
  }

  function resolveAnalysisGroup(respondent, field) {
    if (!respondent || !field) return null
    const respondentProfile = profileForRespondent(respondent)
    const values = {
      department: resolveDept(respondent),
      branch: respondentProfile?.branch,
      position: respondentProfile?.position || respondent.job_grade,
      location_site: respondentProfile?.location_site,
      job_title: respondentProfile?.job_title || respondent.job_title,
      tenure: respondent.tenure,
    }
    const value = values[field]
    return typeof value === 'string' && value.trim() ? value.trim() : null
  }

  const enrichedResponses = reportableResponses.map(resp => {
    const r = respondents.find(rd => rd.id === resp.respondent_id)
    return {
      ...resp,
      _dept:  resolveDept(r),
      _title: r?.job_title,
      _name:  r?.name,
      _groupValues: Object.fromEntries(
        ANALYSIS_GROUP_FIELDS.map(({ key }) => [key, resolveAnalysisGroup(r, key)]),
      ),
    }
  })

  const analysisGroupOptions = analysisGroupField
    ? [...new Set(
        respondents
          .map(respondent => resolveAnalysisGroup(respondent, analysisGroupField))
          .filter(Boolean),
      )]
        .sort((left, right) => left.localeCompare(right))
        .map(value => ({
          value,
          assignedCount: respondents.filter(
            respondent => resolveAnalysisGroup(respondent, analysisGroupField) === value,
          ).length,
          responseCount: enrichedResponses.filter(
            response => response._groupValues?.[analysisGroupField] === value,
          ).length,
        }))
    : []

  const analyticsScopeRespondents = analysisGroupField && analysisGroupValue
    ? respondents.filter(
        respondent => resolveAnalysisGroup(respondent, analysisGroupField) === analysisGroupValue,
      )
    : respondents
  const analyticsScopeRespondentIds = new Set(
    analyticsScopeRespondents.map(respondent => respondent.id),
  )
  const analyticsScopeResponses = analysisGroupField && analysisGroupValue
    ? enrichedResponses.filter(response => analyticsScopeRespondentIds.has(response.respondent_id))
    : enrichedResponses
  const analysisGroupLabel = ANALYSIS_GROUP_FIELDS.find(
    ({ key }) => key === analysisGroupField,
  )?.label || ''
  const analysisScopeLabel = analysisGroupField && analysisGroupValue
    ? `${analysisGroupLabel}: ${analysisGroupValue}`
    : 'Organisation-wide'

  const timingCounts = respondents.filter(hasResponded).reduce((acc, r) => {
    const t = r.response_timing || calcTiming(r.submitted_at, survey?.live_start, survey?.live_end)
    if (t) acc[t] = (acc[t] || 0) + 1
    return acc
  }, {})

  // Departments derived from actual response data (answer-based dept first)
  const departments = deptQuestion
    ? [...new Set(enrichedResponses.map(r => r._dept).filter(Boolean))].sort()
    : [...new Set(respondents.map(r => r.department).filter(Boolean))].sort()

  // When dept comes from answers, participation-by-dept isn't knowable for pending people —
  // show count of responses per dept instead
  const deptBreakdown = deptQuestion
    ? departments.map(dept => {
        const responded = enrichedResponses.filter(r => r._dept === dept).length
        return { dept, total: reportableResponses.length, responded, answerBased: true }
      })
    : departments.map(dept => {
        const dr = respondents.filter(r => r.department === dept)
        return {
          dept,
          total: dr.length,
          responded: dr.filter(respondent => responseByRespId.has(respondent.id)).length,
          answerBased: false,
        }
      })

  const likertQs = questions.filter(q => ['LIKERT', 'likert'].includes(q.question_type))

  function computeMetrics(answers) {
    return calculateLikertMetrics(answers)
  }

  const overallMetrics = (() => {
    const answers = enrichedResponses.flatMap(r => likertQs.map(q => r.answers?.[q.id]).filter(v => v != null))
    return computeMetrics(answers)
  })()
  const overallScore = overallMetrics ? Math.round(overallMetrics.percentage) : null

  const dimensionScores = [...new Set(likertQs.map(q => q.dimension).filter(Boolean))].map(dim => {
    const dimQs = likertQs.filter(q => q.dimension === dim)
    const answers = enrichedResponses.flatMap(r => dimQs.map(q => r.answers?.[q.id]).filter(v => v != null))
    const metrics = computeMetrics(answers)
    return { dim, score: metrics ? Math.round(metrics.percentage) : null, average: metrics?.average ?? null, questionCount: dimQs.length }
  }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1))

  const deptScores = deptBreakdown.map(({ dept, total, responded, answerBased }) => {
    const deptResps = enrichedResponses.filter(r => r._dept === dept)
    const answers = deptResps.flatMap(r => likertQs.map(q => r.answers?.[q.id]).filter(v => v != null))
    const metrics = computeMetrics(answers)
    return { dept, total, responded, answerBased, score: metrics ? Math.round(metrics.percentage) : null, average: metrics?.average ?? null }
  })

  const analyticsOverallMetrics = (() => {
    const answers = analyticsScopeResponses.flatMap(response =>
      likertQs.map(question => response.answers?.[question.id]).filter(value => value != null),
    )
    return computeMetrics(answers)
  })()
  const analyticsOverallScore = analyticsOverallMetrics
    ? Math.round(analyticsOverallMetrics.percentage)
    : null
  const analyticsDimensionScores = [...new Set(
    likertQs.map(question => question.dimension).filter(Boolean),
  )].map(dimension => {
    const dimensionQuestions = likertQs.filter(question => question.dimension === dimension)
    const answers = analyticsScopeResponses.flatMap(response =>
      dimensionQuestions
        .map(question => response.answers?.[question.id])
        .filter(value => value != null),
    )
    const metrics = computeMetrics(answers)
    return {
      dim: dimension,
      score: metrics ? Math.round(metrics.percentage) : null,
      average: metrics?.average ?? null,
      questionCount: dimensionQuestions.length,
    }
  }).sort((left, right) => (right.score ?? -1) - (left.score ?? -1))

  const analyticsGroupScores = analysisGroupField
    ? analysisGroupOptions
        .filter(({ value }) => !analysisGroupValue || value === analysisGroupValue)
        .map(({ value, assignedCount, responseCount }) => {
          const groupResponses = enrichedResponses.filter(
            response => response._groupValues?.[analysisGroupField] === value,
          )
          const answers = groupResponses.flatMap(response =>
            likertQs.map(question => response.answers?.[question.id]).filter(answer => answer != null),
          )
          const metrics = computeMetrics(answers)
          return {
            label: value,
            total: assignedCount,
            responded: responseCount,
            score: metrics ? Math.round(metrics.percentage) : null,
            average: metrics?.average ?? null,
          }
        })
    : deptScores.map(({ dept, total, responded, score, average }) => ({
        label: dept,
        total,
        responded,
        score,
        average,
        answerBased: Boolean(deptQuestion),
      }))
  const analyticsSubmittedCount = analyticsScopeResponses.filter(
    response => !response._isPartial,
  ).length
  const analyticsIncompleteCount = analyticsScopeResponses.filter(
    response => response._isPartial,
  ).length
  const analyticsCompletionPct = analyticsScopeRespondents.length > 0
    ? Math.round((analyticsSubmittedCount / analyticsScopeRespondents.length) * 100)
    : 0
  const submissionQuality = calculateSubmissionQuality({
    questions,
    responses,
    respondents,
  })
  const submissionQualityByRespondent = new Map(
    submissionQuality.submissions.map(result => [result.respondentId, result]),
  )
  const analyticsSubmissionQuality = calculateSubmissionQuality({
    questions,
    responses: analyticsScopeResponses.filter(response => !response._isPartial),
    respondents: analyticsScopeRespondents,
  })
  const analyticsQualityByRespondent = new Map(
    analyticsSubmissionQuality.submissions.map(result => [result.respondentId, result]),
  )

  const displayName = profile?.full_name?.split(' ')[0] || 'Consultant'

  const surveyUserRows = respondents.map(respondent => {
    const matchingProfile = scopedUsers.find(user => user.email === respondent.email)
    const fullName = (matchingProfile?.full_name || respondent.name || '').trim()
    const [firstName = '', ...surnameParts] = fullName.split(/\s+/).filter(Boolean)
    const startedAt = respondent.started_at ? new Date(respondent.started_at).getTime() : null
    const response = responseByRespId.get(respondent.id)
    const submittedAtValue = respondent.submitted_at || response?.submitted_at || null
    const submittedAt = submittedAtValue ? new Date(submittedAtValue).getTime() : null
    const persistedCompletionSeconds = Number.isFinite(respondent.completion_duration_seconds)
      ? respondent.completion_duration_seconds
      : null
    const completionSeconds = persistedCompletionSeconds != null
      ? persistedCompletionSeconds
      : startedAt && submittedAt && submittedAt >= startedAt
        ? Math.floor((submittedAt - startedAt) / 1000)
        : null
    const responded = hasResponded(respondent)
    const quality = submissionQualityByRespondent.get(respondent.id)

    return {
      id: respondent.id,
      surveyId: respondent.survey_id,
      firstName,
      surname: surnameParts.join(' '),
      email: respondent.email || '',
      source: respondent.source === 'open_link' ? 'open_link' : 'invited',
      department: resolveDept(respondent) || '',
      position: respondent.job_title || matchingProfile?.job_title || '',
      status: responded ? 'completed' : (respondent.started_at || respondent.draft_saved_at) ? 'in_progress' : 'not_started',
      accessCount: respondent.access_count || 0,
      firstAccessedAt: respondent.first_accessed_at,
      lastAccessedAt: respondent.last_accessed_at,
      startedAt: respondent.started_at,
      completionSeconds,
      qualityScore: quality?.score ?? null,
      qualityLevel: quality?.level ?? 'insufficient',
      qualityLabel: quality?.label ?? submissionQualityLabel('insufficient'),
      qualitySignals: quality?.signals ?? [],
      openEndedWordCount: quality?.openEndedWordCount ?? 0,
      timing: responded
        ? (respondent.response_timing || calcTiming(respondent.submitted_at, survey?.live_start, survey?.live_end))
        : null,
      submittedAt: submittedAtValue,
    }
  })

  const sortedSurveyUserRows = sortSurveyUsers(surveyUserRows, surveyUserSort)
  const selectedOrganisation = organisations.find(({ id }) => id === organisationScope)
  const selectedManagedSurvey = currentManagedSurveys.find(({ id }) => id === effectiveSurveyScope)
  const profileOrganisation = organisations.find(({ id }) => id === profile?.org_id)
  const profileManagerOptions = users
    .filter(user =>
      user.id !== profile?.id &&
      user.org_id === profile?.org_id &&
      user.active !== false &&
      ['Manager', 'Senior Manager'].includes(user.position),
    )
    .map(user => ({
      id: user.id,
      label: `${user.full_name || user.email || 'Manager'}${user.position ? ` — ${user.position}` : ''}`,
    }))
    .sort((first, second) => first.label.localeCompare(second.label))
  const organisationContext = organisationScope === ALL_ORGANISATIONS
    ? 'All organisations'
    : selectedOrganisation?.name || 'Selected organisation'
  const surveyContext = effectiveSurveyScope === ALL_SURVEYS
    ? 'All surveys'
    : selectedManagedSurvey?.title || survey?.title || 'No survey selected'
  const dashboardBreakdownMode = organisationScope === ALL_ORGANISATIONS && effectiveSurveyScope === ALL_SURVEYS
    ? 'organisation'
    : 'survey'
  const dashboardPortfolioRows = dashboardBreakdownMode === 'organisation'
    ? [...dashboardManagedSurveys.reduce((groups, item) => {
        const existing = groups.get(item.organisationId) || {
          id: item.organisationId,
          label: item.organisation.name,
          assessmentCount: 0,
          assignedCount: 0,
          startedCount: 0,
          completedCount: 0,
          liveCount: 0,
        }
        existing.assessmentCount += 1
        existing.assignedCount += item.respondentCount
        existing.startedCount += item.startedCount
        existing.completedCount += item.completedCount
        if (item.effectiveStatus === 'live') existing.liveCount += 1
        groups.set(item.organisationId, existing)
        return groups
      }, new Map()).values()]
      .map(row => ({
        ...row,
        completionRate: row.assignedCount > 0
          ? Math.round((row.completedCount / row.assignedCount) * 100)
          : 0,
      }))
      .sort((left, right) => left.label.localeCompare(right.label))
    : dashboardManagedSurveys
      .map(item => ({
        id: item.id,
        organisationId: item.organisationId,
        label: item.title,
        organisation: item.organisation.name,
        assessmentCount: 1,
        assignedCount: item.respondentCount,
        startedCount: item.startedCount,
        completedCount: item.completedCount,
        completionRate: item.completionRate,
        liveCount: item.effectiveStatus === 'live' ? 1 : 0,
        status: item.effectiveStatus,
      }))
      .sort((left, right) => left.label.localeCompare(right.label))
  const dashboardExportFilename = `${organisationContext}-${surveyContext}-dashboard`
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')

  function exportedStatus(status) {
    if (status === 'completed') return 'Completed'
    if (status === 'in_progress') return 'In progress'
    return 'Not started'
  }

  function exportedTiming(timing) {
    if (timing === 'early') return 'Early'
    if (timing === 'on_time') return 'On time'
    if (timing === 'late') return 'Late'
    return ''
  }

  function exportedDuration(seconds) {
    if (seconds == null) return ''
    if (seconds < 60) return `${Math.max(0, Math.round(seconds))} sec`
    const minutes = Math.floor(seconds / 60)
    const remainingSeconds = Math.round(seconds % 60)
    if (minutes < 60) {
      return remainingSeconds ? `${minutes} min ${remainingSeconds} sec` : `${minutes} min`
    }
    const hours = Math.floor(minutes / 60)
    const remainingMinutes = minutes % 60
    return remainingMinutes ? `${hours} hr ${remainingMinutes} min` : `${hours} hr`
  }

  // ── Export row builders ──────────────────────────────────
  // Users export deliberately uses the same ordered rows shown in the table.
  function buildDashboardRows() {
    return sortedSurveyUserRows.map(row => ({
      Organisation:     exportSurveyOrganisation(row.surveyId),
      Survey:           exportSurveyName(row.surveyId),
      'First Name':     row.firstName,
      Surname:          row.surname,
      Email:            row.source === 'open_link' ? '' : row.email,
      Source:           row.source === 'open_link' ? 'Open link' : 'Invited',
      Department:       row.department,
      Position:         row.position,
      'Survey Status':  exportedStatus(row.status),
      'Access Count':   row.accessCount,
      'Repeat Accesses': Math.max(0, row.accessCount - 1),
      'Access Outcome': row.status === 'completed' ? 'Completed' : 'Not completed',
      'First Accessed At': row.firstAccessedAt ? new Date(row.firstAccessedAt).toLocaleString('en-ZA') : '',
      'Last Accessed At': row.lastAccessedAt ? new Date(row.lastAccessedAt).toLocaleString('en-ZA') : '',
      'Started At':     row.startedAt ? new Date(row.startedAt).toLocaleString('en-ZA') : '',
      'Time Taken':     exportedDuration(row.completionSeconds),
      'Submission Quality': row.qualityLabel,
      'Quality Score':  row.qualityScore != null ? `${row.qualityScore}%` : '',
      'Quality Signals': row.qualitySignals.join(' '),
      'Open-ended Words': row.openEndedWordCount,
      Timing:           exportedTiming(row.timing),
      'Submitted At':   row.submittedAt ? new Date(row.submittedAt).toLocaleString('en-ZA') : '',
    }))
  }

  function buildDashboardSummaryRows() {
    return [
      { Metric: 'Organisation', Value: organisationContext },
      { Metric: 'Survey', Value: surveyContext },
      { Metric: 'Organisations', Value: portfolioOrganisationCount },
      { Metric: 'Assessments', Value: portfolioAssessmentCount },
      { Metric: 'Registered accounts', Value: totalRegistered },
      { Metric: 'Assigned participants', Value: portfolioInvitedCount },
      { Metric: 'Started assessments', Value: portfolioStartedCount },
      { Metric: 'Completed assessments', Value: portfolioCompletedCount },
      { Metric: 'Pending assessments', Value: portfolioPendingCount },
      { Metric: 'Incomplete accesses', Value: totalIncompleteAccesses },
      { Metric: 'Repeat accesses', Value: totalRepeatAccesses },
      { Metric: 'Portfolio completion', Value: `${portfolioCompletionRate}%` },
      ...(hasSpecificSurveyScope ? [
        { Metric: 'Questions', Value: questions.length },
        { Metric: 'Likert average', Value: overallMetrics ? `${overallMetrics.average.toFixed(2)} / 5` : '' },
        { Metric: 'Overall score', Value: overallScore != null ? `${overallScore}%` : '' },
      ] : []),
    ]
  }

  function buildDashboardTimingRows() {
    return [
      { Timing: 'Early', Responses: timingCounts.early || 0 },
      { Timing: 'On time', Responses: timingCounts.on_time || 0 },
      { Timing: 'Late', Responses: timingCounts.late || 0 },
    ].map(row => ({
      ...row,
      Percentage: totalResponded > 0
        ? `${Math.round((row.Responses / totalResponded) * 100)}%`
        : '0%',
    }))
  }

  function buildDashboardDimensionRows() {
    return dimensionScores.map(({ dim, score, average, questionCount }) => ({
      Dimension: dim,
      Questions: questionCount,
      Average: average != null ? average.toFixed(2) : '',
      'Calculated Score': score != null ? `${score}%` : '',
    }))
  }

  function buildDashboardPortfolioRows() {
    return dashboardPortfolioRows.map(row => ({
      Scope: dashboardBreakdownMode === 'organisation' ? 'Organisation' : 'Survey',
      Name: row.label,
      Organisation: row.organisation || row.label,
      Assessments: row.assessmentCount,
      Assigned: row.assignedCount,
      Started: row.startedCount,
      Completed: row.completedCount,
      'Completion Rate': `${row.completionRate}%`,
      Live: row.liveCount,
    }))
  }

  function calculatedDashboardSheets() {
    return [
      { name: 'Dashboard Summary', rows: buildDashboardSummaryRows() },
      { name: 'Portfolio Breakdown', rows: buildDashboardPortfolioRows() },
      { name: 'Response Timing', rows: buildDashboardTimingRows() },
      { name: 'Dimension Scores', rows: buildDashboardDimensionRows() },
    ]
  }

  async function exportCalculatedDashboardWorkbook(filename) {
    await downloadWorkbook(calculatedDashboardSheets(), filename)
  }

  async function exportDashboardWorkbook(filename) {
    await downloadWorkbook([
      ...calculatedDashboardSheets(),
      { name: 'Raw Users and Accesses', rows: buildDashboardRows() },
    ], filename)
  }

  const analyticsExportResponses = analyticsScopeResponses
  const analyticsExportRespondents = analyticsScopeRespondents
  const exportSurveyById = new Map(surveys.map(item => [item.id, item]))
  const exportOrganisationById = new Map(organisations.map(item => [item.id, item]))

  function exportSurveyName(surveyId) {
    return exportSurveyById.get(surveyId)?.title || surveyContext
  }

  function exportSurveyAssessmentType(surveyId) {
    return exportSurveyById.get(surveyId)?.assessment_type || 'other'
  }

  function exportSurveyOrganisation(surveyId) {
    const matchingSurvey = exportSurveyById.get(surveyId)
    return exportOrganisationById.get(matchingSurvey?.org_id)?.name || organisationContext
  }

  // Raw analytics export = one row per submitted response plus, after closure,
  // one row per saved partial response. Each question remains its own column.
  function buildAnalyticsRows() {
    return analyticsExportResponses.map(resp => {
      const r = respondents.find(rd => rd.id === resp.respondent_id)
      const matchingProfile = profileForRespondent(r)
      const quality = analyticsQualityByRespondent.get(resp.respondent_id)
      const row = {
        'Organisation ID': exportSurveyById.get(resp.survey_id)?.org_id || '',
        Organisation:      exportSurveyOrganisation(resp.survey_id),
        'Survey ID':       resp.survey_id || '',
        Survey:            exportSurveyName(resp.survey_id),
        'Response ID':     resp.id || '',
        'Respondent ID':   resp.respondent_id || '',
        'Response Status': resp._isPartial ? 'Incomplete' : 'Submitted',
        Name:           resp._name || '',
        Email:          r?.email || '',
        Department:     resp._dept || '',
        Position:       resp._title || '',
        'Team / Branch': matchingProfile?.branch || '',
        'Employment Level': matchingProfile?.position || r?.job_grade || '',
        'Location / Site': matchingProfile?.location_site || '',
        Tenure: r?.tenure || '',
        'Grouping Parameter': analysisGroupLabel || 'Organisation-wide',
        'Selected Group': analysisGroupValue || '',
        'Access Count': r?.access_count || 0,
        'Repeat Accesses': Math.max(0, (r?.access_count || 0) - 1),
        'Access Outcome': resp._isPartial ? 'Not completed' : 'Completed',
        'First Accessed At': r?.first_accessed_at ? new Date(r.first_accessed_at).toLocaleString('en-ZA') : '',
        'Last Accessed At': r?.last_accessed_at ? new Date(r.last_accessed_at).toLocaleString('en-ZA') : '',
        'Started At': r?.started_at ? new Date(r.started_at).toLocaleString('en-ZA') : '',
        'Submitted At': resp.submitted_at ? new Date(resp.submitted_at).toLocaleString('en-ZA') : '',
        'Time Taken': r?.completion_duration_seconds != null
          ? exportedDuration(r.completion_duration_seconds)
          : '',
        'Expected Time': quality
          ? exportedDuration(quality.expectedCompletionSeconds)
          : '',
        'Completion Time Ratio': quality?.completionTimeRatio != null
          ? `${Math.round(quality.completionTimeRatio * 100)}%`
          : '',
        'Submission Quality': quality?.label || '',
        'Quality Score': quality?.score != null ? `${quality.score}%` : '',
        'Response Engagement': quality?.engagementLabel || '',
        'Engagement Score': quality?.engagementScore != null
          ? `${quality.engagementScore}%`
          : '',
        'Quality Signals': quality?.signals.join(' ') || '',
        'Potentially Rushed': quality ? (quality.potentiallyRushed ? 'Yes' : 'No') : '',
        'Severely Rushed': quality ? (quality.severelyRushed ? 'Yes' : 'No') : '',
        'Open-ended Answers': quality?.openEndedAnswerCount ?? '',
        'Open-ended Words': quality?.openEndedWordCount ?? '',
        'Open-ended Sentences': quality?.openEndedSentenceCount ?? '',
        'Draft Saved At': resp._isPartial && resp.draft_saved_at
          ? new Date(resp.draft_saved_at).toLocaleString('en-ZA')
          : '',
      }
      questions.forEach(q => { row[`Q${q.order_num + 1}. ${q.text}`] = cellToString(resp.answers?.[q.id]) })
      return row
    })
  }

  function buildCalculatedAnalyticsRows() {
    return questions.map(q => {
      const ans = analyticsExportResponses.map(r => r.answers?.[q.id]).filter(v => v != null && v !== '')
      const t = q.question_type
      let result = '—'
      let average = ''
      let calculatedScore = ''

      if (['LIKERT', 'likert'].includes(t)) {
        const metrics = calculateLikertMetrics(ans)
        if (metrics) {
          average = metrics.average.toFixed(2)
          calculatedScore = `${Math.round(metrics.percentage)}%`
          result = `Average ${average} / 5`
        }
      } else if (t === 'RATING_SCALE') {
        const nums = ans.map(Number).filter(Number.isFinite)
        if (nums.length) {
          average = (nums.reduce((sum, value) => sum + value, 0) / nums.length).toFixed(2)
          result = `Average ${average}`
        }
      } else if (['SINGLE_CHOICE', 'DROPDOWN', 'MULTI_CHOICE'].includes(t)) {
        const counts = {}
        ans.forEach(a => (Array.isArray(a) ? a : [a]).forEach(x => { counts[x] = (counts[x] || 0) + 1 }))
        const distribution = Object.entries(counts).sort((a, b) => b[1] - a[1])
        if (distribution.length) {
          result = distribution.map(([option, count]) => `${option}: ${count}`).join('; ')
        }
      } else {
        result = `${ans.length} answered`
      }

      return {
        Organisation: organisationContext,
        Survey: surveyContext,
        Question: `Q${q.order_num + 1}`,
        'Question ID': q.id,
        'Question Text': q.text,
        Dimension: q.dimension || '',
        Type: t,
        'Answer Count': ans.length,
        Average: average,
        'Calculated Score': calculatedScore,
        'Result / Distribution': result,
      }
    })
  }

  function buildAnalyticsSummaryRows() {
    const submitted = analyticsExportResponses.filter(response => !response._isPartial).length
    const partial = analyticsExportResponses.filter(response => response._isPartial).length
    const assigned = analyticsExportRespondents.length
    const filteredLikertAnswers = analyticsExportResponses.flatMap(response =>
      likertQs.map(question => response.answers?.[question.id]).filter(value => value != null),
    )
    const filteredMetrics = calculateLikertMetrics(filteredLikertAnswers)
    const filteredAccesses = analyticsExportRespondents.reduce(
      (total, respondent) => total + (respondent.access_count || 0),
      0,
    )
    const filteredIncompleteAccesses = analyticsExportRespondents.reduce(
      (total, respondent) => total + (hasResponded(respondent) ? 0 : (respondent.access_count || 0)),
      0,
    )

    return [
      { Metric: 'Organisation', Value: organisationContext },
      { Metric: 'Survey', Value: surveyContext },
      { Metric: 'Analysis scope', Value: analysisScopeLabel },
      { Metric: 'Grouping parameter', Value: analysisGroupLabel || 'None' },
      { Metric: 'Selected group', Value: analysisGroupValue || 'All groups' },
      { Metric: 'Assigned users', Value: assigned },
      { Metric: 'Submitted responses', Value: submitted },
      { Metric: 'Incomplete responses', Value: partial },
      { Metric: 'Total survey accesses', Value: filteredAccesses },
      { Metric: 'Accesses without completion', Value: filteredIncompleteAccesses },
      { Metric: 'Accesses by users who completed', Value: filteredAccesses - filteredIncompleteAccesses },
      { Metric: 'Completion rate', Value: assigned > 0 ? `${Math.round((submitted / assigned) * 100)}%` : '0%' },
      { Metric: 'Questions', Value: questions.length },
      { Metric: 'Likert average', Value: filteredMetrics ? `${filteredMetrics.average.toFixed(2)} / 5` : '' },
      { Metric: 'Calculated Likert score', Value: filteredMetrics ? `${Math.round(filteredMetrics.percentage)}%` : '' },
      { Metric: 'Average completion time', Value: exportedDuration(analyticsSubmissionQuality.averageCompletionSeconds) },
      { Metric: 'Average weighted expected time', Value: exportedDuration(analyticsSubmissionQuality.averageExpectedCompletionSeconds) },
      { Metric: 'Timed submissions', Value: `${analyticsSubmissionQuality.timedSubmissionCount} of ${analyticsSubmissionQuality.submittedCount}` },
      { Metric: 'Average open-ended response length', Value: analyticsSubmissionQuality.averageOpenEndedWords != null ? `${analyticsSubmissionQuality.averageOpenEndedWords.toFixed(1)} words` : 'Not applicable' },
      { Metric: 'Average open-ended sentences', Value: analyticsSubmissionQuality.averageOpenEndedSentences != null ? analyticsSubmissionQuality.averageOpenEndedSentences.toFixed(1) : 'Not applicable' },
      { Metric: 'Open-response coverage', Value: analyticsSubmissionQuality.openEndedCoveragePercentage != null ? `${Math.round(analyticsSubmissionQuality.openEndedCoveragePercentage)}%` : 'Not applicable' },
      { Metric: 'Submission quality', Value: analyticsSubmissionQuality.label },
      { Metric: 'Submission quality score', Value: analyticsSubmissionQuality.score != null ? `${analyticsSubmissionQuality.score}%` : '' },
      { Metric: 'Response engagement', Value: analyticsSubmissionQuality.engagementLabel },
      { Metric: 'Response engagement score', Value: analyticsSubmissionQuality.engagementScore != null ? `${analyticsSubmissionQuality.engagementScore}%` : '' },
      { Metric: 'Potentially rushed submissions', Value: analyticsSubmissionQuality.potentiallyRushedCount },
      { Metric: 'Minimal qualitative feedback', Value: analyticsSubmissionQuality.minimalFeedbackCount },
      { Metric: 'Strong engagement submissions', Value: analyticsSubmissionQuality.distribution.strong },
      { Metric: 'Mixed engagement submissions', Value: analyticsSubmissionQuality.distribution.mixed },
      { Metric: 'Submissions suggested for review', Value: analyticsSubmissionQuality.distribution.review },
    ]
  }

  function buildSubmissionQualityRows() {
    return analyticsSubmissionQuality.submissions.map(result => {
      const respondent = respondents.find(item => item.id === result.respondentId)
      const profileMatch = profileForRespondent(respondent)
      return {
        Organisation: organisationContext,
        Survey: surveyContext,
        'Analysis Scope': analysisScopeLabel,
        'Respondent ID': result.respondentId,
        Name: profileMatch?.full_name || respondent?.name || '',
        Email: respondent?.email || '',
        Department: resolveDept(respondent) || '',
        'Completion Time': exportedDuration(result.completionSeconds),
        'Expected Time': exportedDuration(result.expectedCompletionSeconds),
        'Completion Time Ratio': result.completionTimeRatio != null
          ? `${Math.round(result.completionTimeRatio * 100)}%`
          : '',
        'Open-ended Answers': result.openEndedAnswerCount,
        'Open-ended Words': result.openEndedWordCount,
        'Open-ended Sentences': result.openEndedSentenceCount,
        'Average Words per Open Answer': result.averageWordsPerOpenAnswer != null
          ? result.averageWordsPerOpenAnswer.toFixed(1)
          : '',
        'Potentially Rushed': result.potentiallyRushed ? 'Yes' : 'No',
        'Severely Rushed': result.severelyRushed ? 'Yes' : 'No',
        'Minimal Qualitative Feedback': result.minimalQualitativeFeedback ? 'Yes' : 'No',
        'Paragraph Coverage': result.qualitativeCoveragePercentage != null
          ? `${Math.round(result.qualitativeCoveragePercentage)}%`
          : '',
        'Paragraph Depth Score': result.qualitativeDepthScore != null
          ? `${Math.round(result.qualitativeDepthScore)}%`
          : '',
        'Quality Score': result.score != null ? `${result.score}%` : '',
        'Quality Indicator': result.label,
        'Response Engagement': result.engagementLabel,
        'Engagement Score': result.engagementScore != null
          ? `${result.engagementScore}%`
          : '',
        'Review Signals': result.signals.join(' '),
      }
    })
  }

  function buildDimensionExportRows() {
    return [...new Set(likertQs.map(question => question.dimension).filter(Boolean))].map(dimension => {
      const dimensionQuestions = likertQs.filter(question => question.dimension === dimension)
      const answers = analyticsExportResponses.flatMap(response =>
        dimensionQuestions.map(question => response.answers?.[question.id]).filter(value => value != null),
      )
      const metrics = calculateLikertMetrics(answers)
      return {
        Organisation: organisationContext,
        Survey: surveyContext,
        Dimension: dimension,
        Questions: dimensionQuestions.length,
        Answers: answers.length,
        Average: metrics ? metrics.average.toFixed(2) : '',
        'Calculated Score': metrics ? `${Math.round(metrics.percentage)}%` : '',
      }
    })
  }

  function buildDepartmentExportRows() {
    return analyticsGroupScores
      .map(({ label, total, responded, score, average }) => ({
        Organisation: organisationContext,
        Survey: surveyContext,
        'Grouping Parameter': analysisGroupLabel || 'Department',
        Group: label,
        Assigned: total,
        Responded: responded,
        Participation: total > 0 ? `${Math.round((responded / total) * 100)}%` : '',
        Average: average != null ? average.toFixed(2) : '',
        'Calculated Score': score != null ? `${score}%` : '',
      }))
  }

  function responsesForSurvey(surveyId) {
    return analyticsExportResponses.filter(response => response.survey_id === surveyId)
  }

  function respondentsForSurvey(surveyId) {
    return analyticsExportRespondents.filter(respondent => respondent.survey_id === surveyId)
  }

  function answersForQuestion(question) {
    return responsesForSurvey(question.survey_id)
      .map(response => response.answers?.[question.id])
      .filter(value => value != null && value !== '')
  }

  function buildAnalysedQuestionRows() {
    return questions.map(question => {
      const answers = answersForQuestion(question)
      const type = question.question_type
      const isLikert = ['LIKERT', 'likert'].includes(type)
      const isNumeric = isLikert || type === 'RATING_SCALE'
      const statistics = isNumeric
        ? calculateDescriptiveStatistics(answers)
        : calculateDescriptiveStatistics([])
      const distribution = isLikert
        ? calculateLikertDistribution(answers)
        : null
      const assigned = respondentsForSurvey(question.survey_id).length
      const choiceCounts = {}

      if (CHOICE_TYPES.includes(type)) {
        answers.forEach(answer => {
          const values = Array.isArray(answer) ? answer : [answer]
          values.forEach(value => {
            const label = cellToString(value)
            choiceCounts[label] = (choiceCounts[label] || 0) + 1
          })
        })
      }

      const ratingMinimum = Number(question.options?.min ?? 1)
      const ratingMaximum = Number(question.options?.max ?? 10)
      const normalisedScore = statistics.mean == null
        ? null
        : isLikert
          ? (statistics.mean - 1) / 4
          : type === 'RATING_SCALE' && ratingMaximum > ratingMinimum
            ? (statistics.mean - ratingMinimum) / (ratingMaximum - ratingMinimum)
            : null
      const mostSelected = Object.entries(choiceCounts)
        .sort((left, right) => right[1] - left[1])
        .map(([option, count]) => `${option}: ${count}`)
        .join('; ')

      return {
        Organisation: exportSurveyOrganisation(question.survey_id),
        Survey: exportSurveyName(question.survey_id),
        'Assessment Type': exportSurveyAssessmentType(question.survey_id),
        Question: `Q${question.order_num + 1}`,
        'Question Text': question.text,
        Dimension: question.dimension || '',
        Type: typeInfo(type).label,
        Assigned: assigned,
        Answers: answers.length,
        'Unanswered / Not Assigned': Math.max(0, assigned - answers.length),
        Minimum: statistics.minimum,
        Maximum: statistics.maximum,
        Mean: statistics.mean,
        Median: statistics.median,
        'Standard Deviation': statistics.standardDeviation,
        Variance: statistics.variance,
        Score: normalisedScore,
        Unfavourable: distribution?.unfavourablePercentage ?? null,
        Neutral: distribution?.neutralPercentage ?? null,
        Favourable: distribution?.favourablePercentage ?? null,
        'Count 1': distribution?.counts[0] ?? null,
        'Count 2': distribution?.counts[1] ?? null,
        'Count 3': distribution?.counts[2] ?? null,
        'Count 4': distribution?.counts[3] ?? null,
        'Count 5': distribution?.counts[4] ?? null,
        'Choice Distribution / Notes': mostSelected || `${answers.length} answered`,
      }
    })
  }

  function buildAnalysedDimensionRows() {
    return surveys.flatMap(surveyItem => {
      const surveyQuestions = questions.filter(question => (
        question.survey_id === surveyItem.id &&
        ['LIKERT', 'likert'].includes(question.question_type) &&
        question.dimension
      ))
      const dimensions = [...new Set(surveyQuestions.map(question => question.dimension))]

      return dimensions.map(dimension => {
        const dimensionQuestions = surveyQuestions.filter(question => question.dimension === dimension)
        const answers = dimensionQuestions.flatMap(answersForQuestion)
        const statistics = calculateDescriptiveStatistics(answers)
        const distribution = calculateLikertDistribution(answers)

        return {
          Organisation: exportSurveyOrganisation(surveyItem.id),
          Survey: surveyItem.title,
          'Assessment Type': surveyItem.assessment_type || 'other',
          Dimension: dimension,
          Questions: dimensionQuestions.length,
          Answers: statistics.count,
          Mean: statistics.mean,
          Median: statistics.median,
          'Standard Deviation': statistics.standardDeviation,
          Score: statistics.mean == null ? null : (statistics.mean - 1) / 4,
          Unfavourable: distribution.unfavourablePercentage,
          Neutral: distribution.neutralPercentage,
          Favourable: distribution.favourablePercentage,
        }
      })
    })
  }

  function buildAnalysedDemographicRows() {
    return surveys.flatMap(surveyItem => {
      const surveyRespondents = respondentsForSurvey(surveyItem.id)
      const surveyResponses = responsesForSurvey(surveyItem.id)
      const submittedRespondentIds = new Set(
        surveyResponses.filter(response => !response._isPartial).map(response => response.respondent_id),
      )
      const surveyLikertQuestions = questions.filter(question => (
        question.survey_id === surveyItem.id &&
        ['LIKERT', 'likert'].includes(question.question_type)
      ))

      return ANALYSIS_GROUP_FIELDS.flatMap(field => {
        const groups = [...new Set(
          surveyRespondents
            .map(respondent => resolveAnalysisGroup(respondent, field.key))
            .filter(Boolean),
        )].sort((left, right) => left.localeCompare(right))

        return groups.map(group => {
          const groupRespondents = surveyRespondents.filter(
            respondent => resolveAnalysisGroup(respondent, field.key) === group,
          )
          const groupRespondentIds = new Set(groupRespondents.map(respondent => respondent.id))
          const groupResponses = surveyResponses.filter(response => (
            groupRespondentIds.has(response.respondent_id)
          ))
          const submitted = groupRespondents.filter(respondent => (
            submittedRespondentIds.has(respondent.id)
          )).length
          const answers = groupResponses.flatMap(response => (
            surveyLikertQuestions
              .map(question => response.answers?.[question.id])
              .filter(value => value != null && value !== '')
          ))
          const statistics = calculateDescriptiveStatistics(answers)
          const suppressed = groupRespondents.length < MINIMUM_ANALYSIS_GROUP_SIZE

          return {
            Organisation: exportSurveyOrganisation(surveyItem.id),
            Survey: surveyItem.title,
            'Assessment Type': surveyItem.assessment_type || 'other',
            'Grouping Parameter': field.label,
            Group: group,
            Assigned: groupRespondents.length,
            Submitted: submitted,
            Participation: groupRespondents.length > 0
              ? submitted / groupRespondents.length
              : null,
            Mean: suppressed ? null : statistics.mean,
            Score: suppressed || statistics.mean == null
              ? null
              : (statistics.mean - 1) / 4,
            'Privacy Status': suppressed
              ? `Suppressed: fewer than ${MINIMUM_ANALYSIS_GROUP_SIZE} assigned users`
              : 'Reportable',
          }
        })
      })
    })
  }

  function buildAnalysedQualityRows() {
    const total = analyticsSubmissionQuality.submittedCount
    const percentage = value => total > 0 ? value / total : null

    return [
      ['High quality', analyticsSubmissionQuality.distribution.strong, 'Submission quality classification'],
      ['Moderate quality', analyticsSubmissionQuality.distribution.mixed, 'Submission quality classification'],
      ['Review suggested', analyticsSubmissionQuality.distribution.review, 'Submission quality classification'],
      ['Insufficient data', analyticsSubmissionQuality.distribution.insufficient, 'Submission quality classification'],
      ['Potentially rushed', analyticsSubmissionQuality.potentiallyRushedCount, 'Timing signal'],
      ['Minimal qualitative feedback', analyticsSubmissionQuality.minimalFeedbackCount, 'Open-response signal'],
    ].map(([signal, count, category]) => ({
      Organisation: organisationContext,
      Survey: surveyContext,
      Category: category,
      Signal: signal,
      Submissions: count,
      Percentage: percentage(count),
    }))
  }

  async function buildAnalysedEngagementRows() {
    const { data, error } = await supabase.rpc('list_survey_engagement_funnel', {
      p_organisation_id: organisationScope === ALL_ORGANISATIONS ? null : organisationScope,
      p_survey_id: effectiveSurveyScope === ALL_SURVEYS ? null : effectiveSurveyScope,
    })
    if (error) throw error
    const row = Array.isArray(data) ? data[0] || {} : {}
    const assigned = Number(row.assigned_count || 0)
    const metrics = [
      ['Assigned', row.assigned_count],
      ['Email sent', row.email_sent_count],
      ['Delivered', row.delivered_count],
      ['Tracked open', row.opened_count],
      ['Link clicked', row.clicked_count],
      ['Survey accessed', row.accessed_count],
      ['Started', row.started_count],
      ['Completed', row.completed_count],
      ['Started or accessed, not completed', row.abandoned_count],
      ['Repeat access', row.repeat_access_count],
      ['Bounced', row.bounced_count],
      ['Spam complaints', row.spam_complaint_count],
    ]

    return metrics.map(([stage, rawCount]) => {
      const count = Number(rawCount || 0)
      return {
        Organisation: organisationContext,
        Survey: surveyContext,
        Stage: stage,
        Count: count,
        'Percentage of Assigned': assigned > 0 ? count / assigned : null,
      }
    })
  }

  async function buildPublishedThemeRows() {
    const surveyIds = surveys.map(item => item.id)
    if (surveyIds.length === 0) return []
    const { data, error } = await supabase
      .from('survey_result_themes')
      .select('survey_id,theme,summary,sort_order')
      .in('survey_id', surveyIds)
      .eq('published', true)
      .order('sort_order')
      .order('theme')
    if (error) throw error

    return (data || []).map(theme => ({
      Organisation: exportSurveyOrganisation(theme.survey_id),
      Survey: exportSurveyName(theme.survey_id),
      'Assessment Type': exportSurveyAssessmentType(theme.survey_id),
      Theme: theme.theme,
      'Published Summary': theme.summary,
    }))
  }

  function buildMethodologyRows() {
    return [
      { Topic: 'Export scope', Method: `${organisationContext}; ${surveyContext}; ${analysisScopeLabel}` },
      { Topic: 'Likert score', Method: 'Normalised to 0–100% using (mean − 1) ÷ 4 for 1–5 questions.' },
      { Topic: 'Favourable', Method: 'Responses of 4 or 5.' },
      { Topic: 'Neutral', Method: 'Responses of 3.' },
      { Topic: 'Unfavourable', Method: 'Responses of 1 or 2.' },
      { Topic: 'Variance', Method: 'Population variance across numeric answers in the selected reporting scope.' },
      { Topic: 'Demographic privacy', Method: `Scores are suppressed where fewer than ${MINIMUM_ANALYSIS_GROUP_SIZE} users were assigned to a group.` },
      { Topic: 'Open responses', Method: 'The analysed workbook contains aggregate word, sentence and coverage signals only. Raw comments are excluded.' },
      { Topic: 'Assessment separation', Method: 'Culture, pulse, 360° and other assessment types remain labelled and are not presented as one culture score.' },
      { Topic: 'Archived surveys', Method: 'Surveys archived with analytics exclusion enabled are omitted by the reporting data source.' },
      { Topic: 'Email tracking note', Method: 'Email opens can be affected by image blocking and privacy proxies. Link clicks and in-app access are stronger signals.' },
    ]
  }

  async function exportAnalysedAnalyticsWorkbook(filename, { includeRaw = false } = {}) {
    const [engagementRows, themeRows] = await Promise.all([
      buildAnalysedEngagementRows(),
      buildPublishedThemeRows(),
    ])
    const generatedAt = new Date()
    const workbook = await createAnalysedWorkbook({
      title: 'CultureXe Analysed Survey Results',
      organisation: organisationContext,
      survey: surveyContext,
      scope: analysisScopeLabel,
      generatedAt,
      summary: buildAnalyticsSummaryRows().map(row => ({
        Metric: row.Metric,
        Value: row.Value,
        Notes: row.Metric === 'Calculated Likert score'
          ? 'Normalised 1–5 Likert result.'
          : '',
      })),
      sheets: [
        {
          name: 'Question Analysis',
          description: 'Per-question descriptive statistics and response distributions. No raw comments are included.',
          rows: buildAnalysedQuestionRows(),
          percentageColumns: ['Score', 'Unfavourable', 'Neutral', 'Favourable'],
          decimalColumns: ['Mean', 'Median', 'Standard Deviation', 'Variance'],
          integerColumns: ['Assigned', 'Answers', 'Unanswered / Not Assigned', 'Count 1', 'Count 2', 'Count 3', 'Count 4', 'Count 5'],
          dataBarColumns: ['Score', 'Favourable'],
        },
        {
          name: 'Dimension Analysis',
          description: 'Dimension-level results kept separate by organisation, survey and assessment type.',
          rows: buildAnalysedDimensionRows(),
          percentageColumns: ['Score', 'Unfavourable', 'Neutral', 'Favourable'],
          decimalColumns: ['Mean', 'Median', 'Standard Deviation'],
          integerColumns: ['Questions', 'Answers'],
          dataBarColumns: ['Score', 'Favourable'],
        },
        {
          name: 'Demographic Analysis',
          description: `Participation and scores by profile group. Groups below ${MINIMUM_ANALYSIS_GROUP_SIZE} assigned users are suppressed.`,
          rows: buildAnalysedDemographicRows(),
          percentageColumns: ['Participation', 'Score'],
          decimalColumns: ['Mean'],
          integerColumns: ['Assigned', 'Submitted'],
          dataBarColumns: ['Participation', 'Score'],
        },
        {
          name: 'Participation Engagement',
          description: 'Postmark email activity combined with survey access and completion events.',
          rows: engagementRows,
          percentageColumns: ['Percentage of Assigned'],
          integerColumns: ['Count'],
          dataBarColumns: ['Percentage of Assigned'],
        },
        {
          name: 'Response Quality',
          description: 'Aggregate quality and engagement indicators. Respondent identities are intentionally excluded.',
          rows: buildAnalysedQualityRows(),
          percentageColumns: ['Percentage'],
          integerColumns: ['Submissions'],
          dataBarColumns: ['Percentage'],
        },
        {
          name: 'Published Themes',
          description: 'Staff-curated themes approved for publication. Raw comments and respondent identities are excluded.',
          rows: themeRows,
        },
        {
          name: 'Methodology',
          description: 'Definitions, scoring rules, privacy controls and interpretation notes for this export.',
          rows: buildMethodologyRows(),
        },
        ...(includeRaw ? [{
          name: 'Raw Responses',
          description: 'Respondent-level data included only in the complete report export.',
          rows: buildAnalyticsRows(),
        }] : []),
      ],
    })
    downloadBlob(filename, workbook, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  }

  function calculatedAnalyticsSheets() {
    return [
      { name: 'Summary', rows: buildAnalyticsSummaryRows() },
      { name: 'Calculated Analytics', rows: buildCalculatedAnalyticsRows() },
      { name: 'Dimension Scores', rows: buildDimensionExportRows() },
      { name: 'Department Scores', rows: buildDepartmentExportRows() },
      { name: 'Submission Quality', rows: buildSubmissionQualityRows() },
    ]
  }

  async function exportCalculatedAnalyticsWorkbook(filename) {
    await downloadWorkbook(calculatedAnalyticsSheets(), filename)
  }

  async function exportAnalyticsWorkbook(filename) {
    await exportAnalysedAnalyticsWorkbook(filename, { includeRaw: true })
  }

  const NAVY = [26, 53, 96]
  function pdfHeader(doc, subtitle) {
    doc.setFontSize(15); doc.setTextColor(...NAVY)
    doc.text(survey?.title || 'DBN Culture Survey', 14, 16)
    doc.setFontSize(11); doc.setTextColor(90)
    doc.text(subtitle, 14, 23)
    doc.setFontSize(8.5); doc.setTextColor(140)
    doc.text(`Generated ${new Date().toLocaleString('en-ZA')}`, 14, 28)
    doc.setTextColor(0)
  }

  function drawDashboardPdf(doc, autoTable, includeRawUsers) {
    pdfHeader(doc, `Dashboard — ${organisationContext} — ${surveyContext}`)
    autoTable(doc, {
      startY: 33,
      head: [['Metric', 'Value']],
      body: buildDashboardSummaryRows().map(row => [row.Metric, row.Value]),
      theme: 'grid',
      headStyles: { fillColor: NAVY },
      styles: { fontSize: 8, cellPadding: 1.5 },
    })

    const timingRows = buildDashboardTimingRows()
    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 8,
      head: [['Response timing', 'Responses', 'Percentage']],
      body: timingRows.map(row => [row.Timing, row.Responses, row.Percentage]),
      styles: { fontSize: 8, cellPadding: 1.5 },
      headStyles: { fillColor: NAVY },
      didDrawPage: () => pdfHeaderRepeat(doc),
    })

    const dimensionRows = buildDashboardDimensionRows()
    if (dimensionRows.length) {
      autoTable(doc, {
        startY: doc.lastAutoTable.finalY + 8,
        head: [['Dimension', 'Questions', 'Average', 'Calculated Score']],
        body: dimensionRows.map(row => [
          row.Dimension,
          row.Questions,
          row.Average,
          row['Calculated Score'],
        ]),
        styles: { fontSize: 8, cellPadding: 1.5 },
        headStyles: { fillColor: NAVY },
        didDrawPage: () => pdfHeaderRepeat(doc),
      })
    }

    if (!includeRawUsers) return
    const rows = buildDashboardRows()
    if (!rows.length) return
    doc.addPage()
    pdfHeader(doc, `Raw users and accesses — ${organisationContext} — ${surveyContext}`)
    autoTable(doc, {
      startY: 33,
      head: [[
        'Organisation', 'Survey', 'First Name', 'Surname', 'Email', 'Source',
        'Department', 'Position', 'Status', 'Accesses', 'Repeats', 'Access Outcome', 'First Accessed',
        'Last Accessed', 'Started At', 'Time Taken', 'Quality', 'Quality Score', 'Timing', 'Submitted At',
      ]],
      body: rows.map(row => [
        row.Organisation,
        row.Survey,
        row['First Name'],
        row.Surname,
        row.Email,
        row.Source,
        row.Department,
        row.Position,
        row['Survey Status'],
        row['Access Count'],
        row['Repeat Accesses'],
        row['Access Outcome'],
        row['First Accessed At'],
        row['Last Accessed At'],
        row['Started At'],
        row['Time Taken'],
        row['Submission Quality'],
        row['Quality Score'],
        row.Timing,
        row['Submitted At'],
      ]),
      styles: { fontSize: 6.2, cellPadding: 1.2, overflow: 'linebreak' },
      headStyles: { fillColor: NAVY },
      didDrawPage: () => pdfHeaderRepeat(doc),
    })
  }

  function buildCalculatedDashboardPdf(doc, autoTable) {
    drawDashboardPdf(doc, autoTable, false)
  }

  function buildDashboardPdf(doc, autoTable) {
    drawDashboardPdf(doc, autoTable, true)
  }

  function drawAnalyticsPdf(doc, autoTable, includeRawResponses) {
    const summaryRows = buildAnalyticsSummaryRows()
    const calculatedRows = buildCalculatedAnalyticsRows()
    const dimensionRows = buildDimensionExportRows()
    const departmentRows = buildDepartmentExportRows()
    const qualityRows = buildSubmissionQualityRows()
    const rawRows = buildAnalyticsRows()

    pdfHeader(doc, `Analytics — ${organisationContext} — ${analysisScopeLabel}`)
    autoTable(doc, {
      startY: 33,
      head: [['Metric', 'Value']],
      body: summaryRows.map(row => [row.Metric, row.Value]),
      styles: { fontSize: 8, cellPadding: 1.5 },
      headStyles: { fillColor: NAVY },
    })
    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 7,
      head: [['#', 'Question', 'Dimension', 'Type', 'Answers', 'Average', 'Score', 'Result / Distribution']],
      body: calculatedRows.map(row => [
        row.Question,
        row['Question Text'],
        row.Dimension,
        row.Type,
        row['Answer Count'],
        row.Average,
        row['Calculated Score'],
        row['Result / Distribution'],
      ]),
      styles: { fontSize: 8, cellPadding: 1.5, valign: 'middle' },
      columnStyles: { 0: { cellWidth: 10 }, 1: { cellWidth: 62 }, 7: { cellWidth: 65 } },
      headStyles: { fillColor: NAVY },
      didDrawPage: () => pdfHeaderRepeat(doc),
    })

    if (dimensionRows.length) {
      autoTable(doc, {
        startY: doc.lastAutoTable.finalY + 7,
        head: [['Dimension', 'Questions', 'Answers', 'Average', 'Calculated Score']],
        body: dimensionRows.map(row => [row.Dimension, row.Questions, row.Answers, row.Average, row['Calculated Score']]),
        styles: { fontSize: 8, cellPadding: 1.5 },
        headStyles: { fillColor: NAVY },
        didDrawPage: () => pdfHeaderRepeat(doc),
      })
    }

    if (departmentRows.length) {
      autoTable(doc, {
        startY: doc.lastAutoTable.finalY + 7,
        head: [['Department', 'Assigned', 'Responded', 'Participation', 'Average', 'Calculated Score']],
        body: departmentRows.map(row => [
          row.Department,
          row.Assigned,
          row.Responded,
          row.Participation,
          row.Average,
          row['Calculated Score'],
        ]),
        styles: { fontSize: 8, cellPadding: 1.5 },
        headStyles: { fillColor: NAVY },
        didDrawPage: () => pdfHeaderRepeat(doc),
      })
    }

    if (qualityRows.length) {
      autoTable(doc, {
        startY: doc.lastAutoTable.finalY + 7,
        head: [['Name', 'Department', 'Completion', 'Expected', 'Time Ratio', 'Open Words', 'Sentences', 'Rushed', 'Minimal Feedback', 'Quality', 'Signals']],
        body: qualityRows.map(row => [
          row.Name || row['Respondent ID'],
          row.Department,
          row['Completion Time'],
          row['Expected Time'],
          row['Completion Time Ratio'],
          row['Open-ended Words'],
          row['Open-ended Sentences'],
          row['Potentially Rushed'],
          row['Minimal Qualitative Feedback'],
          row['Quality Indicator'],
          row['Review Signals'],
        ]),
        styles: { fontSize: 7, cellPadding: 1.2, overflow: 'linebreak' },
        columnStyles: { 10: { cellWidth: 48 } },
        headStyles: { fillColor: NAVY },
        didDrawPage: () => pdfHeaderRepeat(doc),
      })
    }

    if (includeRawResponses && rawRows.length) {
      doc.addPage()
      pdfHeader(doc, `Raw responses — ${organisationContext} — ${analysisScopeLabel}`)
      const rawHeaders = Object.keys(rawRows[0])
      autoTable(doc, {
        startY: 33,
        head: [rawHeaders],
        body: rawRows.map(row => rawHeaders.map(header => row[header])),
        styles: { fontSize: 5.5, cellPadding: 1, overflow: 'linebreak' },
        headStyles: { fillColor: NAVY },
        horizontalPageBreak: true,
        horizontalPageBreakRepeat: [0, 1, 2, 3, 5],
        didDrawPage: () => pdfHeaderRepeat(doc),
      })
    }
  }

  function buildCalculatedAnalyticsPdf(doc, autoTable) {
    drawAnalyticsPdf(doc, autoTable, false)
  }

  function buildAnalyticsPdf(doc, autoTable) {
    drawAnalyticsPdf(doc, autoTable, true)
  }

  const dashboardExportOptions = [
    {
      k: 'dashboard-raw-excel',
      group: 'Raw data',
      label: 'Excel workbook (.xlsx)',
      action: async baseFilename => {
        const rows = buildDashboardRows()
        if (!rows.length) return showErrorToast('There are no dashboard user records to export.')
        await downloadXLSX(rows, `${baseFilename}-raw.xlsx`)
      },
    },
    {
      k: 'dashboard-raw-csv',
      group: 'Raw data',
      label: 'CSV file (.csv)',
      action: async baseFilename => {
        const rows = buildDashboardRows()
        if (!rows.length) return showErrorToast('There are no dashboard user records to export.')
        downloadBlob(`${baseFilename}-raw.csv`, '\ufeff' + rowsToCSV(rows), 'text/csv;charset=utf-8;')
      },
    },
    {
      k: 'dashboard-calculated-excel',
      group: 'Calculated dashboard',
      label: 'Excel workbook (.xlsx)',
      action: baseFilename => exportCalculatedDashboardWorkbook(`${baseFilename}-calculated.xlsx`),
    },
    {
      k: 'dashboard-calculated-pdf',
      group: 'Calculated dashboard',
      label: 'PDF report (.pdf)',
      action: baseFilename => exportToPDF(buildCalculatedDashboardPdf, `${baseFilename}-calculated.pdf`, 'landscape'),
    },
    {
      k: 'dashboard-complete-excel',
      group: 'Complete report',
      label: 'Excel workbook (.xlsx)',
      action: baseFilename => exportDashboardWorkbook(`${baseFilename}-complete.xlsx`),
    },
    {
      k: 'dashboard-complete-pdf',
      group: 'Complete report',
      label: 'PDF report (.pdf)',
      action: baseFilename => exportToPDF(buildDashboardPdf, `${baseFilename}-complete.pdf`, 'landscape'),
    },
  ]

  const analyticsExportOptions = [
    {
      k: 'raw-excel',
      group: 'Raw data',
      label: 'Excel workbook (.xlsx)',
      action: async baseFilename => {
        const rows = buildAnalyticsRows()
        if (!rows.length) return showErrorToast('There are no submitted responses to export.')
        await downloadXLSX(rows, `${baseFilename}-raw-responses.xlsx`)
      },
    },
    {
      k: 'raw-csv',
      group: 'Raw data',
      label: 'CSV file (.csv)',
      action: async baseFilename => {
        const rows = buildAnalyticsRows()
        if (!rows.length) return showErrorToast('There are no submitted responses to export.')
        downloadBlob(`${baseFilename}-raw-responses.csv`, '\ufeff' + rowsToCSV(rows), 'text/csv;charset=utf-8;')
      },
    },
    {
      k: 'analysed-excel',
      group: 'Analysed data',
      label: 'Insight workbook (.xlsx)',
      action: baseFilename => exportAnalysedAnalyticsWorkbook(`${baseFilename}-analysed.xlsx`),
    },
    {
      k: 'calculated-excel',
      group: 'Calculated analytics',
      label: 'Excel workbook (.xlsx)',
      action: baseFilename => exportCalculatedAnalyticsWorkbook(`${baseFilename}-calculated.xlsx`),
    },
    {
      k: 'calculated-pdf',
      group: 'Calculated analytics',
      label: 'PDF report (.pdf)',
      action: baseFilename => exportToPDF(buildCalculatedAnalyticsPdf, `${baseFilename}-calculated.pdf`, 'landscape'),
    },
    {
      k: 'complete-excel',
      group: 'Complete report',
      label: 'Excel workbook (.xlsx)',
      action: baseFilename => exportAnalyticsWorkbook(`${baseFilename}-complete.xlsx`),
    },
    {
      k: 'complete-pdf',
      group: 'Complete report',
      label: 'PDF report (.pdf)',
      action: baseFilename => exportToPDF(buildAnalyticsPdf, `${baseFilename}-complete.pdf`, 'landscape'),
    },
  ]

  // Lightweight page-number footer for multi-page tables.
  function pdfHeaderRepeat(doc) {
    const n = doc.internal.getNumberOfPages()
    doc.setFontSize(8); doc.setTextColor(150)
    doc.text(`Page ${n}`, doc.internal.pageSize.getWidth() - 20, doc.internal.pageSize.getHeight() - 8)
    doc.setTextColor(0)
  }

  // ── Handlers ─────────────────────────────────────────────

  async function handleSaveSurvey() {
    setSavingSurvey(true)
    try {
      await updateSurvey({ title: surveyForm.title, description: surveyForm.description, live_start: surveyForm.live_start || null, live_end: surveyForm.live_end || null })
    } catch (e) { showErrorToast(e) }
    finally { setSavingSurvey(false) }
  }

  async function handleLaunch() {
    if (survey?.live_end && new Date(survey.live_end).getTime() <= Date.now()) {
      showErrorToast('Choose a closing date in the future before launching the survey.')
      return
    }
    if (!window.confirm('Make this survey live? Respondents can now access it.')) return
    try { await updateSurvey({ status: 'live' }) } catch (e) { showErrorToast(e) }
  }

  async function handleStop() {
    if (!window.confirm('Stop the survey now? This closes it immediately, replaces the scheduled closing time with the current time, and prevents further responses.')) return
    try { await updateSurvey({ status: 'closed', live_end: new Date().toISOString() }) } catch (e) { showErrorToast(e) }
  }

  async function handleReopen() {
    if (!window.confirm('Reopen the survey as draft for editing?')) return
    try { await updateSurvey({ status: 'draft' }) } catch (e) { showErrorToast(e) }
  }

  async function handleToggleOpenLink() {
    try { await updateSurvey({ open_link_enabled: !survey?.open_link_enabled }) } catch (e) { showErrorToast(e) }
  }

  function handleCopyOpenLink() {
    const url = `${window.location.origin}/assess/open/${survey?.open_link_token}`
    navigator.clipboard.writeText(url)
    setOpenLinkCopied(true)
    setTimeout(() => setOpenLinkCopied(false), 1800)
  }

  async function handleAddQuestion(form) {
    try { await addQuestion(form); setAddingQ(false) } catch (e) { showErrorToast(e) }
  }

  async function handleUpdateQuestion(id, form) {
    try { await updateQuestion(id, form); setEditingQId(null) } catch (e) { showErrorToast(e) }
  }

  async function handleDeleteQuestion(id) {
    if (!window.confirm('Delete this question?')) return
    try { await deleteQuestion(id) } catch (e) { showErrorToast(e) }
  }

  async function handleDeleteAllQuestions() {
    if (!window.confirm(`Delete all ${questions.length} questions? This cannot be undone.`)) return
    try { await deleteAllQuestions() } catch (e) { showErrorToast(e) }
  }

  async function handleCSVImport(parsedQuestions) {
    try {
      for (const q of parsedQuestions) {
        await addQuestion(q)
      }
      setShowCSV(false)
    } catch (e) { showErrorToast(e) }
  }

  function updateInviteRow(idx, field, value) {
    setInviteRows(prev => prev.map((r, i) => i === idx ? { ...r, [field]: value } : r))
  }

  async function handleInvite() {
    const valid = inviteRows.filter(r => r.email.trim())
    if (!valid.length) return
    setInviting(true); setInviteMsg(null)
    try {
      const result = await addRespondents(valid)
      const details = [
        `${result.sent} invitation${result.sent !== 1 ? 's' : ''} sent`,
        result.failed ? `${result.failed} failed` : null,
        result.skipped ? `${result.skipped} skipped` : null,
      ].filter(Boolean).join(', ')
      setInviteMsg({
        type: result.sent > 0 ? 'ok' : 'err',
        text: `${details}.`,
      })

      const failedEmails = new Set(
        (result.results || [])
          .filter(item => item.status === 'failed')
          .map(item => item.email),
      )
      const failedRows = valid.filter(row => failedEmails.has(row.email.trim().toLowerCase()))
      setInviteRows(failedRows.length > 0
        ? failedRows
        : [{ email: '', name: '', department: '', job_title: '' }])
    } catch (e) { setInviteMsg({ type: 'err', text: e.message }) }
    finally { setInviting(false) }
  }

  async function handleSendReminders() {
    setReminderSending(true); setReminderMsg(null)
    try {
      const result = await sendReminders()
      if (result.sent === 0 && result.failed === 0) {
        setReminderMsg('No pending users to remind.')
      } else {
        const details = [
          `${result.sent} reminder${result.sent !== 1 ? 's' : ''} sent`,
          result.failed ? `${result.failed} failed` : null,
          result.skipped ? `${result.skipped} already completed` : null,
        ].filter(Boolean).join(', ')
        setReminderMsg(`${details}.`)
      }
    } catch (e) { setReminderMsg('Error: ' + e.message) }
    finally { setReminderSending(false) }
  }

  // ── Render ────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="portal-c" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ width: 40, height: 40, borderRadius: '50%', border: '3px solid rgba(27,191,176,0.2)', borderTopColor: '#1BBFB0', animation: 'portal-c-fluidSpin 0.8s linear infinite', margin: '0 auto 16px' }} />
          <div style={{ color: 'var(--text3)', fontSize: 14 }}>Loading portal…</div>
        </div>
      </div>
    )
  }

  return (
    <div className="portal-c">
      <SidebarProvider
        style={{
          '--sidebar-width': '228px',
          '--sidebar-width-icon': '64px',
          '--sidebar': '#0D1F3C',
          '--sidebar-foreground': '#FFFFFF',
          '--sidebar-accent': 'rgba(27,191,176,0.13)',
          '--sidebar-accent-foreground': '#FFFFFF',
          '--sidebar-border': 'rgba(255,255,255,0.10)',
          '--sidebar-ring': '#1BBFB0',
        }}
      >
        <ConsultantSidebar
          screen={screen}
          onScreenChange={changeScreen}
          logo={<span className="fluid-breathe"><CultureXeMark size={38} id="cp-logo" /></span>}
          clientPreviewOrganisationId={organisationScope === ALL_ORGANISATIONS ? null : organisationScope}
        />

        {/* ── MAIN ────────────────────────────── */}
        <SidebarInset className="consultant-main bg-(--bg)">
        <div className="consultant-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <SidebarTrigger className="text-[#4A6380] hover:bg-[#EEF5F9] hover:text-[#0D1F3C]" />
            <div className="page-title">{{ home: 'Home', dashboard: 'Dashboard', survey: 'Surveys', 'survey-templates': 'Survey Templates', analytics: 'Analytics', organisations: 'Organisations', clients: 'Clients', 'control-lists': 'Control Lists', 'news-updates': 'News & Updates', 'my-issues': 'My Issues', issues: 'Reported Issues', 'my-feature-requests': 'My Suggestions', 'feature-requests': 'Feature Suggestions', profile: 'My Profile', settings: 'Settings' }[screen]}</div>
          </div>
          <div className="topbar-right">
            {!['profile', 'settings', 'feature-requests', 'my-feature-requests'].includes(screen) && <>
            <label className="sr-only" htmlFor="global-organisation-scope">
              Filter dashboard and analytics by organisation
            </label>
            <select
              id="global-organisation-scope"
              value={organisationScope}
              onChange={event => handleOrganisationScopeChange(event.target.value)}
              disabled={usersLoading}
              className="h-10 max-w-70 rounded-[10px] border border-[#CBD7E5] bg-white px-3 text-sm font-semibold text-[#0D1F3C] outline-none transition focus:border-[#1BBFB0] focus:ring-3 focus:ring-[#1BBFB0]/20 disabled:cursor-wait disabled:text-[#8A9BB0]"
            >
              <option value={ALL_ORGANISATIONS}>All organisations</option>
              {organisations.map(organisation => (
                <option key={organisation.id} value={organisation.id}>
                  {organisation.name}
                </option>
              ))}
            </select>
            <label className="sr-only" htmlFor="global-survey-scope">
              Filter dashboard and analytics by survey
            </label>
            <select
              id="global-survey-scope"
              value={effectiveSurveyScope}
              onChange={event => handleSurveyScopeChange(event.target.value)}
              disabled={managedSurveysLoading}
              className="h-10 max-w-70 rounded-[10px] border border-[#CBD7E5] bg-white px-3 text-sm font-semibold text-[#0D1F3C] outline-none transition focus:border-[#1BBFB0] focus:ring-3 focus:ring-[#1BBFB0]/20 disabled:cursor-wait disabled:text-[#8A9BB0]"
            >
              <option value={ALL_SURVEYS}>All surveys</option>
              {currentManagedSurveys.map(item => (
                <option key={item.id} value={item.id}>
                  {organisationScope === ALL_ORGANISATIONS
                    ? `${item.title} — ${item.organisation.name}`
                    : item.title}
                </option>
              ))}
            </select>
            {effectiveSurveyScope !== ALL_SURVEYS && organisationScope !== ALL_ORGANISATIONS && !['survey', 'survey-templates'].includes(screen) && survey && (
              <span className={`badge ${isLive ? 'badge-teal' : isClosed ? 'badge-slate' : 'badge-gold'}`}>
                {isLive ? '● Live' : isClosed ? '✓ Closed' : isScheduled ? '◷ Scheduled' : '◷ Draft'}
              </span>
            )}
            </>}
            <Button
              type="button"
              variant="outline"
              className="h-10 border-[#CBD7E5] bg-white font-semibold text-[#0D1F3C] shadow-none hover:bg-[#F7F9FC]"
              onClick={event => openFeatureRequest(event.currentTarget)}
            >
              <Lightbulb className="size-4 text-[#0A8A7E]" /> Suggest a feature
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-10 border-[#CBD7E5] bg-white font-semibold text-[#0D1F3C] shadow-none hover:bg-[#F7F9FC]"
              onClick={event => openBugReport('button', event.currentTarget)}
            >
              <Bug className="size-4 text-[#0A8A7E]" /> Report a bug
            </Button>
          </div>
        </div>

        <div className={`consultant-content ${screen === 'home' || screen === 'clients' || screen === 'organisations' || screen === 'news-updates' || screen === 'issues' || screen === 'feature-requests' || screen === 'survey' || screen === 'survey-templates' || screen === 'analytics' || screen === 'dashboard' ? 'p-0!' : ''}`}>

          {screen === 'home' && (
            <ConsultantHomePage
              displayName={displayName}
              onNavigate={handleHomeNavigate}
            />
          )}

          {/* ════════ DASHBOARD ════════ */}
          {screen === 'dashboard' && (
            <div ref={dashboardRef}>
              <div className="border-b border-[#DFE6EE] bg-white px-5 py-3 md:px-7">
                <Tabs value={dashboardTab} onValueChange={setDashboardTab} className="w-full gap-0">
                  <TabsList
                    aria-label="Dashboard sections"
                    className="grid! h-auto! min-h-14 w-full! grid-cols-1 gap-1.5 overflow-hidden rounded-xl border border-[#DFE6EE] bg-[#F4F7FA] p-1.5 sm:grid-cols-2"
                  >
                    <TabsTrigger
                      value="overview"
                      className="h-full! min-h-10 min-w-0 gap-2 self-stretch rounded-lg border-0 px-2 py-2 text-[12px] font-semibold text-[#7C8EA5] shadow-none after:hidden hover:bg-white/70 hover:text-[#0D1F3C] data-active:bg-white data-active:text-[#0D1F3C] data-active:shadow-[0_2px_8px_rgba(13,31,60,0.08)] sm:text-[13px]"
                    >
                      <LayoutDashboard className="size-4 shrink-0" data-icon="inline-start" />
                      <span className="min-w-0 truncate">Overview</span>
                    </TabsTrigger>
                    <TabsTrigger
                      value="users"
                      className="h-full! min-h-10 min-w-0 gap-2 self-stretch rounded-lg border-0 px-2 py-2 text-[12px] font-semibold text-[#7C8EA5] shadow-none after:hidden hover:bg-white/70 hover:text-[#0D1F3C] data-active:bg-white data-active:text-[#0D1F3C] data-active:shadow-[0_2px_8px_rgba(13,31,60,0.08)] sm:text-[13px]"
                    >
                      <Users className="size-4 shrink-0" data-icon="inline-start" />
                      <span className="min-w-0 truncate">Users ({respondents.length})</span>
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>

              <section className="p-5 md:p-7">
                <div className="page-hero">
                  <div className="hero-title">Welcome back, {displayName}</div>
                  <div className="hero-sub">
                    {portfolioAssessmentCount > 0
                      ? `${organisationContext} · ${surveyContext} · ${portfolioAssessmentCount} assessment${portfolioAssessmentCount !== 1 ? 's' : ''} in scope`
                      : 'No assessments found for the selected scope.'}
                  </div>
                  <div className="hero-fluid-pos fluid-spin"><CultureXeMark size={88} id="dash-hero" /></div>
                </div>

              {dashboardTab === 'overview' && (
                <>
              <div className="export-toolbar" style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
                <ExportMenu
                  filename={dashboardExportFilename || 'survey-dashboard'}
                  options={dashboardExportOptions}
                />
              </div>
              <div className="card mb-24" style={{ padding: 14 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))', gap: 10 }}>
                  {[
                    { label: 'Build Survey', desc: 'Edit questions', action: () => setScreen('survey'), disabled: false },
                    { label: 'Add Users', desc: 'Invite participants', action: () => setScreen('survey'), disabled: false },
                    { label: 'Send Reminders', desc: hasSpecificSurveyScope ? 'Nudge incomplete users' : 'Select one survey first', action: handleSendReminders, disabled: !hasSpecificSurveyScope || !isLive || totalPending === 0 },
                    { label: isLive ? 'Stop Survey' : isDraft ? 'Launch Survey' : isScheduled ? 'Return to Draft' : 'Reopen Survey', desc: hasSpecificSurveyScope ? (isLive ? 'Close immediately' : isDraft ? 'Make live' : isScheduled ? 'Edit schedule' : 'Reopen as draft') : 'Select one survey first', action: isLive ? handleStop : isDraft ? handleLaunch : handleReopen, disabled: !hasSpecificSurveyScope },
                    { label: 'View Analytics', desc: 'Open detailed analysis', action: () => changeScreen('analytics'), disabled: responses.length === 0 },
                  ].map(item => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={item.action}
                      disabled={item.disabled}
                      style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 68, padding: '11px 13px', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 10, cursor: item.disabled ? 'not-allowed' : 'pointer', opacity: item.disabled ? 0.45 : 1, fontFamily: 'inherit', textAlign: 'left' }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--navy)' }}>{item.label}</div>
                        <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 2 }}>{item.desc}</div>
                      </div>
                      <span style={{ color: 'var(--teal)', fontSize: 16 }}>→</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="card mb-24">
                <div className="flex-between mb-2">
                  <div className="section-title">Assessment portfolio</div>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => changeScreen('analytics')}
                  >
                    Detailed analytics →
                  </button>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text3)', marginBottom: 16 }}>
                  Executive totals for {organisationContext.toLowerCase()} and {surveyContext.toLowerCase()} · {portfolioActiveCount} currently live.
                </div>
                <div className="grid-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))' }}>
                  {[
                    { label: 'Organisations', value: portfolioOrganisationCount, color: '#1A6BAA' },
                    { label: 'Assessments', value: portfolioAssessmentCount, color: '#526A88' },
                    { label: 'Assigned', value: portfolioInvitedCount, color: '#6B7F99' },
                    { label: 'Started', value: portfolioStartedCount, color: '#B58A36' },
                    { label: 'Completed', value: portfolioCompletedCount, color: '#0A8A7E' },
                    { label: 'Completion Rate', value: `${portfolioCompletionRate}%`, color: '#7A6030' },
                  ].map(item => (
                    <div className="stat-card" key={item.label} aria-busy={managedSurveysLoading}>
                      <div className="stat-accent" style={{ background: item.color }} />
                      <div className="stat-label">{item.label}</div>
                      <div className="stat-value" style={{ color: item.color }}>
                        {managedSurveysLoading ? '—' : item.value}
                      </div>
                      <div className="stat-sub">Current selected scope</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="card mb-24 overflow-hidden p-0!">
                <div className="flex-between border-b border-[#DFE6EE] px-5 py-4">
                  <div>
                    <div className="section-title">
                      {dashboardBreakdownMode === 'organisation' ? 'Portfolio by organisation' : 'Survey portfolio'}
                    </div>
                    <div className="mt-1 text-xs text-[#8A9BB0]">
                      Compare participation at a glance, then open the detailed analytics for the same scope.
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-[#6F819B]">
                    {dashboardPortfolioRows.length} row{dashboardPortfolioRows.length === 1 ? '' : 's'}
                  </span>
                </div>
                {dashboardPortfolioRows.length === 0 ? (
                  <div className="px-5 py-8 text-center text-sm text-[#8A9BB0]">
                    No assessments are available for the selected scope.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-190 border-collapse text-left">
                      <thead className="bg-[#F4F7FA] text-[11px] uppercase tracking-[0.12em] text-[#8193AA]">
                        <tr>
                          <th className="px-5 py-3 font-semibold">{dashboardBreakdownMode === 'organisation' ? 'Organisation' : 'Survey'}</th>
                          {dashboardBreakdownMode === 'organisation' && <th className="px-4 py-3 text-right font-semibold">Assessments</th>}
                          <th className="px-4 py-3 text-right font-semibold">Assigned</th>
                          <th className="px-4 py-3 text-right font-semibold">Started</th>
                          <th className="px-4 py-3 text-right font-semibold">Completed</th>
                          <th className="px-4 py-3 text-right font-semibold">Completion</th>
                          <th className="px-5 py-3 text-right font-semibold">Drill down</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dashboardPortfolioRows.map(row => (
                          <tr key={row.id} className="border-t border-[#E3EAF1] text-sm text-[#304A69]">
                            <td className="px-5 py-4">
                              <div className="font-semibold text-[#0D1F3C]">{row.label}</div>
                              {row.organisation && <div className="mt-0.5 text-xs text-[#8A9BB0]">{row.organisation}</div>}
                            </td>
                            {dashboardBreakdownMode === 'organisation' && <td className="px-4 py-4 text-right font-semibold">{row.assessmentCount}</td>}
                            <td className="px-4 py-4 text-right">{row.assignedCount}</td>
                            <td className="px-4 py-4 text-right">{row.startedCount}</td>
                            <td className="px-4 py-4 text-right">{row.completedCount}</td>
                            <td className="px-4 py-4 text-right font-semibold text-[#0A8A7E]">{row.completionRate}%</td>
                            <td className="px-5 py-4 text-right">
                              <button
                                type="button"
                                className="text-xs font-semibold text-[#0A8A7E] hover:underline"
                                onClick={() => {
                                  if (dashboardBreakdownMode === 'organisation') {
                                    handleOrganisationScopeChange(row.id)
                                  } else {
                                    handleOrganisationScopeChange(row.organisationId)
                                    handleSurveyScopeChange(row.id)
                                  }
                                  changeScreen('analytics')
                                }}
                              >
                                View analytics →
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="grid-4 mb-28" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
                {[
                  { label: 'Registered',          value: totalRegistered,  sub: 'Accounts created on the website',  color: '#1A6BAA' },
                  { label: 'Completed Survey',    value: totalCompleted,   sub: 'Fully submitted',                  color: '#0A8A7E' },
                  { label: 'Started — Not Done',  value: totalInProgress,  sub: 'Opened the survey, not submitted', color: '#C9B882' },
                  { label: 'Incomplete Accesses', value: totalIncompleteAccesses, sub: 'Clicks by users who have not submitted', color: '#C0644B' },
                  { label: 'Repeat Accesses',     value: totalRepeatAccesses, sub: 'Additional survey-link visits', color: '#7B5AA6' },
                ].map(c => (
                  <div className="stat-card" key={c.label}>
                    <div className="stat-accent" style={{ background: c.color }} />
                    <div className="stat-label">{c.label}</div>
                    <div className="stat-value" style={{ color: c.color }}>{c.value}</div>
                    <div className="stat-sub">{c.sub}</div>
                  </div>
                ))}
              </div>

              {portfolioInvitedCount > 0 && (
                <div className="card mb-24">
                  <div className="flex-between mb-16">
                    <div className="section-title">Portfolio participation</div>
                    <span style={{ fontWeight: 700, fontSize: 20, color: portfolioCompletionRate >= 70 ? '#0A8A7E' : portfolioCompletionRate >= 40 ? '#7A6030' : '#9A3825' }}>{portfolioCompletionRate}%</span>
                  </div>
                  <PercentageBar value={portfolioCompletionRate} height={12} fillClassName={portfolioCompletionRate >= 70 ? 'bar-teal' : portfolioCompletionRate >= 40 ? 'bar-gold' : 'bar-coral'} label="Portfolio survey participation" />
                </div>
              )}

              {hasSpecificSurveyScope ? (
                <div className="dashboard-analytics-grid mb-24">
                  <div className="card dashboard-response-timing">
                    <div className="section-title mb-16">Response Timing</div>
                    {totalResponded === 0 ? (
                      <div style={{ color: 'var(--text3)', fontSize: 13 }}>No responses yet.</div>
                    ) : (
                      [{ key: 'early', label: 'Early', color: '#0A8A7E' }, { key: 'on_time', label: 'On Time', color: '#1A6BAA' }, { key: 'late', label: 'Late', color: '#7A6030' }].map(({ key, label, color }) => {
                        const count = timingCounts[key] || 0
                        const pct = totalResponded > 0 ? Math.round((count / totalResponded) * 100) : 0
                        return (
                          <div key={key} style={{ marginBottom: 12 }}>
                            <div className="dim-header">
                              <span className="dim-name">{label}</span>
                              <span style={{ fontWeight: 700, fontSize: 13, color }}>{count} <span style={{ fontWeight: 400, color: 'var(--text3)' }}>({pct}%)</span></span>
                            </div>
                            <PercentageBar value={pct} fill={color} label={`${label} response timing`} />
                          </div>
                        )
                      })
                    )}
                  </div>
                  <div className="card" style={{ maxHeight: 470, overflowY: 'auto' }}>
                    <div className="section-title mb-2">By Department</div>
                    {deptQuestion && (
                      <div style={{ fontSize: 11, color: 'var(--text3)', marginBottom: 10 }}>
                        Grouped by answers to: <em>"{deptQuestion.text}"</em>
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: 16, marginBottom: 14, fontSize: 11, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: 0.8 }}>
                      <span style={{ flex: 1 }}></span>
                      <span style={{ minWidth: 72, textAlign: 'right' }}>{deptQuestion ? 'Responses' : 'Participation'}</span>
                      {likertQs.length > 0 && <span style={{ minWidth: 52, textAlign: 'right' }}>Score</span>}
                    </div>
                    {deptScores.length === 0 ? (
                      <div style={{ color: 'var(--text3)', fontSize: 13 }}>No department data yet.</div>
                    ) : deptScores.map(({ dept, total, responded, score, average, answerBased }) => {
                      const pct = total > 0 ? Math.round((responded / total) * 100) : 0
                      return (
                        <div key={dept} style={{ marginBottom: 14 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 5 }}>
                            <span className="dim-name" style={{ flex: 1 }}>{dept}</span>
                            {answerBased
                              ? <span style={{ fontSize: 12, color: 'var(--text2)', minWidth: 72, textAlign: 'right' }}>{responded} respondent{responded !== 1 ? 's' : ''}</span>
                              : <span style={{ fontSize: 12, color: 'var(--text2)', minWidth: 72, textAlign: 'right' }}>{responded}/{total} <span style={{ color: 'var(--text3)' }}>({pct}%)</span></span>
                            }
                            {likertQs.length > 0 && (
                              <span style={{ fontSize: 13, fontWeight: 700, color: scoreColor(score), minWidth: 110, textAlign: 'right' }}>
                                {average != null && score != null ? `${average.toFixed(2)} / 5 · ${score}%` : '—'}
                              </span>
                            )}
                          </div>
                          {!answerBased && (
                            <PercentageBar value={pct} height={6} fillClassName={pct >= 70 ? 'bar-teal' : pct >= 40 ? 'bar-gold' : 'bar-coral'} label={`${dept} participation`} />
                          )}
                          {likertQs.length > 0 && score != null && (
                            <ScoreBar score={score} height={answerBased ? 6 : 4} />
                          )}
                        </div>
                      )
                    })}
                  </div>
                {dimensionScores.length > 0 && overallScore != null && (
                  <div className="card" style={{ maxHeight: 470, overflowY: 'auto' }}>
                    <div className="section-title mb-4">Score by Dimension</div>
                    <div style={{ fontSize: 12, color: 'var(--text3)', marginBottom: 14 }}>Average Likert score per theme</div>
                    {dimensionScores.map(({ dim, score, average, questionCount }) => (
                      <div key={dim} style={{ marginBottom: 12 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
                          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--navy)' }}>{dim}</span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontSize: 11, color: 'var(--text3)' }}>{questionCount}Q</span>
                            <span style={{ fontSize: 12, color: 'var(--text2)' }}>{average != null ? `${average.toFixed(2)} / 5` : '—'}</span>
                            <span style={{ fontSize: 14, fontWeight: 800, color: scoreColor(score) }}>{score != null ? `${score}%` : '—'}</span>
                          </div>
                        </div>
                        {score != null && <ScoreBar score={score} height={7} />}
                      </div>
                    ))}
                  </div>
                )}
                </div>
              ) : (
                <div className="card mb-24 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="section-title">Detailed response analysis</div>
                    <div className="mt-1 text-sm text-[#8A9BB0]">
                      Department, dimension, question and response-timing analysis remains in Analytics so results from different surveys are not blended into one score.
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    className="border-[#B8DCD8] text-[#087A70] hover:bg-[#EAF8F6]"
                    onClick={() => changeScreen('analytics')}
                  >
                    Open Analytics
                  </Button>
                </div>
              )}

                </>
              )}

              {dashboardTab === 'users' && (
                <>
                  <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <div className="section-title">Survey users</div>
                      <div className="mt-1 text-sm text-[#8A9BB0]">
                        {organisationContext} · {surveyContext} · {surveyUserRows.length} user{surveyUserRows.length === 1 ? '' : 's'}
                      </div>
                    </div>
                    <ExportMenu
                      filename={`${dashboardExportFilename || 'survey-dashboard'}-users`}
                      getRows={buildDashboardRows}
                      buildPdf={buildDashboardPdf}
                      pdfOrientation="landscape"
                    />
                  </div>
                  <SurveyUsersTable
                    rows={surveyUserRows}
                    sort={surveyUserSort}
                    onSortChange={setSurveyUserSort}
                    onAddUsers={() => setScreen('survey')}
                  />
                </>
              )}
              </section>
            </div>
          )}

          {/* ════════ SURVEY ════════ */}
          {screen === 'survey' && <SurveyManagementPage />}

          {/* ════════ SURVEY TEMPLATES ════════ */}
          {screen === 'survey-templates' && isSuperAdmin && <SurveyTemplatesPage />}

          {/* Legacy single-survey screen remains available under its internal
              route while the dashboard and analytics extraction is completed. */}
          {screen === 'legacy-survey' && (
            <div>
              <div className="page-hero">
                <div className="hero-title">Survey Builder</div>
                <div className="hero-sub">Build DBN's survey, manage questions, and control who can respond.</div>
              </div>

              <div className="grid-2 mb-24">
                {/* Survey details */}
                <div className="card">
                  <div className="section-title mb-4">Survey Details</div>
                  <div className="section-sub mb-16">Edit the title, description, and schedule.</div>
                  <div className="form-group">
                    <label className="form-label">Survey Title</label>
                    <input className="form-input" type="text" value={surveyForm.title} onChange={e => setSurveyForm(p => ({ ...p, title: e.target.value }))} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Description <span style={{ color: 'var(--text3)', fontWeight: 400 }}>(optional)</span></label>
                    <textarea className="form-input" style={{ height: 68, resize: 'vertical', fontFamily: 'inherit' }} value={surveyForm.description} onChange={e => setSurveyForm(p => ({ ...p, description: e.target.value }))} />
                  </div>
                  <div className="form-row">
                    <div className="form-group">
                      <label className="form-label">Open Date &amp; Time</label>
                      <input className="form-input" type="datetime-local" value={surveyForm.live_start} onChange={e => setSurveyForm(p => ({ ...p, live_start: e.target.value }))} />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Close Date &amp; Time</label>
                      <input className="form-input" type="datetime-local" value={surveyForm.live_end} onChange={e => setSurveyForm(p => ({ ...p, live_end: e.target.value }))} />
                    </div>
                  </div>
                  <button className="btn btn-teal" style={{ width: '100%', justifyContent: 'center' }} onClick={handleSaveSurvey} disabled={savingSurvey}>
                    {savingSurvey ? 'Saving…' : 'Save Details →'}
                  </button>
                </div>

                {/* Survey controls */}
                <div className="card">
                  <div className="section-title mb-4">Survey Controls</div>
                  <div className="section-sub mb-16">Launch, send reminders, or stop the survey.</div>
                  <div style={{ background: 'var(--bg)', borderRadius: 10, padding: '14px 16px', marginBottom: 20 }}>
                    <div style={{ fontSize: 11.5, color: 'var(--text3)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 1 }}>Current Status</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <span className={`badge ${isLive ? 'badge-teal' : isClosed ? 'badge-slate' : 'badge-gold'}`} style={{ fontSize: 13 }}>
                        {isLive ? '● Live' : isClosed ? '✓ Closed' : isScheduled ? '◷ Scheduled' : '◷ Draft'}
                      </span>
                      {survey?.live_start && <span style={{ fontSize: 12.5, color: 'var(--text3)' }}>Opens: {new Date(survey.live_start).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })}</span>}
                      {survey?.live_end   && <span style={{ fontSize: 12.5, color: 'var(--text3)' }}>· Closes: {new Date(survey.live_end).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })}</span>}
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {isDraft  && <button className="btn btn-teal"    style={{ width: '100%', justifyContent: 'center' }} onClick={handleLaunch}>Launch Survey → Make Live</button>}
                    {isScheduled && <button className="btn btn-outline" style={{ width: '100%', justifyContent: 'center' }} onClick={handleReopen}>Return to Draft</button>}
                    {isLive   && <button className="btn btn-outline" style={{ width: '100%', justifyContent: 'center' }} onClick={handleSendReminders} disabled={reminderSending || totalPending === 0}>{reminderSending ? 'Sending…' : `Send Reminders (${totalPending} pending)`}</button>}
                    {isLive   && <button className="btn btn-outline" style={{ width: '100%', justifyContent: 'center', color: 'var(--coral)', borderColor: 'rgba(232,86,58,0.4)' }} onClick={handleStop}>Stop Survey Manually</button>}
                    {isClosed && <button className="btn btn-outline" style={{ width: '100%', justifyContent: 'center' }} onClick={handleReopen}>Reopen as Draft</button>}
                  </div>
                  {reminderMsg && <div className="insight" style={{ marginTop: 12 }}><div className="insight-text">{reminderMsg}</div></div>}
                  <div style={{ borderTop: '1px solid var(--border)', marginTop: 20, paddingTop: 16 }}>
                    <div style={{ fontSize: 12, color: 'var(--teal)', wordBreak: 'break-all', background: 'var(--teal-light)', padding: '8px 12px', borderRadius: 8 }}>
                      {window.location.origin}/assess/[token]
                    </div>
                  </div>

                  {/* Open / walk-in link for workers with no company email */}
                  <div style={{ borderTop: '1px solid var(--border)', marginTop: 16, paddingTop: 16 }}>
                    <div className="flex-between" style={{ marginBottom: 8 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text2)' }}>Open Link (no email required)</div>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 12, color: 'var(--text3)' }}>
                        <input type="checkbox" checked={!!survey?.open_link_enabled} onChange={handleToggleOpenLink} disabled={!survey} />
                        {survey?.open_link_enabled ? 'Enabled' : 'Disabled'}
                      </label>
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text3)', marginBottom: 10, lineHeight: 1.5 }}>
                      Anyone with this link can self-register (name, department, job title) and take the survey — no invite or company email needed. Only works while the survey is live.
                    </div>
                    {survey?.open_link_enabled && (
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <div style={{ fontSize: 12, color: 'var(--teal)', wordBreak: 'break-all', background: 'var(--teal-light)', padding: '8px 12px', borderRadius: 8, flex: 1 }}>
                          {window.location.origin}/assess/open/{survey.open_link_token}
                        </div>
                        <button className="btn btn-outline btn-sm" onClick={handleCopyOpenLink}>{openLinkCopied ? 'Copied ✓' : 'Copy'}</button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Question Builder */}
              <div className="card mb-24">
                <div className="flex-between mb-16">
                  <div>
                    <div className="section-title">Questions</div>
                    <div className="section-sub">{questions.length} question{questions.length !== 1 ? 's' : ''} in this survey</div>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {questions.length > 0 && (
                      <button className="btn btn-sm" style={{ background: 'var(--coral-light)', color: 'var(--coral)', border: 'none' }} onClick={handleDeleteAllQuestions}>
                        Delete All
                      </button>
                    )}
                    <button className="btn btn-outline btn-sm" onClick={() => setShowCSV(true)}>⬆ Import CSV</button>
                    {!addingQ && <button className="btn btn-teal btn-sm" onClick={() => { setAddingQ(true); setEditingQId(null) }}>+ Add Question</button>}
                  </div>
                </div>

                {addingQ && (
                  <div style={{ marginBottom: 16 }}>
                    <QuestionForm onSave={handleAddQuestion} onCancel={() => setAddingQ(false)} />
                  </div>
                )}

                {questions.length === 0 && !addingQ && (
                  <div style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--text3)', fontSize: 13 }}>
                    No questions yet. Click "+ Add Question" or "⬆ Import CSV" to start building the survey.
                  </div>
                )}

                {questions.map((q, idx) => {
                  const info = typeInfo(q.question_type)
                  return (
                    <div key={q.id} style={{ marginBottom: 10 }}>
                      {editingQId === q.id ? (
                        <QuestionForm initial={q} onSave={form => handleUpdateQuestion(q.id, form)} onCancel={() => setEditingQId(null)} />
                      ) : (
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, background: 'var(--bg)', borderRadius: 10, padding: '14px 16px', border: '1px solid var(--border)' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flexShrink: 0 }}>
                            <button onClick={() => moveQuestion(q.id, 'up')}   disabled={idx === 0}                    style={{ background: 'none', border: '1px solid var(--border)', borderRadius: 5, width: 26, height: 22, cursor: idx === 0 ? 'not-allowed' : 'pointer', opacity: idx === 0 ? 0.3 : 1, fontSize: 11 }}>↑</button>
                            <button onClick={() => moveQuestion(q.id, 'down')} disabled={idx === questions.length - 1} style={{ background: 'none', border: '1px solid var(--border)', borderRadius: 5, width: 26, height: 22, cursor: idx === questions.length - 1 ? 'not-allowed' : 'pointer', opacity: idx === questions.length - 1 ? 0.3 : 1, fontSize: 11 }}>↓</button>
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text3)' }}>Q{idx + 1}</span>
                              <span style={{ fontSize: 14 }}>{info.icon}</span>
                              <span className="badge badge-slate" style={{ fontSize: 10.5 }}>{info.label}</span>
                              {q.dimension && <span className="badge badge-teal" style={{ fontSize: 10.5 }}>{q.dimension}</span>}
                              {q.options?.choices && <span style={{ fontSize: 11, color: 'var(--text3)' }}>{q.options.choices.length} options</span>}
                              {q.options?.rows   && <span style={{ fontSize: 11, color: 'var(--text3)' }}>{q.options.rows.length} rows × {q.options.cols?.length || 0} cols</span>}
                              {q.options?.min != null && <span style={{ fontSize: 11, color: 'var(--text3)' }}>{q.options.min}–{q.options.max}</span>}
                            </div>
                            <div style={{ fontSize: 13.5, color: 'var(--navy)', fontWeight: 500, lineHeight: 1.55 }}>{q.text}</div>
                            {q.hint && <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 3 }}>{q.hint}</div>}
                          </div>
                          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                            <button className="btn btn-outline btn-sm" onClick={() => { setEditingQId(q.id); setAddingQ(false) }}>Edit</button>
                            <button className="btn btn-sm" style={{ background: 'var(--coral-light)', color: 'var(--coral)', border: 'none' }} onClick={() => handleDeleteQuestion(q.id)}>Delete</button>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>

              {/* Invite Employees */}
              <div className="card">
                <div className="flex-between mb-16">
                  <div>
                    <div className="section-title">Invite Respondents</div>
                    <div className="section-sub">Select registered users and email each person their unique survey link.</div>
                  </div>
                  <button className="btn btn-outline btn-sm" onClick={() => setInviteRows(p => [...p, { email: '', name: '', department: '', job_title: '' }])}>+ Row</button>
                </div>

                {inviteMsg && (
                  <div className={`insight ${inviteMsg.type === 'err' ? 'alert' : ''} mb-16`}>
                    <div className="insight-text">{inviteMsg.text}</div>
                  </div>
                )}

                <div style={{ overflowX: 'auto', marginBottom: 16 }}>
                  <table style={{ minWidth: 580 }}>
                    <thead><tr><th>Person *</th><th>Department</th><th>Position / Job Title</th><th></th></tr></thead>
                    <tbody>
                      {inviteRows.map((row, idx) => {
                        const takenEmails = new Set([
                          ...inviteRows.filter((_, i) => i !== idx).map(r => r.email).filter(Boolean),
                        ])
                        return (
                          <tr key={idx}>
                            <td>
                              <select
                                className="form-input"
                                value={row.email}
                                onChange={e => {
                                  const p = users.find(u => u.email === e.target.value)
                                  setInviteRows(prev => prev.map((r, i) => i === idx
                                    ? p
                                      ? { ...r, email: p.email, name: p.full_name || '', department: p.department || '', job_title: p.job_title || '' }
                                      : { ...r, email: '', name: '', department: '', job_title: '' }
                                    : r
                                  ))
                                }}
                                style={{ padding: '8px 10px', fontSize: 13, minWidth: 220 }}
                              >
                                <option value="">— Select person —</option>
                                {users
                                  .filter(u => !takenEmails.has(u.email) || u.email === row.email)
                                  .map(u => (
                                    <option key={u.id} value={u.email}>
                                      {u.full_name ? `${u.full_name} (${u.email})` : u.email}
                                    </option>
                                  ))
                                }
                              </select>
                            </td>
                            <td>
                              <input
                                className="form-input"
                                type="text"
                                placeholder="e.g. Finance"
                                value={row.department}
                                onChange={e => updateInviteRow(idx, 'department', e.target.value)}
                                style={{ padding: '8px 10px', fontSize: 13 }}
                              />
                            </td>
                            <td>
                              <input
                                className="form-input"
                                type="text"
                                placeholder="e.g. Manager"
                                value={row.job_title}
                                onChange={e => updateInviteRow(idx, 'job_title', e.target.value)}
                                style={{ padding: '8px 10px', fontSize: 13 }}
                              />
                            </td>
                            <td><button onClick={() => setInviteRows(p => p.filter((_, i) => i !== idx))} disabled={inviteRows.length === 1} style={{ background: 'none', border: 'none', color: 'var(--coral)', cursor: 'pointer', fontSize: 16, opacity: inviteRows.length === 1 ? 0.3 : 1 }}>×</button></td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                <button className="btn btn-teal" style={{ width: '100%', justifyContent: 'center' }} onClick={handleInvite} disabled={inviting || inviteRows.every(r => !r.email.trim())}>
                  {inviting ? 'Sending…' : `Send ${inviteRows.filter(r => r.email.trim()).length || ''} Invitation${inviteRows.filter(r => r.email.trim()).length !== 1 ? 's' : ''} →`}
                </button>

                {rawRespondents.length > 0 && (
                  <div style={{ marginTop: 24 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--navy)', marginBottom: 12 }}>Current Respondents ({rawRespondents.length})</div>
                    <div style={{ maxHeight: 320, overflowY: 'auto' }}>
                      <table>
                        <thead><tr><th>Name / Email</th><th>Department</th><th>Position</th><th>Status</th><th>Survey Link</th><th></th></tr></thead>
                        <tbody>
                          {rawRespondents.map(r => (
                            <tr key={r.id}>
                              <td>
                                <div style={{ fontWeight: 600, fontSize: 13 }}>{r.name || '—'}</div>
                                <div style={{ fontSize: 12, color: 'var(--text3)' }}>{r.email}</div>
                              </td>
                              <td style={{ fontSize: 13 }}>{r.department || '—'}</td>
                              <td style={{ fontSize: 13 }}>{r.job_title  || '—'}</td>
                              <td>{hasResponded(r) ? <span className="tag tag-active">✓ Done</span> : <span className="tag tag-pending">Pending</span>}</td>
                              <td>{!hasResponded(r) && <a href={surveyUrl(r.token)} target="_blank" rel="noreferrer" style={{ color: 'var(--teal)', fontSize: 12, textDecoration: 'none' }}>Open Link ↗</a>}</td>
                              <td><button onClick={() => { if (window.confirm(hasResponded(r) ? `Delete ${r.email} AND their submitted response? This permanently removes the test entry.` : `Remove ${r.email}?`)) removeRespondent(r.id) }} style={{ background: 'none', border: 'none', color: 'var(--coral)', cursor: 'pointer', fontSize: 12 }}>{hasResponded(r) ? 'Delete' : 'Remove'}</button></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ════════ ANALYTICS ════════ */}
          {screen === 'analytics' && (
            <div ref={analyticsRef}>
              <div className="border-b border-[#DFE6EE] bg-white px-5 py-3 md:px-7">
                <Tabs value={analyticsTab} onValueChange={setAnalyticsTab} className="w-full gap-0">
                  <TabsList
                    aria-label="Analytics sections"
                    className="grid! h-auto! min-h-14 w-full! grid-cols-1 gap-1.5 overflow-hidden rounded-xl border border-[#DFE6EE] bg-[#F4F7FA] p-1.5 sm:grid-cols-3"
                  >
                    <TabsTrigger
                      value="responses"
                      className="h-full! min-h-10 min-w-0 gap-2 self-stretch rounded-lg border-0 px-2 py-2 text-[12px] font-semibold text-[#7C8EA5] shadow-none after:hidden hover:bg-white/70 hover:text-[#0D1F3C] data-active:bg-white data-active:text-[#0D1F3C] data-active:shadow-[0_2px_8px_rgba(13,31,60,0.08)] sm:text-[13px]"
                    >
                      <BarChart3 className="size-4 shrink-0" data-icon="inline-start" />
                      <span className="min-w-0 truncate">Response Analytics</span>
                    </TabsTrigger>
                    <TabsTrigger
                      value="engagement"
                      className="h-full! min-h-10 min-w-0 gap-2 self-stretch rounded-lg border-0 px-2 py-2 text-[12px] font-semibold text-[#7C8EA5] shadow-none after:hidden hover:bg-white/70 hover:text-[#0D1F3C] data-active:bg-white data-active:text-[#0D1F3C] data-active:shadow-[0_2px_8px_rgba(13,31,60,0.08)] sm:text-[13px]"
                    >
                      <MailCheck className="size-4 shrink-0" data-icon="inline-start" />
                      <span className="min-w-0 truncate">Engagement Analytics</span>
                    </TabsTrigger>
                    <TabsTrigger
                      value="themes"
                      className="h-full! min-h-10 min-w-0 gap-2 self-stretch rounded-lg border-0 px-2 py-2 text-[12px] font-semibold text-[#7C8EA5] shadow-none after:hidden hover:bg-white/70 hover:text-[#0D1F3C] data-active:bg-white data-active:text-[#0D1F3C] data-active:shadow-[0_2px_8px_rgba(13,31,60,0.08)] sm:text-[13px]"
                    >
                      <MessageSquareText className="size-4 shrink-0" data-icon="inline-start" />
                      <span className="min-w-0 truncate">Client Themes</span>
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>

              <section className="p-5 md:p-7">
                <div className="page-hero">
                  <div className="hero-title">Analytics</div>
                  <div className="hero-sub">Explore response results and participant engagement separately.</div>
                </div>

              {analyticsTab === 'engagement' && (
                <SurveyEngagementSummary
                  organisationId={organisationScope === ALL_ORGANISATIONS ? null : organisationScope}
                  surveyId={effectiveSurveyScope === ALL_SURVEYS ? null : effectiveSurveyScope}
                  scopeLabel={`${organisationContext} · ${surveyContext}`}
                />
              )}

              {analyticsTab === 'themes' && (
                effectiveSurveyScope === ALL_SURVEYS ? (
                  <Card className="w-full items-stretch border-[#DCE5EF] p-8 text-center">
                    <div className="text-lg font-extrabold text-[#0D1F3C]">Select a survey to manage client themes</div>
                    <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-[#647A96]">
                      Client themes are curated and published for one survey at a time. Choose a survey from the global selector above.
                    </p>
                  </Card>
                ) : (
                  <ResultThemeManager
                    surveyId={effectiveSurveyScope}
                    surveyTitle={selectedManagedSurvey?.title || survey?.title || null}
                  />
                )
              )}

              {analyticsTab === 'responses' && (
                <>
                  <div className="export-toolbar" style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
                    <ExportMenu
                      filename={`${organisationContext}-${surveyContext}-${analysisScopeLabel}-analytics`.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'survey-analytics'}
                      options={analyticsExportOptions}
                    />
                  </div>

                  {reportableResponses.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '80px 24px', color: 'var(--text3)' }}>
                  <div style={{ fontSize: 52, marginBottom: 16 }}>📊</div>
                  <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--navy)', marginBottom: 8 }}>No Responses Yet</div>
                  <div style={{ fontSize: 14, maxWidth: 360, margin: '0 auto' }}>Analytics will appear once respondents submit their surveys.</div>
                </div>
              ) : (
                <>
                  <AnalysisScopeFilter
                    fields={ANALYSIS_GROUP_FIELDS}
                    selectedField={analysisGroupField}
                    selectedValue={analysisGroupValue}
                    options={analysisGroupOptions}
                    onFieldChange={setAnalysisGroupField}
                    onValueChange={setAnalysisGroupValue}
                  />

                  <Card className="relative mb-6 w-full items-stretch gap-0 overflow-hidden border-0 bg-[linear-gradient(135deg,#0D1F3C_0%,#0E3462_100%)] py-0 text-white ring-0">
                    <div className="pointer-events-none absolute -right-10 -top-10 size-52 rounded-full bg-[radial-gradient(circle,rgba(27,191,176,0.14)_0%,transparent_70%)]" />
                    <div className="relative flex w-full flex-wrap items-center justify-between gap-3 border-b border-white/10 px-6 py-5">
                      <div>
                        <div className="text-xs font-bold uppercase tracking-[0.12em] text-white/45">Analysis overview</div>
                        <div className="mt-1 text-sm text-white/70">Headline results for the selected analysis scope</div>
                      </div>
                      <Badge variant="outline" className="h-auto border-[#1BBFB0]/40 bg-[#1BBFB0]/10 px-3 py-1.5 text-sm font-semibold text-[#32D4C4]">
                        {analysisScopeLabel}
                      </Badge>
                    </div>
                    <div className="relative grid w-full grid-cols-2 gap-px bg-white/10 lg:grid-cols-4">
                      {[
                        { label: 'Assigned Users', value: analyticsScopeRespondents.length },
                        { label: 'Submitted Responses', value: analyticsSubmittedCount },
                        ...(isClosed && analyticsIncompleteCount > 0
                          ? [{ label: 'Incomplete Responses', value: analyticsIncompleteCount }]
                          : []),
                        { label: 'Completion Rate', value: `${analyticsCompletionPct}%` },
                        ...(analyticsOverallMetrics ? [{ label: 'Likert Average', value: `${analyticsOverallMetrics.average.toFixed(2)} / 5` }] : []),
                        ...(analyticsOverallScore != null ? [{ label: 'Overall Score', value: `${analyticsOverallScore}%`, highlight: true }] : []),
                        { label: 'Questions', value: questions.length },
                        ...(analyticsDimensionScores.length > 0 ? [{ label: 'Dimensions', value: analyticsDimensionScores.length }] : []),
                      ].map(s => (
                        <div key={s.label} className="flex min-h-28 flex-col items-center justify-center bg-[#102C50]/95 px-4 py-5 text-center">
                          <div className="text-3xl font-extrabold leading-none" style={{ color: s.highlight ? scoreColor(analyticsOverallScore) : '#1BC7B7' }}>{s.value}</div>
                          <div className="mt-3 text-[11px] font-semibold uppercase tracking-widest text-white/50">{s.label}</div>
                        </div>
                      ))}
                    </div>
                  </Card>

                  <SubmissionQualitySummary metrics={analyticsSubmissionQuality} />

                  {/* Group + dimension summaries */}
                  {(analyticsGroupScores.length > 0 || analyticsDimensionScores.length > 0) && likertQs.length > 0 && (
                    <div className="grid-2 mb-24">
                      {analyticsGroupScores.length > 0 && (
                        <div className="card">
                          <div className="section-title mb-2">Score by {analysisGroupLabel || 'Department'}</div>
                          <div style={{ fontSize: 11, color: 'var(--text3)', marginBottom: 14 }}>
                            {analysisGroupField
                              ? `Average Likert score for ${analysisGroupLabel.toLowerCase()} groups`
                              : deptQuestion
                                ? <>Grouped by: <em>"{deptQuestion.text}"</em></>
                                : 'Average Likert score · participation in brackets'}
                          </div>
                          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                            <thead>
                              <tr>
                                <th style={{ textAlign: 'left', padding: '6px 0', color: 'var(--text3)', fontWeight: 500, borderBottom: '1px solid var(--border)', fontSize: 11 }}>{analysisGroupLabel || 'Department'}</th>
                                <th style={{ textAlign: 'right', padding: '6px 0', color: 'var(--text3)', fontWeight: 500, borderBottom: '1px solid var(--border)', fontSize: 11 }}>Participation</th>
                                <th style={{ textAlign: 'right', padding: '6px 0', color: 'var(--text3)', fontWeight: 500, borderBottom: '1px solid var(--border)', fontSize: 11 }}>Score</th>
                              </tr>
                            </thead>
                            <tbody>
                              {[...analyticsGroupScores].sort((a, b) => (b.score ?? -1) - (a.score ?? -1)).map(({ label, total, responded, score, average, answerBased }) => {
                                const pct = total > 0 ? Math.round((responded / total) * 100) : 0
                                return (
                                  <tr key={label}>
                                    <td style={{ padding: '9px 0', fontWeight: 600, color: 'var(--navy)', borderBottom: '1px solid var(--border)' }}>{label}</td>
                                    <td style={{ padding: '9px 0', textAlign: 'right', color: 'var(--text2)', borderBottom: '1px solid var(--border)' }}>
                                      {answerBased
                                        ? <>{responded}</>
                                        : <>{responded}/{total} <span style={{ color: 'var(--text3)', fontSize: 11 }}>({pct}%)</span></>
                                      }
                                    </td>
                                    <td style={{ padding: '9px 0', textAlign: 'right', fontWeight: 800, fontSize: 15, color: scoreColor(score), borderBottom: '1px solid var(--border)' }}>
                                      {average != null && score != null ? <>{average.toFixed(2)} / 5 <span style={{ color: 'var(--text3)', fontSize: 11 }}>· {score}%</span></> : '—'}
                                    </td>
                                  </tr>
                                )
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {analyticsDimensionScores.length > 0 && (
                        <div className="card">
                          <div className="section-title mb-4">Score by Dimension</div>
                          <div style={{ fontSize: 12, color: 'var(--text3)', marginBottom: 14 }}>Average Likert score per theme · sorted high to low</div>
                          {analyticsDimensionScores.map(({ dim, score, average, questionCount }) => (
                            <div key={dim} style={{ marginBottom: 12 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
                                <div>
                                  <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--navy)' }}>{dim}</span>
                                  <span style={{ fontSize: 11, color: 'var(--text3)', marginLeft: 6 }}>{questionCount}Q</span>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                  <span style={{ fontSize: 12, color: 'var(--text2)' }}>{average != null ? `${average.toFixed(2)} / 5` : '—'}</span>
                                  <span style={{ fontSize: 14, fontWeight: 800, color: scoreColor(score) }}>{score != null ? `${score}%` : '—'}</span>
                                </div>
                              </div>
                              {score != null && <ScoreBar score={score} height={6} />}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {questions.map(q => (
                    <QuestionAnalyticsCard key={q.id} q={q} responses={analyticsScopeResponses} />
                  ))}
                </>
                  )}
                </>
              )}
              </section>
            </div>
          )}

          {/* ════════ ORGANISATION MANAGEMENT ════════ */}
          {screen === 'organisations' && <OrganisationsPage />}

          {/* ════════ CLIENTS / USER MANAGEMENT ════════ */}
          {screen === 'clients' && <UsersPage />}

          {screen === 'control-lists' && <ControlListManagementPage />}

          {/* ════════ CLIENT NEWS & UPDATES ════════ */}
          {screen === 'news-updates' && <NewsManagementPage />}

          {/* ════════ REPORTED ISSUES ════════ */}
          {screen === 'issues' && <IssuesPage />}

          {screen === 'my-issues' && <MyIssuesPage />}

          {screen === 'feature-requests' && <FeatureRequestsPage />}

          {screen === 'my-feature-requests' && <MyFeatureRequestsPage />}

          {/* ════════ PERSONAL PROFILE ════════ */}
          {screen === 'profile' && (
            <ProfilePage
              organisationName={profileOrganisation?.name}
              managerOptions={profileManagerOptions}
            />
          )}

          {/* ════════ SECURITY SETTINGS ════════ */}
          {screen === 'settings' && <SettingsPage />}

        </div>
        </SidebarInset>

        {/* CSV Import Modal */}
        {showCSV && <CSVImportModal onImport={handleCSVImport} onClose={() => setShowCSV(false)} />}
      </SidebarProvider>
    </div>
  )
}
