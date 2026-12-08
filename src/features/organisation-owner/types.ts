export type OrganisationOwnerDashboard = {
  organisation_id: string
  organisation_name: string
  total_people: number
  active_people: number
  total_assessments: number
  live_assessments: number
  scheduled_assessments: number
  closed_assessments: number
  total_assignments: number
  started_assignments: number
  completed_assignments: number
  completion_rate: number
}

export type OrganisationPerson = {
  id: string
  full_name: string | null
  email: string | null
  active: boolean
  department: string | null
  branch: string | null
  location_site: string | null
  job_title: string | null
  position: string | null
  manager_name: string | null
  created_at: string | null
}

export type OrganisationAssessment = {
  id: string
  title: string
  assessment_type: string | null
  status: string
  live_start: string | null
  live_end: string | null
  assigned_count: number
  started_count: number
  completed_count: number
  completion_rate: number
}

export type OrganisationAssessmentQuestion = {
  id: string
  question_order: number
  question_text: string
  question_type: string
  dimension: string | null
  hint: string | null
  options: unknown
}

export type SurveyReviewComment = {
  id: string
  parent_comment_id: string | null
  survey_id: string
  question_id: string
  body: string
  status: 'open' | 'resolved'
  author_name: string
  author_role: string
  created_at: string
  updated_at: string
  resolved_at: string | null
}

export type OrganisationDimensionScore = {
  assessment_type: string | null
  survey_id: string
  survey_title: string
  assessment_date: string | null
  dimension: string
  score: number
  response_count: number
}

export type OrganisationOwnerScreen =
  | 'owner-overview'
  | 'owner-people'
  | 'owner-assessments'
  | 'owner-analytics'
  | 'news-updates'
  | 'my-issues'
  | 'my-feature-requests'
  | 'profile'
  | 'settings'
