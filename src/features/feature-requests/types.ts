export type FeatureRequestStatus = 'submitted' | 'under_review' | 'planned' | 'declined' | 'delivered' | 'duplicate'
export type FeatureRequestCategory = 'workflow' | 'reporting' | 'analytics' | 'integration' | 'accessibility' | 'other'
export type FeatureRequestPriority = 'nice_to_have' | 'important' | 'high_value'

export type FeatureRequestAttachment = {
  id: string
  original_name: string
  content_type: string
  size_bytes: number
  created_at: string
  download_url?: string | null
}

export type FeatureRequest = {
  id: string
  request_number: number
  organisation_id: string | null
  organisations?: { name?: string | null } | null
  requester_id: string
  requester_name: string
  requester_email: string
  requester_role: string | null
  category: FeatureRequestCategory
  priority: FeatureRequestPriority
  status: FeatureRequestStatus
  title: string
  problem: string
  desired_outcome: string
  benefit: string | null
  extra_context: string | null
  url: string
  route: string
  page_title: string | null
  app_version: string | null
  browser_name: string | null
  browser_version: string | null
  os_name: string | null
  device_type: string | null
  viewport: Record<string, unknown>
  duplicate_of: string | null
  support_note: string | null
  status_changed_at: string
  delivered_at: string | null
  closed_at: string | null
  archived_at: string | null
  archived_by: string | null
  created_at: string
  updated_at: string
  feature_request_attachments: FeatureRequestAttachment[]
}
