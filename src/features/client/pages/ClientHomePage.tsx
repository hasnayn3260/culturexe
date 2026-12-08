import { useEffect, useMemo, useState } from 'react'
import { ArrowDownRight, ArrowRight, ArrowUpRight, Bell, CalendarClock, CheckCircle2, Clock3, ClipboardList, Minus, TrendingUp } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import ClientHistoricalOverview from '@/features/client/components/ClientHistoricalOverview'
import HomeNotificationFeed from '@/features/home/components/HomeNotificationFeed'
import type { HomeFeedDestination } from '@/features/home/types'
import { getEffectiveSurveyStatus } from '@/features/survey/utils/surveyStatus'
import type { ClientCultureScore } from '@/features/client/hooks/useClientCultureScoreHistory'
import type { ClientDimensionResult, ClientThemeSummary } from '@/features/client/hooks/useClientHistoricalResults'
import type { NewsUpdate } from '@/features/news/types'

type ClientSurvey = {
  id: string
  title?: string | null
  live_start?: string | null
  live_end?: string | null
  clientRespondent?: { submitted_at?: string | null } | null
}

type ClientHomePageProps = {
  displayName: string
  surveys: ClientSurvey[]
  onOpenSurvey: (surveyId: string) => void
  cultureScoreHistory: ClientCultureScore[]
  cultureScoreLoading: boolean
  cultureScoreError: string | null
  unreadNewsCount: number
  latestNewsUpdate: NewsUpdate | null
  historicalDimensions: ClientDimensionResult[]
  historicalThemes: ClientThemeSummary[]
  historicalResultsLoading: boolean
  historicalResultsError: string | null
  historicalThemeError: string | null
  onViewHistoricalResults: () => void
  onNotificationNavigate: (destination: HomeFeedDestination) => void
  previewMode?: boolean
}

const DAY_MS = 86_400_000

function differenceParts(target: string | null | undefined, now: number) {
  const difference = target ? Math.max(0, new Date(target).getTime() - now) : 0
  return {
    days: Math.floor(difference / DAY_MS),
    hours: Math.floor((difference % DAY_MS) / 3_600_000),
    minutes: Math.floor((difference % 3_600_000) / 60_000),
    seconds: Math.floor((difference % 60_000) / 1_000),
  }
}

function formatDate(value?: string | null) {
  if (!value) return 'Not scheduled'
  return new Intl.DateTimeFormat('en-ZA', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(value))
}

