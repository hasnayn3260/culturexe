export type NewsUpdate = {
  id: string
  title: string
  summary: string
  body: string
  published: boolean
  publishedAt: string | null
  createdAt: string
  updatedAt: string
  organisationIds: string[]
  viewedAt: string | null
}

export type NewsUpdateFormValues = {
  title: string
  summary: string
  body: string
  published: boolean
  organisationIds: string[]
}
