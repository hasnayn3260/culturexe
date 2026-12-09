import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'

import { useAuth } from '@/hooks/useAuth'
import { captureClientError, CULTUREXE_AUTOMATIC_ERROR_EVENT } from '@/lib/errors/normaliseClientError'
import { createAutomaticErrorReport } from '../services/bugReportsClient'
import { automaticIncidentKey, isExpectedRequestAbort } from '../utils/automaticIncident'

declare const __APP_VERSION__: string

type AutomaticErrorDetail = {
  origin?: 'frontend' | 'backend'
  normalised?: {
    code?: string
    reference?: string
    message?: string
    technicalMessage?: string
  }
  status?: number
  name?: string | null
  stack?: string | null
  context?: Record<string, unknown>
}

type NetworkFailureState = {
  count: number
  firstAt: number
  reportedAt: number | null
}

const NETWORK_FAILURE_WINDOW_MS = 60_000
const NETWORK_INCIDENT_REPEAT_MS = 5 * 60_000
const NETWORK_FAILURE_THRESHOLD = 3

function browserDetails() {
  const ua = navigator.userAgent
  const browser = ua.match(/Edg\/([\d.]+)/) ? ['Edge', ua.match(/Edg\/([\d.]+)/)?.[1]]
    : ua.match(/Chrome\/([\d.]+)/) ? ['Chrome', ua.match(/Chrome\/([\d.]+)/)?.[1]]
      : ua.match(/Version\/([\d.]+).*Safari/) ? ['Safari', ua.match(/Version\/([\d.]+)/)?.[1]]
        : ua.match(/Firefox\/([\d.]+)/) ? ['Firefox', ua.match(/Firefox\/([\d.]+)/)?.[1]] : ['Unknown', '']
  const os = /Mac OS X/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Linux/.test(ua) ? 'Linux' : 'Unknown'
  const device = /Mobi|Android|iPhone/.test(ua) ? 'mobile' : /iPad|Tablet/.test(ua) ? 'tablet' : 'desktop'
  return { browser_name: browser[0], browser_version: browser[1] || '', os_name: os, device_type: device }
}

function selectedOrganisationId(profile: { org_id?: string | null } | null, role: string | null): string | null {
  if (['superadmin', 'super_admin', 'consultant', 'admin'].includes(role || '')) {
    const selected = window.localStorage.getItem('culturexe:consultant-organisation-scope')
    return selected && selected !== 'all' ? selected : null
  }
  return profile?.org_id || null
}

function safeRequestUrl(input: RequestInfo | URL): string {
  try {
    const value = input instanceof Request ? input.url : String(input)
    const url = new URL(value, window.location.origin)
    return `${url.origin}${url.pathname}`
  } catch {
    return 'Unknown request URL'
  }
}

function shouldIgnoreRequest(url: string): boolean {
  try {
    const path = new URL(url, window.location.origin).pathname
    return path === '/api/bug-reports' || path.startsWith('/api/bug-reports/') ||
      path.startsWith('/@vite/') || path.startsWith('/node_modules/') || path.startsWith('/src/') ||
      path === '/version.json' || path.includes('favicon')
  } catch {
    return false
  }
}

async function responseExcerpt(response: Response): Promise<string | null> {
  try {
    const contentType = response.headers.get('content-type') || ''
    const value = contentType.includes('application/json')
      ? JSON.stringify(await response.clone().json())
      : await response.clone().text()
    return value.trim().slice(0, 3000) || null
  } catch {
    return null
  }
}

