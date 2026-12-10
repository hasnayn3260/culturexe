import { useMemo, useState } from 'react'
import { BarChart3, CalendarDays, MessageSquareText, ShieldCheck, TrendingUp } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type {
  ClientDimensionResult,
  HistoricalAssessmentType,
} from '@/features/client/hooks/useClientHistoricalResults'

type ClientThemeCoverage = Pick<ClientDimensionResult, 'assessmentType' | 'surveyId' | 'surveyTitle' | 'assessmentDate'> & {
  theme: string
  promptCount: number
  responseCount: number
}

type ClientHistoricalResultsPageProps = {
  dimensions: ClientDimensionResult[]
  themes: ClientThemeCoverage[]
  loading: boolean
  error: string | null
  previewMode?: boolean
}

type SurveyOption = {
  id: string
  title: string
  assessmentDate: string
}

const ALL_SURVEYS = 'all'

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('en-ZA', {
    day: 'numeric', month: 'long', year: 'numeric',
  }).format(new Date(value))
}

function weightedAverage(rows: ClientDimensionResult[]): number {
  const totalWeight = rows.reduce((sum, row) => sum + Math.max(1, row.responseCount), 0)
  if (!totalWeight) return 0
  return Math.round(rows.reduce(
    (sum, row) => sum + row.score * Math.max(1, row.responseCount),
    0,
  ) / totalWeight)
}

