export type ControlListKind = 'department' | 'job_title'

export type ControlListValue = {
  id: string
  organisationId: string
  kind: ControlListKind
  value: string
  active: boolean
  createdAt: string
  updatedAt: string
}