export default function ClientHomePage({
  displayName,
  surveys,
  onOpenSurvey,
  cultureScoreHistory,
  cultureScoreLoading,
  cultureScoreError,
  unreadNewsCount,
  latestNewsUpdate,
  historicalDimensions,
  historicalThemes,
  historicalResultsLoading,
  historicalResultsError,
  historicalThemeError,
  onViewHistoricalResults,
  onNotificationNavigate,
  previewMode = false,
}: ClientHomePageProps) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  const { liveSurvey, nextSurvey, lastSurvey } = useMemo(() => {
    const live = surveys.find((item) => (
      getEffectiveSurveyStatus(item, now) === 'live'
      && (previewMode || !item.clientRespondent?.submitted_at)
    )) || null
    const scheduled = surveys
      .filter((item) => getEffectiveSurveyStatus(item, now) === 'scheduled' && item.live_start)
      .sort((a, b) => new Date(a.live_start!).getTime() - new Date(b.live_start!).getTime())
    const past = surveys
      .filter((item) => getEffectiveSurveyStatus(item, now) === 'closed' && item.live_end)
      .sort((a, b) => new Date(b.live_end!).getTime() - new Date(a.live_end!).getTime())
    return { liveSurvey: live, nextSurvey: scheduled[0] || null, lastSurvey: past[0] || null }
  }, [now, previewMode, surveys])

  const countdown = differenceParts(nextSurvey?.live_start, now)
  const daysSinceLast = lastSurvey?.live_end
    ? Math.max(0, Math.floor((now - new Date(lastSurvey.live_end).getTime()) / DAY_MS))
    : null
  const daysToNext = nextSurvey?.live_start
    ? Math.max(0, Math.ceil((new Date(nextSurvey.live_start).getTime() - now) / DAY_MS))
    : null
  const latestCultureScore = cultureScoreHistory[0] || null
  const previousCultureScore = cultureScoreHistory[1] || null
  const scoreChange = latestCultureScore && previousCultureScore
    ? latestCultureScore.score - previousCultureScore.score
    : null
  const ScoreTrendIcon = scoreChange == null || scoreChange === 0
    ? Minus
    : scoreChange > 0 ? ArrowUpRight : ArrowDownRight
  const activeSurveyCount = surveys.filter((item) =>
    getEffectiveSurveyStatus(item, now) === 'live' &&
    !item.clientRespondent?.submitted_at,
  ).length

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-2xl bg-[linear-gradient(135deg,#0D1F3C_0%,#12395A_58%,#0B716B_100%)] px-7 py-8 text-white shadow-[0_14px_36px_rgba(13,31,60,0.14)] sm:px-9">
        <p className="text-xs font-bold tracking-[0.18em] text-[#75E4DA] uppercase">Client home</p>
        <h1 className="mt-3 font-['Plus_Jakarta_Sans'] text-[clamp(1.75rem,3.3vw,3.5rem)] leading-[1.08] font-extrabold tracking-[-0.04em]">
          Welcome back, {displayName}
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-white/65">
          {previewMode
            ? 'Audit this organisation’s client experience. Survey interaction is disabled in preview mode.'
            : 'View your current survey, see what is coming next and keep track of your participation.'}
        </p>
      </section>

      <section className="grid grid-cols-3 gap-2 sm:gap-4" aria-label="Client dashboard summary">
        <Card className="border-[#DCE5EF] shadow-[0_8px_24px_rgba(13,31,60,0.04)]">
          <CardContent className="flex min-w-0 items-start gap-2 p-3 sm:gap-4 sm:p-5">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#EAF4FB] text-[#2479AF] sm:size-11 sm:rounded-xl"><ClipboardList className="size-4 sm:size-5" /></div>
            <div className="min-w-0"><div className="text-xl font-extrabold text-[#0D1F3C] sm:text-3xl">{activeSurveyCount}</div><div className="mt-1 truncate text-[10px] font-bold text-[#526A88] sm:text-sm">Active surveys</div><p className="mt-1 hidden truncate text-xs leading-5 text-[#8A9BB0] lg:block">Open and available to complete</p></div>
          </CardContent>
        </Card>
        <Card className="border-[#DCE5EF] shadow-[0_8px_24px_rgba(13,31,60,0.04)]">
          <CardContent className="flex min-w-0 items-start gap-2 p-3 sm:gap-4 sm:p-5">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#E5F8F5] text-[#0A8A7E] sm:size-11 sm:rounded-xl"><TrendingUp className="size-4 sm:size-5" /></div>
            <div className="min-w-0"><div className="text-xl font-extrabold text-[#0A8A7E] sm:text-3xl">{latestCultureScore ? `${latestCultureScore.score}%` : '—'}</div><div className="mt-1 truncate text-[10px] font-bold text-[#526A88] sm:text-sm">Overall culture score</div><p className="mt-1 hidden truncate text-xs leading-5 text-[#8A9BB0] lg:block">{latestCultureScore?.surveyTitle || 'No eligible result yet'}</p></div>
          </CardContent>
        </Card>
        <Card className="border-[#DCE5EF] shadow-[0_8px_24px_rgba(13,31,60,0.04)]">
          <CardContent className="flex min-w-0 items-start gap-2 p-3 sm:gap-4 sm:p-5">
            <div className="relative flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#FFF5E8] text-[#B87524] sm:size-11 sm:rounded-xl"><Bell className="size-4 sm:size-5" />{unreadNewsCount > 0 && <span className="absolute -top-1 -right-1 size-3 rounded-full border-2 border-white bg-[#E8563A]" />}</div>
            <div className="min-w-0"><div className="text-xl font-extrabold text-[#0D1F3C] sm:text-3xl">{unreadNewsCount}</div><div className="mt-1 truncate text-[10px] font-bold text-[#526A88] sm:text-sm">{previewMode ? 'Published updates' : 'New updates'}</div><p className="mt-1 hidden truncate text-xs leading-5 text-[#8A9BB0] lg:block">{latestNewsUpdate?.title || 'No announcements published'}</p></div>
          </CardContent>
        </Card>
      </section>

      <HomeNotificationFeed
        enabled={!previewMode}
        onNavigate={onNotificationNavigate}
        emptyTitle={previewMode ? 'Personal notifications' : undefined}
        emptyMessage={previewMode ? 'Signed-in clients see their comments, updates and deadlines here.' : undefined}
      />

      <ClientHistoricalOverview
        dimensions={historicalDimensions}
        themes={historicalThemes}
        loading={historicalResultsLoading}
        dimensionError={historicalResultsError}
        themeError={historicalThemeError}
        onViewAll={onViewHistoricalResults}
      />

      <Card className="overflow-hidden border-[#DCE5EF] shadow-[0_8px_24px_rgba(13,31,60,0.04)]">
        <CardContent className="p-0">
          <div className="flex items-center gap-3 border-b border-[#E8EDF3] px-6 py-5">
            <div className="flex size-10 items-center justify-center rounded-xl bg-[#E7F7F3] text-[#07877B]">
              <TrendingUp className="size-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-[#0D1F3C]">Culture score</h2>
              <p className="mt-0.5 text-xs text-[#8A9BB0]">Full-model culture assessments only</p>
            </div>
          </div>

          {cultureScoreLoading ? (
            <div className="grid gap-4 p-6 sm:grid-cols-2">
              <div className="h-32 animate-pulse rounded-xl bg-[#EEF3F7]" />
              <div className="h-32 animate-pulse rounded-xl bg-[#EEF3F7]" />
            </div>
          ) : latestCultureScore ? (
            <div className="grid gap-4 bg-[#F8FBFD] p-6 sm:grid-cols-2">
              <div className="rounded-xl border border-[#DCE7EC] bg-white p-5">
                <div className="text-xs font-bold tracking-[0.1em] text-[#6D819A] uppercase">Latest overall score</div>
                <div className="mt-3 flex items-end gap-2">
                  <div className="text-5xl font-extrabold tracking-[-0.05em] text-[#0A8A7E]">{latestCultureScore.score}%</div>
                  <div className="pb-1 text-xs font-semibold text-[#8A9BB0]">normalised</div>
                </div>
                <div className="mt-3 text-sm font-bold text-[#314966]">{latestCultureScore.surveyTitle}</div>
                <div className="mt-1 text-xs text-[#8A9BB0]">{formatDate(latestCultureScore.assessmentDate)} · {latestCultureScore.responseCount} responses</div>
              </div>

              <div className="rounded-xl border border-[#DCE7EC] bg-white p-5">
                <div className="text-xs font-bold tracking-[0.1em] text-[#6D819A] uppercase">Historical comparison</div>
                {previousCultureScore && scoreChange != null ? (
                  <>
                    <div className={`mt-3 flex items-center gap-2 ${scoreChange > 0 ? 'text-[#0A8A7E]' : scoreChange < 0 ? 'text-[#B4533C]' : 'text-[#526A88]'}`}>
                      <ScoreTrendIcon className="size-7" />
                      <span className="text-3xl font-extrabold">{scoreChange > 0 ? '+' : ''}{scoreChange} pts</span>
                    </div>
                    <div className="mt-3 text-sm text-[#526A88]">
                      Previous score: <span className="font-extrabold text-[#314966]">{previousCultureScore.score}%</span>
                    </div>
                    <div className="mt-1 text-xs text-[#8A9BB0]">{previousCultureScore.surveyTitle} · {formatDate(previousCultureScore.assessmentDate)}</div>
                  </>
                ) : (
                  <div className="mt-4">
                    <div className="text-lg font-extrabold text-[#314966]">First eligible result</div>
                    <p className="mt-2 text-sm leading-6 text-[#7A8DA5]">A comparison will appear after another assigned full-model culture assessment is completed.</p>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="px-6 py-10 text-center">
              <div className="mx-auto flex size-11 items-center justify-center rounded-xl bg-[#EEF5FB] text-[#2A78B5]"><TrendingUp /></div>
              <h3 className="mt-4 font-extrabold text-[#0D1F3C]">No culture score available yet</h3>
              <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-[#7A8DA5]">
                Scores appear after an assigned full-model culture assessment closes and has submitted Likert responses.
              </p>
              {cultureScoreError && <p className="mt-2 text-xs text-[#B4533C]">The score could not be refreshed.</p>}
            </div>
          )}
        </CardContent>
      </Card>

      {liveSurvey && (
        <Card className="border-[#A9E1DB] bg-[#F3FCFB] shadow-[0_8px_24px_rgba(13,31,60,0.04)]">
          <CardContent className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-[#DDF7F4] text-[#07877B]">
                <ClipboardList className="size-6" />
              </div>
              <div>
                <div className="text-xs font-bold tracking-[0.12em] text-[#07877B] uppercase">Open now</div>
                <h2 className="mt-1 text-xl font-extrabold text-[#0D1F3C]">{liveSurvey.title || 'Current survey'}</h2>
                <p className="mt-1 text-sm text-[#6D819A]">{previewMode ? 'Open the read-only survey preview.' : 'Your survey is ready for you to complete.'}</p>
              </div>
            </div>
            <Button onClick={() => onOpenSurvey(liveSurvey.id)} className="bg-[#1BBFB0] font-bold text-white hover:bg-[#16AFA1]">
              {previewMode ? 'Review survey' : 'Open survey'} <ArrowRight />
            </Button>
          </CardContent>
        </Card>
      )}

      {nextSurvey && (
        <Card className="overflow-hidden border-[#DCE5EF] shadow-[0_8px_24px_rgba(13,31,60,0.04)]">
          <CardHeader className="border-b border-[#E8EDF3] bg-white px-6 py-5">
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-xl bg-[#EEF5FB] text-[#2A78B5]"><CalendarClock /></div>
              <div>
                <p className="text-xs font-bold tracking-[0.12em] text-[#6D819A] uppercase">Next scheduled survey</p>
                <CardTitle className="mt-1 text-xl text-[#0D1F3C]">{nextSurvey.title || 'Upcoming survey'}</CardTitle>
              </div>
            </div>
          </CardHeader>
          <CardContent className="bg-[#F8FBFD] p-6">
            <div className="grid grid-cols-4 gap-2 sm:gap-4">
              {[
                ['Days', countdown.days], ['Hours', countdown.hours],
                ['Minutes', countdown.minutes], ['Seconds', countdown.seconds],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl border border-[#DFE7F0] bg-white px-2 py-4 text-center">
                  <div className="text-2xl font-extrabold text-[#0D1F3C] sm:text-3xl">{String(value).padStart(2, '0')}</div>
                  <div className="mt-1 text-[10px] font-bold tracking-[0.1em] text-[#8A9BB0] uppercase sm:text-xs">{label}</div>
                </div>
              ))}
            </div>
            <p className="mt-4 text-center text-sm font-medium text-[#526A88]">Opens {formatDate(nextSurvey.live_start)}</p>
          </CardContent>
        </Card>
      )}

      {lastSurvey && (
        <div className="grid gap-5 md:grid-cols-2">
          <Card className="border-[#DFE6EE] shadow-[0_8px_24px_rgba(13,31,60,0.04)]">
            <CardContent className="flex items-center gap-4 p-6">
              <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-[#E7F7F3] text-[#07877B]"><CheckCircle2 /></div>
              <div>
                <div className="text-3xl font-extrabold text-[#0D1F3C]">{daysSinceLast}</div>
                <div className="mt-1 text-sm font-semibold text-[#526A88]">days since your last survey</div>
                <div className="mt-1 text-xs text-[#8A9BB0]">{lastSurvey.title}</div>
              </div>
            </CardContent>
          </Card>
          <Card className="border-[#DFE6EE] shadow-[0_8px_24px_rgba(13,31,60,0.04)]">
            <CardContent className="flex items-center gap-4 p-6">
              <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-[#EEF3FA] text-[#2A78B5]"><Clock3 /></div>
              <div>
                <div className="text-3xl font-extrabold text-[#0D1F3C]">{daysToNext ?? '—'}</div>
                <div className="mt-1 text-sm font-semibold text-[#526A88]">{daysToNext == null ? 'no next survey scheduled' : 'days until your next survey'}</div>
                <div className="mt-1 text-xs text-[#8A9BB0]">{nextSurvey?.title || 'We will let you know when one is scheduled.'}</div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {!liveSurvey && !nextSurvey && (
        <Card className="border-[#DFE6EE] shadow-[0_8px_24px_rgba(13,31,60,0.04)]">
          <CardContent className="py-14 text-center">
            <div className="mx-auto flex size-12 items-center justify-center rounded-xl bg-[#EEF5FB] text-[#2A78B5]"><ClipboardList /></div>
            <h2 className="mt-4 text-lg font-extrabold text-[#0D1F3C]">{previewMode ? 'No active surveys for this organisation' : 'No active surveys'}</h2>
            <p className="mt-2 text-sm text-[#7A8DA5]">{previewMode ? 'Choose another organisation or review its historical results.' : 'There are currently no active surveys available for you to complete.'}</p>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