function requestMethod(input: RequestInfo | URL, init?: RequestInit) {
  return (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase()
}

export default function AutomaticErrorReporter() {
  const { user, profile, role } = useAuth()
  const location = useLocation()
  const recent = useRef(new Map<string, number>())
  const recentIncidents = useRef(new Map<string, number>())
  const networkFailures = useRef(new Map<string, NetworkFailureState>())

  useEffect(() => {
    if (!user) return undefined

    const capture = (event: Event) => {
      const detail = (event as CustomEvent<AutomaticErrorDetail>).detail || {}
      if (isExpectedRequestAbort({ name: detail.name })) return
      const normalised = detail.normalised || {}
      const technicalMessage = normalised.technicalMessage || normalised.message || 'Unknown application error'
      // Query strings and assessment tokens can contain private access data.
      // The page path is enough to locate the failing application surface.
      const route = location.pathname
      const key = [detail.origin, normalised.code, route, technicalMessage].join('|')
      const incidentKey = automaticIncidentKey({
        code: normalised.code,
        route,
        technicalMessage,
      })
      const now = Date.now()
      if (now - (recent.current.get(key) || 0) < 30_000) return
      // A failed request is often observed first by the global fetch net and
      // immediately afterwards by the feature that handles it. Keep the
      // richer first report instead of creating a second cross-layer issue.
      if (now - (recentIncidents.current.get(incidentKey) || 0) < 5_000) {
        recent.current.set(key, now)
        recentIncidents.current.set(incidentKey, now)
        return
      }
      recent.current.set(key, now)
      recentIncidents.current.set(incidentKey, now)

      void createAutomaticErrorReport({
        organisationId: selectedOrganisationId(profile, role),
        origin: detail.origin === 'backend' ? 'backend' : 'frontend',
        code: normalised.code || 'CXE-UNK-001',
        reference: normalised.reference || 'CX-AUTO',
        safeMessage: normalised.message || 'Something went wrong.',
        technicalMessage,
        status: detail.status || null,
        name: detail.name || null,
        stack: detail.stack || null,
        context: {
          route,
          url: `${window.location.origin}${location.pathname}`,
          page_title: document.title,
          app_version: import.meta.env.DEV ? `local-${__APP_VERSION__}` : __APP_VERSION__,
          viewport: { width: window.innerWidth, height: window.innerHeight },
          user_agent: navigator.userAgent,
          occurred_at: new Date().toISOString(),
          ...browserDetails(),
          extra: detail.context || {},
        },
      }).catch((loggingError) => {
        // Telemetry must never interrupt or visibly alter the user's workflow.
        console.warn('Automatic error logging was unavailable.', loggingError)
      })
    }

    window.addEventListener(CULTUREXE_AUTOMATIC_ERROR_EVENT, capture)

    // Catch unsuccessful requests even when the calling feature forgets to
    // throw or display an error. The original response and rejection are
    // returned unchanged so telemetry cannot alter application behaviour.
    const originalFetch = window.fetch.bind(window)
    window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = safeRequestUrl(input)
      if (shouldIgnoreRequest(url)) return originalFetch(input, init)
      const method = requestMethod(input, init)
      let requestOrigin = url
      try {
        requestOrigin = new URL(url, window.location.origin).origin
      } catch {
        // The sanitised request URL remains a stable fallback key.
      }
      try {
        const response = await originalFetch(input, init)
        networkFailures.current.delete(requestOrigin)
        if (!response.ok) {
          void responseExcerpt(response).then((body) => {
            captureClientError({
              name: 'HttpResponseError',
              message: body || `${method} ${url} returned ${response.status} ${response.statusText}`,
              status: response.status,
            }, 'backend', {
              kind: 'failed-http-response',
              request_url: url,
              method,
              response_status: response.status,
              response_status_text: response.statusText,
              response_body: body,
            })
          })
        }
        return response
      } catch (error) {
        const requestSignal = init?.signal || (input instanceof Request ? input.signal : null)
        if (!isExpectedRequestAbort(error, requestSignal)) {
          const now = Date.now()
          const previous = networkFailures.current.get(requestOrigin)
          const withinWindow = previous && now - previous.firstAt <= NETWORK_FAILURE_WINDOW_MS
          const failure: NetworkFailureState = withinWindow
            ? { ...previous, count: previous.count + 1 }
            : { count: 1, firstAt: now, reportedAt: null }
          const mayReport = failure.count >= NETWORK_FAILURE_THRESHOLD &&
            (failure.reportedAt === null || now - failure.reportedAt >= NETWORK_INCIDENT_REPEAT_MS)
          if (mayReport) {
            failure.reportedAt = now
            captureClientError(error, 'backend', {
              kind: 'persistent-network-failure',
              request_url: url,
              method,
              failed_requests: failure.count,
              failure_window_ms: now - failure.firstAt,
            })
          }
          networkFailures.current.set(requestOrigin, failure)
        }
        throw error
      }
    }) as typeof window.fetch

    // Script, stylesheet, image and other resource failures are not ordinary
    // ErrorEvents and otherwise remain invisible to the global runtime trap.
    const captureResourceFailure = (event: Event) => {
      if (event instanceof ErrorEvent) return
      const target = event.target
      if (!(target instanceof HTMLElement)) return
      const rawUrl = target instanceof HTMLLinkElement
        ? target.href
        : target instanceof HTMLScriptElement || target instanceof HTMLImageElement || target instanceof HTMLIFrameElement
          ? target.src
          : null
      if (!rawUrl || rawUrl.startsWith('data:') || rawUrl.startsWith('blob:')) return
      const resourceUrl = safeRequestUrl(rawUrl)
      if (shouldIgnoreRequest(resourceUrl)) return
      captureClientError({ name: 'ResourceLoadError', message: `Failed to load ${target.tagName.toLowerCase()} resource.` }, 'frontend', {
        kind: 'resource-load-error',
        tag: target.tagName.toLowerCase(),
        resource_url: resourceUrl,
      })
    }
    window.addEventListener('error', captureResourceFailure, true)

    return () => {
      window.removeEventListener(CULTUREXE_AUTOMATIC_ERROR_EVENT, capture)
      window.removeEventListener('error', captureResourceFailure, true)
      window.fetch = originalFetch
    }
  }, [location.pathname, profile, role, user])

  return null
}