export default function ClientHistoricalResultsPage({
  dimensions,
  themes,
  loading,
  error,
  previewMode = false,
}: ClientHistoricalResultsPageProps) {
  const [assessmentType, setAssessmentType] = useState<HistoricalAssessmentType>('culture')
  const [surveyId, setSurveyId] = useState(ALL_SURVEYS)

  const surveys = useMemo<SurveyOption[]>(() => {
    const byId = new Map<string, SurveyOption>()
    dimensions
      .filter((row) => row.assessmentType === assessmentType)
      .forEach((row) => byId.set(row.surveyId, {
        id: row.surveyId,
        title: row.surveyTitle,
        assessmentDate: row.assessmentDate,
      }))
    themes
      .filter((row) => row.assessmentType === assessmentType)
      .forEach((row) => byId.set(row.surveyId, {
        id: row.surveyId,
        title: row.surveyTitle,
        assessmentDate: row.assessmentDate,
      }))
    return [...byId.values()].sort(
      (left, right) => new Date(right.assessmentDate).getTime() - new Date(left.assessmentDate).getTime(),
    )
  }, [assessmentType, dimensions, themes])

  const selectedSurveyId = surveyId === ALL_SURVEYS || surveys.some(({ id }) => id === surveyId)
    ? surveyId
    : ALL_SURVEYS
  const typeDimensions = dimensions.filter((row) => row.assessmentType === assessmentType)
  const typeThemes = themes.filter((row) => row.assessmentType === assessmentType)
  const filteredDimensions = selectedSurveyId === ALL_SURVEYS
    ? typeDimensions
    : typeDimensions.filter((row) => row.surveyId === selectedSurveyId)
  const filteredThemes = selectedSurveyId === ALL_SURVEYS
    ? typeThemes
    : typeThemes.filter((row) => row.surveyId === selectedSurveyId)

  const dimensionSummaries = useMemo(() => {
    const grouped = new Map<string, ClientDimensionResult[]>()
    for (const row of filteredDimensions) {
      const current = grouped.get(row.dimension) || []
      current.push(row)
      grouped.set(row.dimension, current)
    }
    return [...grouped.entries()].map(([dimension, rows]) => ({
      dimension,
      score: weightedAverage(rows),
      responseCount: Math.max(...rows.map((row) => row.responseCount)),
      surveyCount: new Set(rows.map((row) => row.surveyId)).size,
      rows: [...rows].sort(
        (left, right) => new Date(right.assessmentDate).getTime() - new Date(left.assessmentDate).getTime(),
      ),
    })).sort((left, right) => right.score - left.score)
  }, [filteredDimensions])

  const themeSummaries = useMemo(() => {
    const grouped = new Map<string, ClientThemeCoverage[]>()
    for (const row of filteredThemes) {
      const current = grouped.get(row.theme) || []
      current.push(row)
      grouped.set(row.theme, current)
    }
    return [...grouped.entries()].map(([theme, rows]) => ({
      theme,
      promptCount: Math.max(...rows.map((row) => row.promptCount)),
      responseCount: rows.reduce((sum, row) => sum + row.responseCount, 0),
      surveyCount: new Set(rows.map((row) => row.surveyId)).size,
    })).sort((left, right) => right.responseCount - left.responseCount)
  }, [filteredThemes])

  const overallScore = dimensionSummaries.length
    ? Math.round(dimensionSummaries.reduce((sum, row) => sum + row.score, 0) / dimensionSummaries.length)
    : null

  function chooseType(nextType: HistoricalAssessmentType) {
    setAssessmentType(nextType)
    setSurveyId(ALL_SURVEYS)
  }

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-2xl bg-[linear-gradient(135deg,#0D1F3C_0%,#12395A_58%,#0B716B_100%)] px-7 py-8 text-white shadow-[0_14px_36px_rgba(13,31,60,0.14)] sm:px-9">
        <p className="text-xs font-bold tracking-[0.18em] text-[#75E4DA] uppercase">Culture intelligence</p>
        <h1 className="mt-3 text-3xl font-extrabold tracking-[-0.03em] sm:text-4xl">Historical Results</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-white/65">
          {previewMode
            ? 'Read-only organisation-level trends across completed assessments.'
            : 'Track aggregate organisation results from completed assessments assigned to you.'}
        </p>
      </section>

      <Card className="border-[#DCE5EF] shadow-[0_8px_24px_rgba(13,31,60,0.04)]">
        <CardContent className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2" aria-label="Assessment type">
            <Button
              type="button"
              variant={assessmentType === 'culture' ? 'default' : 'outline'}
              onClick={() => chooseType('culture')}
              className={assessmentType === 'culture' ? 'bg-[#1BBFB0] text-white hover:bg-[#16AFA1]' : ''}
            >
              Culture assessments
            </Button>
            <Button
              type="button"
              variant={assessmentType === '360' ? 'default' : 'outline'}
              onClick={() => chooseType('360')}
              className={assessmentType === '360' ? 'bg-[#315B8A] text-white hover:bg-[#284D76]' : ''}
            >
              360° assessments
            </Button>
          </div>
          <div className="w-full lg:w-90">
            <Select value={selectedSurveyId} onValueChange={(value) => setSurveyId(value || ALL_SURVEYS)}>
              <SelectTrigger aria-label="Select historical survey" className="w-full bg-white">
                <SelectValue>
                  {(value) => value === ALL_SURVEYS
                    ? 'All surveys — weighted average'
                    : surveys.find((survey) => survey.id === value)?.title || 'Select survey'}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_SURVEYS}>All surveys — weighted average</SelectItem>
                {surveys.map((survey) => (
                  <SelectItem key={survey.id} value={survey.id}>
                    {survey.title} · {formatDate(survey.assessmentDate)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2, 3, 4].map((item) => <div key={item} className="h-40 animate-pulse rounded-2xl bg-white" />)}
        </div>
      ) : error ? (
        <Card className="border-[#F1C7BE] bg-[#FFF7F5]">
          <CardContent className="py-12 text-center">
            <ShieldCheck className="mx-auto size-10 text-[#B4533C]" />
            <h2 className="mt-4 font-extrabold text-[#0D1F3C]">Historical results are unavailable</h2>
            <p className="mt-2 text-sm text-[#7A8DA5]">Support can trace the error using the reference shown in the notification.</p>
          </CardContent>
        </Card>
      ) : dimensionSummaries.length === 0 && themeSummaries.length === 0 ? (
        <Card className="border-[#DFE6EE]">
          <CardContent className="py-14 text-center">
            <BarChart3 className="mx-auto size-11 text-[#2A78B5]" />
            <h2 className="mt-4 text-lg font-extrabold text-[#0D1F3C]">No completed {assessmentType === '360' ? '360°' : 'Culture'} results yet</h2>
            <p className="mt-2 text-sm text-[#7A8DA5]">Results appear after an eligible assessment closes and has submitted responses.</p>
          </CardContent>
        </Card>
      ) : (
        <>
          <section className="grid gap-4 md:grid-cols-3">
            <Card className="border-[#A9E1DB] bg-[#F3FCFB]">
              <CardContent className="p-5">
                <TrendingUp className="size-6 text-[#07877B]" />
                <div className="mt-3 text-4xl font-extrabold text-[#0A8A7E]">{overallScore == null ? '—' : `${overallScore}%`}</div>
                <div className="mt-1 text-sm font-bold text-[#526A88]">Average dimension score</div>
              </CardContent>
            </Card>
            <Card className="border-[#DCE5EF]">
              <CardContent className="p-5">
                <BarChart3 className="size-6 text-[#2A78B5]" />
                <div className="mt-3 text-4xl font-extrabold text-[#0D1F3C]">{dimensionSummaries.length}</div>
                <div className="mt-1 text-sm font-bold text-[#526A88]">Measured dimensions</div>
              </CardContent>
            </Card>
            <Card className="border-[#DCE5EF]">
              <CardContent className="p-5">
                <MessageSquareText className="size-6 text-[#A06A22]" />
                <div className="mt-3 text-4xl font-extrabold text-[#0D1F3C]">{themeSummaries.length}</div>
                <div className="mt-1 text-sm font-bold text-[#526A88]">Open-response themes</div>
              </CardContent>
            </Card>
          </section>

          {dimensionSummaries.length > 0 && (
            <Card className="border-[#DCE5EF] shadow-[0_8px_24px_rgba(13,31,60,0.04)]">
              <CardHeader className="border-b border-[#E8EDF3]">
                <CardTitle className="text-xl text-[#0D1F3C]">Dimension scores</CardTitle>
                <p className="text-sm text-[#7A8DA5]">Normalised from the 1–5 Likert scale. All-survey scores are response-weighted.</p>
              </CardHeader>
              <CardContent className="grid gap-4 p-6 lg:grid-cols-2">
                {dimensionSummaries.map((item) => (
                  <div key={item.dimension} className="rounded-xl border border-[#DFE7EF] bg-[#FAFCFD] p-4">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h3 className="font-extrabold text-[#0D1F3C]">{item.dimension}</h3>
                        <p className="mt-1 text-xs text-[#8A9BB0]">{item.surveyCount} survey{item.surveyCount === 1 ? '' : 's'} · up to {item.responseCount} responses</p>
                      </div>
                      <div className="text-2xl font-extrabold text-[#0A8A7E]">{item.score}%</div>
                    </div>
                    <div className="mt-4 h-2 overflow-hidden rounded-full bg-[#E7EDF3]">
                      <div className="h-full rounded-full bg-[linear-gradient(90deg,#2A78B5,#1BBFB0)]" style={{ width: `${Math.max(0, Math.min(100, item.score))}%` }} />
                    </div>
                    {selectedSurveyId === ALL_SURVEYS && item.rows.length > 1 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {item.rows.map((row) => (
                          <Badge key={`${row.surveyId}-${row.dimension}`} variant="outline" className="bg-white text-[#526A88]">
                            {formatDate(row.assessmentDate)} · {row.score}%
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          <Card className="border-[#DCE5EF] shadow-[0_8px_24px_rgba(13,31,60,0.04)]">
            <CardHeader className="border-b border-[#E8EDF3]">
              <CardTitle className="text-xl text-[#0D1F3C]">Open-response theme coverage</CardTitle>
              <p className="text-sm text-[#7A8DA5]">Configured themes and participation counts only. Comments and respondent identities are never shown.</p>
            </CardHeader>
            <CardContent className="p-6">
              {themeSummaries.length === 0 ? (
                <p className="py-6 text-center text-sm text-[#7A8DA5]">No answered open-response prompts are available for this selection.</p>
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {themeSummaries.map((item) => (
                    <div key={item.theme} className="flex items-center justify-between gap-4 rounded-xl border border-[#DFE7EF] p-4">
                      <div>
                        <h3 className="font-extrabold text-[#0D1F3C]">{item.theme}</h3>
                        <div className="mt-1 flex items-center gap-1.5 text-xs text-[#8A9BB0]"><CalendarDays className="size-3.5" />{item.surveyCount} survey{item.surveyCount === 1 ? '' : 's'} · {item.promptCount} prompt{item.promptCount === 1 ? '' : 's'}</div>
                      </div>
                      <div className="text-right"><div className="text-2xl font-extrabold text-[#315B8A]">{item.responseCount}</div><div className="text-[11px] font-bold text-[#8A9BB0] uppercase">Responses</div></div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}
