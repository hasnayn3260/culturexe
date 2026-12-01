import { useMemo } from 'react'
import { ArrowRight, BarChart3, MessageSquareText } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardTitle } from '@/components/ui/card'
import type {
  ClientDimensionResult,
  ClientThemeSummary,
  HistoricalAssessmentType,
} from '@/features/client/hooks/useClientHistoricalResults'

type ClientHistoricalOverviewProps = {
  dimensions: ClientDimensionResult[]
  themes: ClientThemeSummary[]
  loading: boolean
  dimensionError: string | null
  themeError: string | null
  onViewAll: () => void
}

type DimensionTrend = {
  dimension: string
  latestScore: number
  values: number[]
}

function buildTrends(
  dimensions: ClientDimensionResult[],
  assessmentType: HistoricalAssessmentType,
): DimensionTrend[] {
  const grouped = new Map<string, ClientDimensionResult[]>()

  dimensions
    .filter((row) => row.assessmentType === assessmentType)
    .forEach((row) => grouped.set(row.dimension, [...(grouped.get(row.dimension) || []), row]))

  return [...grouped.entries()]
    .map(([dimension, rows]) => {
      const ordered = [...rows].sort(
        (left, right) => new Date(left.assessmentDate).getTime() - new Date(right.assessmentDate).getTime(),
      )
      return {
        dimension,
        latestScore: ordered.at(-1)?.score || 0,
        values: ordered.map((row) => row.score),
      }
    })
    .sort((left, right) => left.dimension.localeCompare(right.dimension))
    .slice(0, 5)
}

function Sparkline({ values, colour }: { values: number[]; colour: string }) {
  const width = 104
  const height = 34
  const points = values.map((value, index) => {
    const x = values.length === 1 ? width / 2 : (index / (values.length - 1)) * width
    const y = height - (Math.max(0, Math.min(100, value)) / 100) * height
    return `${x},${y}`
  }).join(' ')

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-8 w-24" aria-hidden="true">
      <line x1="0" x2={width} y1={height - 1} y2={height - 1} stroke="#E3EAF1" />
      {values.length > 1 && (
        <polyline
          points={points}
          fill="none"
          stroke={colour}
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {values.map((value, index) => {
        const x = values.length === 1 ? width / 2 : (index / (values.length - 1)) * width
        const y = height - (Math.max(0, Math.min(100, value)) / 100) * height
        return <circle key={`${index}-${value}`} cx={x} cy={y} r="3" fill="white" stroke={colour} strokeWidth="2" />
      })}
    </svg>
  )
}

function TrendPanel({
  title,
  trends,
  colour,
}: {
  title: string
  trends: DimensionTrend[]
  colour: string
}) {
  return (
    <div className="min-w-0 rounded-xl border border-[#DFE7EF] bg-[#FAFCFD] p-4">
      <h3 className="text-sm font-extrabold text-[#0D1F3C]">{title}</h3>
      {trends.length === 0 ? (
        <p className="mt-3 text-sm leading-6 text-[#7A8DA5]">No completed results yet.</p>
      ) : (
        <div className="mt-3 divide-y divide-[#E8EDF3]">
          {trends.map((trend) => (
            <div key={trend.dimension} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <div className="truncate text-xs font-bold text-[#526A88]">{trend.dimension}</div>
                <div className="mt-0.5 text-lg font-extrabold" style={{ color: colour }}>{trend.latestScore}%</div>
              </div>
              <Sparkline values={trend.values} colour={colour} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default function ClientHistoricalOverview({
  dimensions,
  themes,
  loading,
  dimensionError,
  themeError,
  onViewAll,
}: ClientHistoricalOverviewProps) {
  const cultureTrends = useMemo(() => buildTrends(dimensions, 'culture'), [dimensions])
  const threeSixtyTrends = useMemo(() => buildTrends(dimensions, '360'), [dimensions])
  const recentThemes = useMemo(() => [...themes]
    .sort((left, right) => (
      new Date(right.assessmentDate).getTime() - new Date(left.assessmentDate).getTime()
      || left.sortOrder - right.sortOrder
    ))
    .slice(0, 3), [themes])

  return (
    <Card className="gap-0 overflow-hidden border-[#DCE5EF] py-0 shadow-[0_8px_24px_rgba(13,31,60,0.04)]">
      <div className="flex w-full flex-col gap-4 border-b border-[#E8EDF3] px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF5FB] text-[#2A78B5]">
            <BarChart3 className="size-5" />
          </div>
          <div className="min-w-0">
            <CardTitle className="text-lg text-[#0D1F3C]">Historical results</CardTitle>
            <p className="mt-0.5 text-xs text-[#8A9BB0]">Recent dimension trends and published feedback themes</p>
          </div>
        </div>
        <Button type="button" variant="outline" onClick={onViewAll} className="shrink-0 font-bold">
          View all <ArrowRight className="size-4" />
        </Button>
      </div>
      <CardContent className="p-6">
        {loading ? (
          <div className="grid gap-4 lg:grid-cols-3">
            {[1, 2, 3].map((item) => <div key={item} className="h-44 animate-pulse rounded-xl bg-[#EEF3F7]" />)}
          </div>
        ) : dimensionError ? (
          <div className="rounded-xl border border-[#F1C7BE] bg-[#FFF7F5] px-4 py-5 text-sm text-[#9A3825]">
            Historical results could not be loaded. Use the full Historical Results page to retry or contact support with the notification reference.
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[1fr_1fr_1.1fr]">
            <TrendPanel title="Culture assessments" trends={cultureTrends} colour="#1BBFB0" />
            <TrendPanel title="360° assessments" trends={threeSixtyTrends} colour="#315B8A" />
            <div className="min-w-0 rounded-xl border border-[#DFE7EF] bg-[#FAFCFD] p-4">
              <div className="flex items-center gap-2">
                <MessageSquareText className="size-4 text-[#A06A22]" />
                <h3 className="text-sm font-extrabold text-[#0D1F3C]">Latest published themes</h3>
              </div>
              {themeError ? (
                <p className="mt-3 text-sm leading-6 text-[#9A3825]">Published themes could not be loaded.</p>
              ) : recentThemes.length === 0 ? (
                <p className="mt-3 text-sm leading-6 text-[#7A8DA5]">No published themes yet.</p>
              ) : (
                <div className="mt-3 space-y-3">
                  {recentThemes.map((theme) => (
                    <article key={`${theme.surveyId}-${theme.theme}`} className="rounded-lg border border-[#E4EAF0] bg-white p-3">
                      <h4 className="text-xs font-extrabold text-[#0D1F3C]">{theme.theme}</h4>
                      <p className="mt-1 line-clamp-2 text-xs leading-5 text-[#6D819A]">{theme.summary}</p>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
