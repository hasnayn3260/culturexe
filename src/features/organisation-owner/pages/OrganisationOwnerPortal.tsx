import { useMemo, useState, type CSSProperties } from 'react'
import {
  Activity,
  BarChart3,
  Bug,
  Building2,
  CheckCircle2,
  ClipboardList,
  Lightbulb,
  LoaderCircle,
  MessageSquareText,
  RefreshCw,
  Search,
  Send,
  UsersRound,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import MyIssuesPage from '@/features/bug-reporting/pages/MyIssuesPage'
import { openBugReport } from '@/features/bug-reporting/events'
import MyFeatureRequestsPage from '@/features/feature-requests/pages/MyFeatureRequestsPage'
import { openFeatureRequest } from '@/features/feature-requests/events'
import ProfilePage from '@/features/profile/pages/ProfilePage'
import SettingsPage from '@/features/profile/pages/SettingsPage'
import { useAuth } from '@/hooks/useAuth'
import { useClientNewsUpdates } from '@/features/news/hooks/useClientNewsUpdates'
import ClientNewsUpdatesPage from '@/features/news/pages/ClientNewsUpdatesPage'
import HomeNotificationFeed from '@/features/home/components/HomeNotificationFeed'
import type { HomeFeedDestination } from '@/features/home/types'

import OrganisationOwnerSidebar from '../components/OrganisationOwnerSidebar'
import { useOrganisationOwnerPortal } from '../hooks/useOrganisationOwnerPortal'
import type {
  OrganisationAssessment,
  OrganisationAssessmentQuestion,
  OrganisationOwnerScreen,
  SurveyReviewComment,
} from '../types'

import '@/portals/consultant.css'

const SCREEN_TITLES: Record<OrganisationOwnerScreen, string> = {
  'owner-overview': 'Overview',
  'owner-people': 'People',
  'owner-assessments': 'Assessments',
  'owner-analytics': 'Analytics',
  'news-updates': 'News & Updates',
  'my-issues': 'My Issues',
  'my-feature-requests': 'My Suggestions',
  profile: 'My Profile',
  settings: 'Settings',
}

function number(value: number | null | undefined): string {
  return new Intl.NumberFormat('en-ZA').format(Number(value || 0))
}

function date(value: string | null): string {
  if (!value) return 'Not set'
  return new Intl.DateTimeFormat('en-ZA', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(value))
}

function assessmentType(value: string | null): string {
  if (!value) return 'Assessment'
  if (value === '360') return '360° assessment'
  return `${value.charAt(0).toUpperCase()}${value.slice(1)} assessment`
}

function StatusBadge({ status }: { status: string }) {
  const normalized = status.toLowerCase()
  const classes = normalized === 'live'
    ? 'border-[#AEE8DD] bg-[#EAF9F6] text-[#087C72]'
    : normalized === 'closed'
      ? 'border-[#FFD2C8] bg-[#FFF3F0] text-[#A44732]'
      : normalized === 'scheduled'
        ? 'border-[#EAD9A5] bg-[#FFF9E9] text-[#80611B]'
        : 'border-[#D9E1EA] bg-[#F2F5F8] text-[#52677F]'

  return (
    <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold capitalize ${classes}`}>
      {status}
    </span>
  )
}

function EmptyState({ children }: { children: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-[#CAD7E5] bg-[#F8FAFC] px-6 py-12 text-center text-sm text-[#70839D]">
      {children}
    </div>
  )
}

function AssessmentRow({
  assessment,
  onViewQuestions,
}: {
  assessment: OrganisationAssessment
  onViewQuestions?: (assessment: OrganisationAssessment) => void
}) {
  return (
    <div className="grid gap-4 border-b border-[#E8EDF3] px-5 py-4 last:border-b-0 lg:grid-cols-[minmax(220px,1.5fr)_minmax(170px,1fr)_120px_160px] lg:items-center">
      <div className="min-w-0">
        <div className="truncate font-bold text-[#0D1F3C]">{assessment.title}</div>
        <div className="mt-1 text-xs text-[#8295AC]">{assessmentType(assessment.assessment_type)}</div>
      </div>
      <div className="text-sm text-[#536A84]">
        <div>Opens {date(assessment.live_start)}</div>
        <div className="mt-1">Closes {date(assessment.live_end)}</div>
      </div>
      <StatusBadge status={assessment.status} />
      <div>
        <div className="flex items-center justify-between text-sm font-semibold text-[#0D1F3C]">
          <span>{number(assessment.completed_count)}/{number(assessment.assigned_count)}</span>
          <span className="text-[#087C72]">{number(assessment.completion_rate)}%</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#E7EEF4]">
          <div className="h-full rounded-full bg-[#1BBFB0]" style={{ width: `${Math.min(100, assessment.completion_rate || 0)}%` }} />
        </div>
        <div className="mt-1 text-xs text-[#8295AC]">{number(assessment.started_count)} started</div>
        {onViewQuestions && (
          <Button
            type="button"
            variant="link"
            size="sm"
            className="mt-1 h-auto p-0 text-xs text-[#087C72]"
            onClick={() => onViewQuestions(assessment)}
          >
            View questions
          </Button>
        )}
      </div>
    </div>
  )
}

export default function OrganisationOwnerPortal() {
  const { user } = useAuth() as { user: { id: string } | null }
  const [screen, setScreen] = useState<OrganisationOwnerScreen>('owner-overview')
  const [focusedNewsId, setFocusedNewsId] = useState<string | null>(null)
  const [peopleSearch, setPeopleSearch] = useState('')
  const [peopleStatus, setPeopleStatus] = useState<'all' | 'active' | 'inactive'>('all')
  const [questionAssessment, setQuestionAssessment] = useState<OrganisationAssessment | null>(null)
  const [questions, setQuestions] = useState<OrganisationAssessmentQuestion[]>([])
  const [questionsLoading, setQuestionsLoading] = useState(false)
  const [questionsError, setQuestionsError] = useState<string | null>(null)
  const [reviewComments, setReviewComments] = useState<SurveyReviewComment[]>([])
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({})
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({})
  const [commentPending, setCommentPending] = useState<string | null>(null)
  const [commentError, setCommentError] = useState<string | null>(null)
  const {
    dashboard,
    people,
    assessments,
    dimensionScores,
    loading,
    error,
    refresh,
    loadAssessmentQuestions,
    loadAssessmentReviewComments,
    addAssessmentReviewComment,
    replyAssessmentReviewComment,
  } = useOrganisationOwnerPortal()
  const {
    updates: newsUpdates,
    loading: newsLoading,
    error: newsError,
    markViewed: markNewsViewed,
  } = useClientNewsUpdates(user?.id, dashboard?.organisation_id)

  async function viewQuestions(assessment: OrganisationAssessment) {
    setQuestionAssessment(assessment)
    setQuestions([])
    setReviewComments([])
    setCommentDrafts({})
    setReplyDrafts({})
    setCommentError(null)
    setQuestionsError(null)
    setQuestionsLoading(true)
    try {
      const [assessmentQuestions, comments] = await Promise.all([
        loadAssessmentQuestions(assessment.id),
        loadAssessmentReviewComments(assessment.id),
      ])
      setQuestions(assessmentQuestions)
      setReviewComments(comments)
    } catch (questionError) {
      setQuestionsError(
        questionError instanceof Error
          ? questionError.message
          : 'The assessment questions could not be loaded.',
      )
    } finally {
      setQuestionsLoading(false)
    }
  }

  async function submitReviewComment(questionId: string) {
    if (!questionAssessment || commentPending) return
    const body = (commentDrafts[questionId] || '').trim()
    if (!body) {
      setCommentError('Enter a comment before sending it to the consultant.')
      return
    }

    setCommentPending(questionId)
    setCommentError(null)
    try {
      const comments = await addAssessmentReviewComment(
        questionAssessment.id,
        questionId,
        body,
      )
      setReviewComments(comments)
      setCommentDrafts((current) => ({ ...current, [questionId]: '' }))
    } catch (caughtError) {
      setCommentError(
        caughtError instanceof Error
          ? caughtError.message
          : 'The review comment could not be sent.',
      )
    } finally {
      setCommentPending(null)
    }
  }

  async function submitReviewReply(commentId: string) {
    if (!questionAssessment || commentPending) return
    const body = (replyDrafts[commentId] || '').trim()
    if (!body) return
    setCommentPending(commentId)
    setCommentError(null)
    try {
      await replyAssessmentReviewComment(commentId, body)
      const comments = await loadAssessmentReviewComments(questionAssessment.id)
      setReviewComments(comments)
      setReplyDrafts((current) => ({ ...current, [commentId]: '' }))
    } catch (caughtError) {
      setCommentError(caughtError instanceof Error ? caughtError.message : 'The reply could not be sent.')
    } finally {
      setCommentPending(null)
    }
  }

  function openHomeNotification(destination: HomeFeedDestination) {
    if (destination.destination_type === 'my-issue') {
      setScreen('my-issues')
      return
    }
    if (destination.destination_type === 'my-feature-request') {
      setScreen('my-feature-requests')
      return
    }
    if (destination.destination_type === 'news-update') {
      setFocusedNewsId(destination.destination_id)
      setScreen('news-updates')
      return
    }

    const assessment = destination.survey_id
      ? assessments.find((item) => item.id === destination.survey_id)
      : null
    if (destination.destination_type === 'review-comment' && assessment) {
      void viewQuestions(assessment)
      return
    }
    if (destination.destination_type === 'survey') setScreen('owner-assessments')
  }

  const filteredPeople = useMemo(() => {
    const query = peopleSearch.trim().toLowerCase()
    return people.filter((person) => {
      if (peopleStatus === 'active' && !person.active) return false
      if (peopleStatus === 'inactive' && person.active) return false
      if (!query) return true
      return [
        person.full_name,
        person.email,
        person.department,
        person.branch,
        person.job_title,
        person.location_site,
      ].some((value) => value?.toLowerCase().includes(query))
    })
  }, [people, peopleSearch, peopleStatus])

  const stats = dashboard ? [
    { label: 'Active people', value: dashboard.active_people, icon: UsersRound, colour: 'text-[#2479AF]', background: 'bg-[#EAF4FB]' },
    { label: 'Assessments', value: dashboard.total_assessments, icon: ClipboardList, colour: 'text-[#087C72]', background: 'bg-[#EAF9F6]' },
    { label: 'Live now', value: dashboard.live_assessments, icon: Activity, colour: 'text-[#087C72]', background: 'bg-[#EAF9F6]' },
    { label: 'Completion rate', value: `${number(dashboard.completion_rate)}%`, icon: CheckCircle2, colour: 'text-[#A66C0C]', background: 'bg-[#FFF7E8]' },
  ] : []

  return (
    <div className="portal-c">
      <SidebarProvider
        style={{
          '--sidebar-width': '228px',
          '--sidebar-width-icon': '64px',
          '--sidebar': '#0D1F3C',
          '--sidebar-foreground': '#FFFFFF',
          '--sidebar-accent': 'rgba(27,191,176,0.13)',
          '--sidebar-accent-foreground': '#FFFFFF',
          '--sidebar-border': 'rgba(255,255,255,0.10)',
          '--sidebar-ring': '#1BBFB0',
        } as CSSProperties}
      >
        <OrganisationOwnerSidebar screen={screen} onScreenChange={setScreen} />
        <SidebarInset className="consultant-main bg-(--bg)">
          <header className="consultant-topbar">
            <div className="flex min-w-0 items-center gap-3">
              <SidebarTrigger className="text-[#4A6380] hover:bg-[#EEF5F9] hover:text-[#0D1F3C]" />
              <h1 className="truncate text-lg font-extrabold text-[#0D1F3C]">{SCREEN_TITLES[screen]}</h1>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <Button variant="outline" onClick={() => openFeatureRequest()} className="hidden sm:inline-flex">
                <Lightbulb className="text-[#A66C0C]" /> Suggest a feature
              </Button>
              <Button variant="outline" onClick={() => openBugReport()}>
                <Bug className="text-[#087C72]" /> Report a bug
              </Button>
            </div>
          </header>

          <main className="consultant-content space-y-6">
            {error && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#FFD2C8] bg-[#FFF3F0] px-5 py-4 text-sm text-[#A44732]">
                <span>Organisation information could not be loaded. {error}</span>
                <Button variant="outline" size="sm" onClick={() => void refresh()}><RefreshCw /> Retry</Button>
              </div>
            )}

            {screen === 'owner-overview' && (
              <>
                <section className="rounded-[24px] bg-[linear-gradient(105deg,#B5DFE9_0%,#CDEEE5_50%,#A9D3E0_100%)] px-7 py-8">
                  <div className="flex items-start gap-4">
                    <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-white/60 text-[#087C72]"><Building2 /></span>
                    <div>
                      <div className="text-xs font-bold tracking-[0.18em] text-[#087C72] uppercase">Organisation overview</div>
                      <h2 className="mt-2 text-3xl font-extrabold text-[#0D1F3C]">{dashboard?.organisation_name || 'Your organisation'}</h2>
                      <p className="mt-2 text-sm text-[#405A78]">Monitor your people and assessment participation without exposing individual survey responses.</p>
                    </div>
                  </div>
                </section>

                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  {loading && !dashboard
                    ? Array.from({ length: 4 }, (_, index) => <div key={index} className="h-28 animate-pulse rounded-2xl bg-white" />)
                    : stats.map(({ label, value, icon: Icon, colour, background }) => (
                      <Card key={label} className="border-[#DCE5EF] shadow-none"><CardContent className="flex items-center gap-4 p-5"><span className={`grid size-11 place-items-center rounded-xl ${background} ${colour}`}><Icon className="size-5" /></span><div><div className="text-2xl font-extrabold text-[#0D1F3C]">{typeof value === 'number' ? number(value) : value}</div><div className="text-sm text-[#7A8DA5]">{label}</div></div></CardContent></Card>
                    ))}
                </div>

                <HomeNotificationFeed onNavigate={openHomeNotification} />

                <div className="grid gap-5 xl:grid-cols-[1fr_1.4fr]">
                  <Card className="border-[#DCE5EF] shadow-none"><CardContent className="p-6"><h3 className="text-lg font-extrabold text-[#0D1F3C]">Participation</h3><p className="mt-1 text-sm text-[#7A8DA5]">Aggregate assignment progress across current assessments.</p><div className="mt-6 grid grid-cols-3 gap-3 text-center"><div className="rounded-xl bg-[#F5F8FB] p-4"><div className="text-xl font-extrabold text-[#0D1F3C]">{number(dashboard?.total_assignments)}</div><div className="mt-1 text-xs text-[#8295AC]">Assigned</div></div><div className="rounded-xl bg-[#F5F8FB] p-4"><div className="text-xl font-extrabold text-[#2479AF]">{number(dashboard?.started_assignments)}</div><div className="mt-1 text-xs text-[#8295AC]">Started</div></div><div className="rounded-xl bg-[#F5F8FB] p-4"><div className="text-xl font-extrabold text-[#087C72]">{number(dashboard?.completed_assignments)}</div><div className="mt-1 text-xs text-[#8295AC]">Completed</div></div></div></CardContent></Card>
                  <Card className="border-[#DCE5EF] shadow-none"><CardContent className="p-0"><div className="flex items-center justify-between border-b border-[#E8EDF3] px-5 py-4"><div><h3 className="font-extrabold text-[#0D1F3C]">Recent assessments</h3><p className="mt-1 text-sm text-[#7A8DA5]">Organisation-level progress only.</p></div><Button variant="outline" size="sm" onClick={() => setScreen('owner-assessments')}>View all</Button></div>{assessments.length === 0 ? <div className="p-5"><EmptyState>No assessments are available for this organisation.</EmptyState></div> : assessments.slice(0, 3).map((assessment) => <AssessmentRow key={assessment.id} assessment={assessment} />)}</CardContent></Card>
                </div>
              </>
            )}

            {screen === 'owner-people' && (
              <>
                <div className="page-hero"><div className="hero-title">People</div><div className="hero-sub">View the people linked to {dashboard?.organisation_name || 'your organisation'} and their employment information.</div></div>
                <Card className="overflow-hidden border-[#DCE5EF] shadow-none"><CardContent className="p-0"><div className="flex flex-col gap-3 border-b border-[#E8EDF3] p-5 md:flex-row"><div className="relative flex-1"><Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#8A9BB0]" /><Input value={peopleSearch} onChange={(event) => setPeopleSearch(event.target.value)} placeholder="Search name, email, department, branch or job title" className="pl-10" /></div><select value={peopleStatus} onChange={(event) => setPeopleStatus(event.target.value as typeof peopleStatus)} className="h-10 rounded-md border border-[#DCE5EF] bg-white px-3 text-sm text-[#0D1F3C]"><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select></div>{loading ? <div className="p-12 text-center text-sm text-[#7A8DA5]">Loading people…</div> : filteredPeople.length === 0 ? <div className="p-5"><EmptyState>No people match the selected filters.</EmptyState></div> : <div className="overflow-x-auto"><table className="w-full min-w-225 text-left text-sm"><thead className="bg-[#F5F8FB] text-xs tracking-[0.08em] text-[#8295AC] uppercase"><tr><th className="px-5 py-4">Person</th><th className="px-5 py-4">Department</th><th className="px-5 py-4">Branch / site</th><th className="px-5 py-4">Role</th><th className="px-5 py-4">Manager</th><th className="px-5 py-4">Status</th></tr></thead><tbody className="divide-y divide-[#E8EDF3]">{filteredPeople.map((person) => <tr key={person.id}><td className="px-5 py-4"><div className="font-semibold text-[#0D1F3C]">{person.full_name || 'Unnamed user'}</div><div className="mt-1 text-xs text-[#8295AC]">{person.email || 'No email'}</div></td><td className="px-5 py-4 text-[#536A84]">{person.department || '—'}</td><td className="px-5 py-4 text-[#536A84]">{[person.branch, person.location_site].filter(Boolean).join(' · ') || '—'}</td><td className="px-5 py-4 text-[#536A84]">{person.job_title || person.position || '—'}</td><td className="px-5 py-4 text-[#536A84]">{person.manager_name || 'No manager'}</td><td className="px-5 py-4"><span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${person.active ? 'border-[#AEE8DD] bg-[#EAF9F6] text-[#087C72]' : 'border-[#D9E1EA] bg-[#F2F5F8] text-[#52677F]'}`}>{person.active ? 'Active' : 'Inactive'}</span></td></tr>)}</tbody></table></div>}</CardContent></Card>
              </>
            )}

            {screen === 'owner-assessments' && (
              <>
                <div className="page-hero"><div className="hero-title">Assessments</div><div className="hero-sub">Monitor assessment schedules and aggregate participation for your organisation.</div></div>
                <Card className="overflow-hidden border-[#DCE5EF] shadow-none"><CardContent className="p-0"><div className="flex items-center justify-between border-b border-[#E8EDF3] px-5 py-4"><div><h2 className="font-extrabold text-[#0D1F3C]">Organisation assessments</h2><p className="mt-1 text-sm text-[#7A8DA5]">Read-only monitoring; survey responses remain confidential.</p></div><Button variant="outline" size="sm" onClick={() => void refresh()} disabled={loading}><RefreshCw className={loading ? 'animate-spin' : ''} /> Refresh</Button></div>{loading ? <div className="p-12 text-center text-sm text-[#7A8DA5]">Loading assessments…</div> : assessments.length === 0 ? <div className="p-5"><EmptyState>No assessments are available for this organisation.</EmptyState></div> : assessments.map((assessment) => <AssessmentRow key={assessment.id} assessment={assessment} onViewQuestions={viewQuestions} />)}</CardContent></Card>
              </>
            )}

            {screen === 'owner-analytics' && (
              <>
                <div className="page-hero">
                  <div className="hero-title">Analytics</div>
                  <div className="hero-sub">
                    Review de-identified organisation-level dimension scores. Results appear only when at least five people have responded.
                  </div>
                </div>
                <Card className="overflow-hidden border-[#DCE5EF] shadow-none">
                  <CardContent className="p-0">
                    <div className="flex items-center gap-3 border-b border-[#E8EDF3] px-5 py-4">
                      <span className="grid size-10 place-items-center rounded-xl bg-[#EAF4FB] text-[#2479AF]"><BarChart3 className="size-5" /></span>
                      <div>
                        <h2 className="font-extrabold text-[#0D1F3C]">Dimension score history</h2>
                        <p className="mt-1 text-sm text-[#7A8DA5]">Aggregate Likert scores only; no raw answers or respondent identities.</p>
                      </div>
                    </div>
                    {loading ? (
                      <div className="p-12 text-center text-sm text-[#7A8DA5]">Loading analytics…</div>
                    ) : dimensionScores.length === 0 ? (
                      <div className="p-5"><EmptyState>No eligible aggregate results are available yet.</EmptyState></div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-190 text-left text-sm">
                          <thead className="bg-[#F5F8FB] text-xs tracking-[0.08em] text-[#8295AC] uppercase">
                            <tr><th className="px-5 py-4">Assessment</th><th className="px-5 py-4">Dimension</th><th className="px-5 py-4">Score</th><th className="px-5 py-4">Responses</th><th className="px-5 py-4">Completed</th></tr>
                          </thead>
                          <tbody className="divide-y divide-[#E8EDF3]">
                            {dimensionScores.map((result) => (
                              <tr key={`${result.survey_id}-${result.dimension}`}>
                                <td className="px-5 py-4"><div className="font-semibold text-[#0D1F3C]">{result.survey_title}</div><div className="mt-1 text-xs text-[#8295AC]">{assessmentType(result.assessment_type)}</div></td>
                                <td className="px-5 py-4 text-[#536A84]">{result.dimension}</td>
                                <td className="px-5 py-4"><div className="flex items-center gap-3"><div className="h-2 w-28 overflow-hidden rounded-full bg-[#E7EEF4]"><div className="h-full rounded-full bg-[#1BBFB0]" style={{ width: `${Math.min(100, result.score)}%` }} /></div><span className="font-bold text-[#087C72]">{result.score}%</span></div></td>
                                <td className="px-5 py-4 text-[#536A84]">{number(result.response_count)}</td>
                                <td className="px-5 py-4 text-[#536A84]">{date(result.assessment_date)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </>
            )}

            {screen === 'news-updates' && (
              <ClientNewsUpdatesPage
                updates={newsUpdates}
                loading={newsLoading}
                error={newsError}
                onView={markNewsViewed}
                initialUpdateId={focusedNewsId}
              />
            )}
            {screen === 'my-issues' && <MyIssuesPage />}
            {screen === 'my-feature-requests' && <MyFeatureRequestsPage />}
            {screen === 'profile' && <ProfilePage organisationName={dashboard?.organisation_name} />}
            {screen === 'settings' && <SettingsPage showMfa={false} showImpersonationAudit={false} />}
          </main>

          <Dialog
            open={Boolean(questionAssessment)}
            onOpenChange={(open) => {
              if (!open) setQuestionAssessment(null)
            }}
          >
            <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
              <DialogHeader>
                <DialogTitle>{questionAssessment?.title || 'Assessment questions'}</DialogTitle>
                <DialogDescription>
                  Review the question structure and leave feedback for the consultant. Responses and respondent information are not available here.
                </DialogDescription>
              </DialogHeader>
              {questionsLoading ? (
                <div className="py-10 text-center text-sm text-[#7A8DA5]">Loading questions…</div>
              ) : questionsError ? (
                <div className="rounded-xl border border-[#FFD2C8] bg-[#FFF3F0] p-4 text-sm text-[#A44732]">
                  {questionsError}
                </div>
              ) : questions.length === 0 ? (
                <EmptyState>This assessment does not have any questions yet.</EmptyState>
              ) : (
                <div className="space-y-3">
                  {commentError && (
                    <div className="rounded-xl border border-[#FFD2C8] bg-[#FFF3F0] p-4 text-sm text-[#A44732]">
                      {commentError}
                    </div>
                  )}
                  <ol className="space-y-3">
                  {questions.map((question, index) => (
                    <li key={question.id} className="rounded-xl border border-[#DCE5EF] p-4">
                      <div className="flex gap-3">
                        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#EAF9F6] text-xs font-bold text-[#087C72]">
                          {index + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold text-[#0D1F3C]">{question.question_text}</div>
                          <div className="mt-2 flex flex-wrap gap-2 text-xs text-[#70839D]">
                            <span className="rounded-full bg-[#F2F5F8] px-2 py-1">{question.question_type}</span>
                            {question.dimension && <span className="rounded-full bg-[#F2F5F8] px-2 py-1">{question.dimension}</span>}
                          </div>
                          {question.hint && <p className="mt-2 text-sm text-[#70839D]">{question.hint}</p>}
                          {reviewComments.filter((comment) => comment.question_id === question.id && !comment.parent_comment_id).length > 0 && (
                            <div className="mt-4 space-y-2">
                              {reviewComments
                                .filter((comment) => comment.question_id === question.id && !comment.parent_comment_id)
                                .map((comment) => {
                                  const replies = reviewComments.filter((reply) => reply.parent_comment_id === comment.id)
                                  return (
                                  <div key={comment.id} className="rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-3 text-sm">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <span className="font-semibold text-[#314966]">{comment.author_name}</span>
                                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${comment.status === 'resolved' ? 'bg-[#EAF9F6] text-[#087C72]' : 'bg-[#FFF7E8] text-[#8A6412]'}`}>
                                        {comment.status === 'resolved' ? 'Resolved' : 'Open'}
                                      </span>
                                    </div>
                                    <p className="mt-2 whitespace-pre-wrap text-[#536A84]">{comment.body}</p>
                                    {replies.length > 0 && (
                                      <div className="mt-3 space-y-2 border-l-2 border-[#BDE6E1] pl-3">
                                        {replies.map((reply) => (
                                          <div key={reply.id} className="rounded-lg bg-white p-3">
                                            <div className="text-xs font-bold text-[#314966]">{reply.author_name}</div>
                                            <p className="mt-1 whitespace-pre-wrap text-[#536A84]">{reply.body}</p>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                    {comment.status !== 'resolved' && (
                                      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                                        <textarea
                                          rows={2}
                                          maxLength={4000}
                                          value={replyDrafts[comment.id] || ''}
                                          onChange={(event) => setReplyDrafts((current) => ({ ...current, [comment.id]: event.target.value }))}
                                          placeholder="Reply to the consultant"
                                          className="min-h-16 flex-1 resize-y rounded-lg border border-[#DCE5EF] bg-white px-3 py-2 text-sm outline-none focus:border-[#1BBFB0]"
                                        />
                                        <Button
                                          type="button"
                                          size="sm"
                                          className="self-end bg-[#1BBFB0] text-white hover:bg-[#16A99C]"
                                          disabled={commentPending !== null || !(replyDrafts[comment.id] || '').trim()}
                                          onClick={() => void submitReviewReply(comment.id)}
                                        >
                                          {commentPending === comment.id ? <LoaderCircle className="animate-spin" /> : <Send />}
                                          Reply
                                        </Button>
                                      </div>
                                    )}
                                  </div>
                                )})}
                            </div>
                          )}
                          <div className="mt-4 rounded-xl border border-[#CFE2ED] bg-[#F6FAFC] p-3">
                            <div className="mb-2 flex items-center gap-2 text-xs font-bold text-[#526A88]">
                              <MessageSquareText className="size-4" /> Comment for the consultant
                            </div>
                            <textarea
                              value={commentDrafts[question.id] || ''}
                              onChange={(event) => setCommentDrafts((current) => ({
                                ...current,
                                [question.id]: event.target.value,
                              }))}
                              rows={2}
                              maxLength={4000}
                              placeholder="Add feedback about this question"
                              disabled={commentPending !== null}
                              className="flex min-h-20 w-full resize-y rounded-md border border-[#DCE5EF] bg-white px-3 py-2 text-sm text-[#0D1F3C] outline-none transition placeholder:text-[#9AABBE] focus:border-[#1BBFB0] focus:ring-2 focus:ring-[#1BBFB0]/15 disabled:cursor-not-allowed disabled:opacity-60"
                            />
                            <div className="mt-2 flex justify-end">
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => void submitReviewComment(question.id)}
                                disabled={commentPending !== null || !(commentDrafts[question.id] || '').trim()}
                                className="bg-[#1BBFB0] font-bold text-white hover:bg-[#16A99C]"
                              >
                                {commentPending === question.id ? <LoaderCircle className="animate-spin" /> : <Send />}
                                Send comment
                              </Button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </li>
                  ))}
                  </ol>
                </div>
              )}
            </DialogContent>
          </Dialog>
        </SidebarInset>
      </SidebarProvider>
    </div>
  )
}
