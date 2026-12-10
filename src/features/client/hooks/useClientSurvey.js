import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import supabase from '../../../lib/supabaseClient'
import { reportClientError } from '../../../lib/errors/normaliseClientError'
import { isSurveyAcceptingResponses } from '../../survey/utils/surveyStatus'
import { createSurveyAccessId } from '../../survey/utils/surveyAccess'

function calcTiming(submittedAt, liveStart, liveEnd) {
  const sub = new Date(submittedAt).getTime()
  if (liveEnd && sub > new Date(liveEnd).getTime()) return 'late'
  if (liveStart && liveEnd) {
    const mid = new Date(liveStart).getTime() + (new Date(liveEnd).getTime() - new Date(liveStart).getTime()) / 2
    return sub < mid ? 'early' : 'on_time'
  }
  return 'on_time'
}

const EMPTY_SURVEY = {
  survey: null,
  questions: [],
  respondent: null,
  existingResponse: null,
  availableSurveys: [],
}

async function fetchClientSurvey(scope, accessId, signal) {
  const { userEmail, userId, orgId, selectedSurveyId, trackAccess, readOnlyPreview } = scope

  if (readOnlyPreview) {
    const { data: surveyRows, error: previewSurveyError } = await supabase
      .from('survey')
      .select('*')
      .eq('org_id', orgId)
      .is('archived_at', null)
      .order('created_at', { ascending: false })
      .abortSignal(signal)
    if (previewSurveyError) throw previewSurveyError

    const previewSurveys = (surveyRows || []).map((item) => ({
      ...item,
      clientRespondent: null,
    }))
    const previewSurvey = previewSurveys.find(({ id }) => id === selectedSurveyId) ||
      previewSurveys.find((item) => isSurveyAcceptingResponses(item)) ||
      previewSurveys[0] || null
    if (!previewSurvey) return EMPTY_SURVEY

    const { data: previewQuestions, error: previewQuestionError } = await supabase
      .from('survey_questions')
      .select('*')
      .eq('survey_id', previewSurvey.id)
      .order('order_num')
      .abortSignal(signal)
    if (previewQuestionError) throw previewQuestionError
    return { ...EMPTY_SURVEY, survey: previewSurvey, availableSurveys: previewSurveys, questions: previewQuestions || [] }
  }

  const assignmentQueries = []
  if (userId) {
    assignmentQueries.push(
      supabase.from('survey_respondents').select('*').eq('user_id', userId).abortSignal(signal),
    )
  }
  if (userEmail) {
    assignmentQueries.push(
      supabase.from('survey_respondents').select('*').ilike('email', userEmail).abortSignal(signal),
    )
  }

  const assignmentResults = await Promise.all(assignmentQueries)
  const assignmentBySurvey = new Map()
  for (const result of assignmentResults) {
    if (result.error) throw result.error
    for (const assignment of result.data || []) {
      const current = assignmentBySurvey.get(assignment.survey_id)
      if (!current || assignment.user_id === userId) {
        assignmentBySurvey.set(assignment.survey_id, assignment)
      }
    }
  }

  const assignedSurveyIds = [...assignmentBySurvey.keys()]
  if (assignedSurveyIds.length === 0) return EMPTY_SURVEY

  const { data: surveyRows, error: svErr } = await supabase
    .from('survey')
    .select('*')
    .eq('org_id', orgId)
    .in('id', assignedSurveyIds)
    .is('archived_at', null)
    .order('created_at', { ascending: false })
    .abortSignal(signal)
  if (svErr) throw svErr

  const accessibleSurveys = (surveyRows || []).map((item) => ({
    ...item,
    clientRespondent: assignmentBySurvey.get(item.id),
  }))
  const sv = accessibleSurveys.find(({ id }) => id === selectedSurveyId) ||
    accessibleSurveys.find((item) =>
      isSurveyAcceptingResponses(item) && !item.clientRespondent?.submitted_at) ||
    accessibleSurveys[0] || null
  if (!sv) return EMPTY_SURVEY

  let resp = assignmentBySurvey.get(sv.id)
  const [questionsResult, responseResult] = await Promise.all([
    supabase
      .from('survey_questions')
      .select('*')
      .eq('survey_id', sv.id)
      .order('order_num')
      .abortSignal(signal),
    supabase
      .from('survey_responses')
      .select('*')
      .eq('respondent_id', resp.id)
      .maybeSingle()
      .abortSignal(signal),
  ])
  if (questionsResult.error) throw questionsResult.error
  if (responseResult.error) throw responseResult.error
  if (signal.aborted) return EMPTY_SURVEY

  if (userId && !resp.user_id) {
    const { data: linkedRespondent, error: linkError } = await supabase
      .from('survey_respondents')
      .update({ user_id: userId })
      .eq('id', resp.id)
      .select()
      .single()
    if (linkError) throw linkError
    resp = linkedRespondent
  }

  if (signal.aborted) return EMPTY_SURVEY
  if (trackAccess && resp?.token) {
    const { data: accessRows, error: accessError } = await supabase.rpc(
      'record_survey_access',
      {
        p_token: resp.token,
        p_access_id: accessId,
      },
    )
    if (accessError) {
      console.warn('survey access tracking:', accessError.message)
    } else if (accessRows?.[0]) {
      resp = { ...resp, ...accessRows[0] }
    }
  }

  return {
    survey: sv,
    availableSurveys: accessibleSurveys,
    questions: questionsResult.data || [],
    existingResponse: responseResult.data,
    respondent: resp,
  }
}

