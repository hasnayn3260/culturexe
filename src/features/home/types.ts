export type HomeFeedItem = {
  notification_key: string
  kind: 'comment' | 'issue' | 'feature' | 'news' | 'deadline'
  title: string
  message: string
  occurred_at: string
  due_at: string | null
  destination_type: string
  destination_id: string | null
  survey_id: string | null
  question_id: string | null
  organisation_id: string | null
  is_read: boolean
  priority: 'normal' | 'high' | 'urgent'
}

export type HomeFeedDestination = Pick<
  HomeFeedItem,
  'destination_type' | 'destination_id' | 'survey_id' | 'question_id' | 'organisation_id'
>
