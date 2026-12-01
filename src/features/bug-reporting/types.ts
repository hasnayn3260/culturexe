export type BugReportStatus = 'reported' | 'investigating' | 'resolved' | 'closed' | 'duplicate'
export type BugCategory = 'ui' | 'functionality' | 'data' | 'performance' | 'access' | 'other'
export type BugSeverity = 'minor' | 'warning' | 'blocking'

export type BugReportAttachment = {
  id: string
  original_name: string
  content_type: string
  size_bytes: number
  created_at: string
  download_url?: string | null
}

export type BugReport = {
  id: string
  report_number: number
  organisation_id: string | null
  organisations?: { name?: string | null } | null
  reporter_id: string
  reporter_name: string
  reporter_email: string
  reporter_role: string | null
  category: BugCategory
  severity: BugSeverity
  status: BugReportStatus
  source: 'button' | 'context-menu' | 'automatic-frontend' | 'automatic-backend'
  summary: string
  description: string
  extra_context: string | null
  url: string
  route: string
  page_title: string | null
  component: string | null
  status_code: string | null
  browser_name: string | null
  browser_version: string | null
  os_name: string | null
  device_type: string | null
  app_version: string | null
  user_agent: string | null
  viewport: Record<string, unknown>
  target: Record<string, unknown>
  diagnostic_context: Record<string, unknown>
  duplicate_of: string | null
  support_note: string | null
  status_changed_at: string
  resolved_at: string | null
  closed_at: string | null
  archived_at: string | null
  archived_by: string | null
  occurred_at: string
  created_at: string
  updated_at: string
  occurrence_count: number
  first_seen_at: string
  last_seen_at: string
  bug_report_attachments: BugReportAttachment[]
}
