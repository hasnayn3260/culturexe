export type ControlListKind = 'department' | 'job_title'

export type ControlListValue = {
  id: string
  kind: ControlListKind
  value: string
  active: boolean
  createdAt: string
  updatedAt: string
}

