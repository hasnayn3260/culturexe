import { useEffect, useMemo, useRef } from 'react'
import supabase from '../lib/supabaseClient'
import { apiClientError } from '../lib/errors/normaliseClientError'
import { useScopedRequest } from './useScopedRequest'

const EMPTY_SURVEY = {
  survey: null,
  surveys: [],
  questions: [],
  respondents: [],
  responses: [],
}

async function readSurvey({ orgId, surveyId }, signal) {
  let query = supabase
    .from('survey')
    .select('*')
    .eq('analytics_excluded', false)
    .order('created_at', { ascending: false })
  if (orgId !== 'all') query = query.eq('org_id', orgId)
  if (surveyId && surveyId !== 'all') query = query.eq('id', surveyId)

  const { data: surveys, error } = await query.abortSignal(signal)
  if (error) return { error }
  if (!surveys?.length) return { data: EMPTY_SURVEY }

  const base = { ...EMPTY_SURVEY, survey: surveys[0], surveys }
  const surveyIds = surveys.map((survey) => survey.id)
  const scopeQuery = (query) => surveyIds.length === 1
    ? query.eq('survey_id', surveyIds[0])
    : query.in('survey_id', surveyIds)

  const [questions, respondents, responses] = await Promise.all([
    scopeQuery(supabase.from('survey_questions').select('*')).order('order_num').abortSignal(signal),
    scopeQuery(supabase.from('survey_respondents').select('*')).order('invited_at', { ascending: false }).abortSignal(signal),
    scopeQuery(supabase.from('survey_responses').select('*')).abortSignal(signal),
  ])

  const relatedError = questions.error || respondents.error || responses.error
  if (relatedError) return { data: base, error: relatedError }
  return {
    data: {
      ...base,
      questions: questions.data || [],
      respondents: respondents.data || [],
      responses: responses.data || [],
    },
  }
}

export function useSurvey(orgId, surveyId = 'all') {
  const scope = useMemo(() => ({ orgId, surveyId }), [orgId, surveyId])
  const { data, loading, error, refetch } = useScopedRequest(readSurvey, {
    scope,
    enabled: Boolean(orgId),
    emptyData: EMPTY_SURVEY,
    errorMessage: 'Survey data could not be loaded.',
  })
  const { survey, surveys, questions, respondents, responses } = data
  const refreshTimerRef = useRef(null)

  useEffect(() => {
    if (!surveys.length) return undefined

    const surveyIds = surveys.map(item => item.id)
    const queueRefresh = () => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current)
      refreshTimerRef.current = setTimeout(() => {
        void refetch({ silent: true })
      }, 150)
    }
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') queueRefresh()
    }

    const responseSubscription = {
      event: '*', schema: 'public', table: 'survey_responses',
      ...(surveyIds.length === 1 ? { filter: `survey_id=eq.${surveyIds[0]}` } : {}),
    }
    const respondentSubscription = {
      event: '*', schema: 'public', table: 'survey_respondents',
      ...(surveyIds.length === 1 ? { filter: `survey_id=eq.${surveyIds[0]}` } : {}),
    }
    const channelInstance = globalThis.crypto?.randomUUID?.()
      || `${Date.now()}-${Math.random().toString(36).slice(2)}`
    const channel = supabase
      .channel(`survey-participation-${orgId}-${surveyId}-${channelInstance}`)
      .on(
        'postgres_changes',
        responseSubscription,
        queueRefresh,
      )
      .on(
        'postgres_changes',
        respondentSubscription,
        queueRefresh,
      )
      .subscribe()

    window.addEventListener('focus', queueRefresh)
    document.addEventListener('visibilitychange', refreshWhenVisible)

    return () => {
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current)
        refreshTimerRef.current = null
      }
      window.removeEventListener('focus', queueRefresh)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
      void supabase.removeChannel(channel)
    }
  }, [orgId, refetch, surveyId, surveys])

  async function updateSurvey(updates) {
    const { error: err } = await supabase
      .from('survey')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', survey.id)
    if (err) throw err
    await refetch()
  }

  async function addQuestion(q) {
    const maxOrder = questions.length > 0 ? Math.max(...questions.map(x => x.order_num)) + 1 : 0
    const { error: err } = await supabase
      .from('survey_questions')
      .insert({ ...q, survey_id: survey.id, order_num: q.order_num ?? maxOrder })
    if (err) throw err
    await refetch()
  }

  async function updateQuestion(id, updates) {
    const { error: err } = await supabase
      .from('survey_questions')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', id)
    if (err) throw err
    await refetch()
  }

  async function deleteQuestion(id) {
    const { error: err } = await supabase
      .from('survey_questions')
      .delete()
      .eq('id', id)
    if (err) throw err
    await refetch()
  }

  async function deleteAllQuestions() {
    const { error: err } = await supabase
      .from('survey_questions')
      .delete()
      .eq('survey_id', survey.id)
    if (err) throw err
    await refetch()
  }

  async function moveQuestion(id, direction) {
    const idx = questions.findIndex(q => q.id === id)
    if (idx < 0) return
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1
    if (swapIdx < 0 || swapIdx >= questions.length) return
    const a = questions[idx]
    const b = questions[swapIdx]
    await Promise.all([
      supabase.from('survey_questions').update({ order_num: b.order_num }).eq('id', a.id),
      supabase.from('survey_questions').update({ order_num: a.order_num }).eq('id', b.id),
    ])
    await refetch()
  }

  async function addRespondents(rows) {
    if (!survey?.id) throw new Error('Select a survey before inviting respondents.')

    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.access_token) throw new Error('Your session has expired. Sign in again.')

    const response = await fetch('/api/surveys/invitations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ surveyId: survey.id, rows }),
    })
    const body = await response.json().catch(() => null)
    if (!response.ok) {
      throw apiClientError(body, response.status, 'Survey invitations could not be sent.')
    }

    await refetch()
    return body
  }

  async function removeRespondent(id) {
    // Remove any submitted responses first so completed/test entries can be
    // deleted cleanly (and aren't left orphaned if there's no FK cascade).
    const { error: respErr } = await supabase
      .from('survey_responses')
      .delete()
      .eq('respondent_id', id)
    if (respErr) throw respErr
    const { error: err } = await supabase
      .from('survey_respondents')
      .delete()
      .eq('id', id)
    if (err) throw err
    await refetch()
  }

  async function sendReminders() {
    if (!survey?.id) throw new Error('Select a survey before sending reminders.')

    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.access_token) throw new Error('Your session has expired. Sign in again.')

    const response = await fetch('/api/surveys/reminders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ surveyId: survey.id }),
    })
    const body = await response.json().catch(() => null)
    if (!response.ok) {
      throw apiClientError(body, response.status, 'Survey reminders could not be sent.')
    }

    await refetch()
    return body
  }

  return {
    survey, surveys, questions, respondents, responses, loading, error, refetch,
    updateSurvey, addQuestion, updateQuestion, deleteQuestion, deleteAllQuestions, moveQuestion,
    addRespondents, removeRespondent, sendReminders,
  }
}