export function useClientSurvey(
  userEmail,
  userId,
  orgId,
  selectedSurveyId,
  trackAccess = true,
  readOnlyPreview = false,
) {
  const accessIdRef = useRef(createSurveyAccessId())
  const requestRef = useRef(null)
  const [result, setResult] = useState(null)
  const scope = useMemo(
    () => ({ userEmail, userId, orgId, selectedSurveyId, trackAccess, readOnlyPreview }),
    [userEmail, userId, orgId, selectedSurveyId, trackAccess, readOnlyPreview],
  )
  const canLoad = Boolean(orgId && (readOnlyPreview || userEmail))
  const currentResult = canLoad && result?.scope === scope ? result : null
  const { survey, questions, respondent, existingResponse, availableSurveys } = currentResult?.data ?? EMPTY_SURVEY
  const loading = canLoad && !currentResult
  const error = currentResult?.error ?? null

  const load = useCallback(async () => {
    if (!canLoad) return
    requestRef.current?.controller.abort()
    const controller = new AbortController()
    requestRef.current = { scope, controller }

    try {
      const data = await fetchClientSurvey(scope, accessIdRef.current, controller.signal)
      if (!controller.signal.aborted) setResult({ scope, data })
    } catch (loadError) {
      if (!controller.signal.aborted) {
        setResult({
          scope,
          error: reportClientError(loadError, 'Your assigned survey could not be loaded.'),
        })
      }
    }
  }, [canLoad, scope])

  useEffect(() => {
    void load()
    return () => {
      if (requestRef.current?.scope === scope) requestRef.current.controller.abort()
    }
  }, [load, scope])

  const refetch = useCallback(() => {
    setResult(null)
    return load()
  }, [load])

  const updateResult = useCallback((respondentId, update) => {
    setResult(current => current?.scope === scope && current.data?.respondent?.id === respondentId
      ? { ...current, data: { ...current.data, ...update(current.data) } }
      : current)
  }, [scope])

  async function saveDraft(answers) {
    if (readOnlyPreview) throw new Error('Survey preview is read-only.')
    if (!respondent?.token) return
    const { data, error } = await supabase.rpc('save_survey_draft', {
      p_token: respondent.token,
      p_answers: answers,
    })
    if (error) throw error
    const savedDraft = data?.[0]
    if (!savedDraft) return
    updateResult(respondent.id, (current) => ({
      respondent: {
        ...current.respondent,
        started_at: savedDraft.started_at,
        draft_saved_at: savedDraft.draft_saved_at,
        draft_answers: answers,
      },
    }))
  }

  const respondentId = respondent?.id
  const respondentToken = respondent?.token
  const startedAt = respondent?.started_at
  const markStarted = useCallback(async () => {
    if (readOnlyPreview || !respondentToken || startedAt || existingResponse) return
    const { data, error: startError } = await supabase.rpc('start_survey_response', {
      p_token: respondentToken,
    })
    if (startError) throw startError
    const started = data?.[0]
    if (!started) return
    updateResult(respondentId, (current) => ({
      respondent: { ...current.respondent, started_at: started.started_at },
    }))
  }, [existingResponse, readOnlyPreview, respondentId, respondentToken, startedAt, updateResult])

  async function submitResponse(answers) {
    if (readOnlyPreview) throw new Error('Survey preview is read-only and cannot be submitted.')
    if (!respondent || !survey) throw new Error('Unable to save your response — please refresh the page and try again.')
    if (!isSurveyAcceptingResponses(survey)) {
      throw new Error('This survey is closed and is no longer accepting responses.')
    }
    const now = new Date().toISOString()
    const timing = calcTiming(now, survey.live_start, survey.live_end)

    const { data: resp, error: rErr } = await supabase
      .from('survey_responses')
      .upsert(
        { survey_id: survey.id, respondent_id: respondent.id, answers, submitted_at: now },
        { onConflict: 'respondent_id' }
      ).select().single()
    if (rErr) throw rErr
    updateResult(respondent.id, () => ({ existingResponse: resp }))

    const { data: updResp, error: uErr } = await supabase
      .from('survey_respondents')
      .update({ used: true, submitted_at: now, response_timing: timing, draft_answers: null, draft_saved_at: null })
      .eq('id', respondent.id).select().single()
    if (uErr) throw uErr
    updateResult(respondent.id, () => ({ respondent: updResp }))
  }

  async function updateRespondentProfile(updates) {
    if (readOnlyPreview) throw new Error('Survey preview is read-only.')
    if (!respondent) return
    const { data, error } = await supabase
      .from('survey_respondents').update(updates)
      .eq('id', respondent.id).select().single()
    if (error) throw error
    updateResult(respondent.id, () => ({ respondent: data }))
    return data
  }

  return {
    survey, availableSurveys, questions, respondent, existingResponse,
    loading, error,
    saveDraft, markStarted, submitResponse, updateRespondentProfile,
    refetch,
  }
}
