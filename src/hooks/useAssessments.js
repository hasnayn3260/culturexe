import { useState, useEffect, useCallback, useRef } from 'react'
import supabase from '../lib/supabaseClient'
import { reportClientError } from '../lib/errors/normaliseClientError'

async function readAssessments(signal) {
  const { data, error } = await supabase
    .from('assessment_stats')
    .select('*')
    .order('created_at', { ascending: false })
    .abortSignal(signal)
  if (error) throw error
  return data || []
}

export function useAssessments() {
  const [assessments, setAssessments] = useState([])
  const [loading, setLoading]         = useState(true)
  const [error, setError]             = useState(null)
  const request = useRef(null)

  const load = useCallback(() => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller

    return readAssessments(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setAssessments(data)
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setError(reportClientError(error, 'Assessments could not be loaded.'))
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
  }, [])

  useEffect(() => {
    void load()
    return () => request.current?.abort()
  }, [load])

  const refetch = useCallback(() => {
    setLoading(true)
    setError(null)
    return load()
  }, [load])

  async function createAssessment(assessment) {
    const { error: err } = await supabase
      .from('assessments')
      .insert(assessment)
    if (err) throw err
    await refetch()
  }

  async function updateAssessment(id, updates) {
    const { error: err } = await supabase
      .from('assessments')
      .update(updates)
      .eq('id', id)
    if (err) throw err
    await refetch()
  }

  async function getAssessmentById(id) {
    const { data, error: err } = await supabase
      .from('assessment_stats')
      .select('*')
      .eq('id', id)
      .maybeSingle()
    if (err) throw err
    return data
  }

  return { assessments, loading, error, createAssessment, updateAssessment, getAssessmentById, refetch }
}
