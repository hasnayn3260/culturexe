import { useMemo, useState } from 'react'
import { BarChart3, CalendarDays, MessageSquareText, ShieldCheck, TrendingUp } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { ClientDimensionResult, ClientThemeSummary, HistoricalAssessmentType } from '@/features/client/hooks/useClientHistoricalResults'

type Props = { dimensions: ClientDimensionResult[]; themes: ClientThemeSummary[]; loading: boolean; error: string | null; themeError?: string | null; previewMode?: boolean }
type Summary = { dimension: string; score: number; responseCount: number; surveyCount: number; rows: ClientDimensionResult[] }
const ALL = 'all'

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(value))
}

function summarise(rows: ClientDimensionResult[]): Summary[] {
  const grouped = new Map<string, ClientDimensionResult[]>()
  rows.forEach((row) => grouped.set(row.dimension, [...(grouped.get(row.dimension) || []), row]))
  return [...grouped.entries()].map(([dimension, values]) => {
    const weight = values.reduce((sum, row) => sum + Math.max(1, row.responseCount), 0)
    return {
      dimension,
      score: Math.round(values.reduce((sum, row) => sum + row.score * Math.max(1, row.responseCount), 0) / weight),
      responseCount: Math.max(...values.map((row) => row.responseCount)),
      surveyCount: new Set(values.map((row) => row.surveyId)).size,
      rows: [...values].sort((a, b) => new Date(b.assessmentDate).getTime() - new Date(a.assessmentDate).getTime()),
    }
  }).sort((a, b) => b.score - a.score)
}

function LineGraph({ title, subtitle, rows, colour }: { title: string; subtitle: string; rows: Summary[]; colour: string }) {
  const width = 760, height = 270, left = 44, right = 24, top = 25, bottom = 72
  const graphWidth = width - left - right, graphHeight = height - top - bottom
  const ordered = [...rows].sort((a, b) => a.dimension.localeCompare(b.dimension))
  const x = (index: number) => left + (ordered.length === 1 ? graphWidth / 2 : index * graphWidth / (ordered.length - 1))
  const y = (score: number) => top + graphHeight - Math.max(0, Math.min(100, score)) / 100 * graphHeight
  return <Card className="min-w-0 border-[#DCE5EF] shadow-[0_8px_24px_rgba(13,31,60,0.04)]">
    <CardHeader className="border-b border-[#E8EDF3]"><CardTitle className="text-lg text-[#0D1F3C]">{title}</CardTitle><p className="text-sm text-[#7A8DA5]">{subtitle}</p></CardHeader>
    <CardContent className="p-4"><svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label={`${title} dimension score line graph`}>
      {[0, 25, 50, 75, 100].map((tick) => <g key={tick}><line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} stroke="#E5EBF1" /><text x={left - 9} y={y(tick) + 4} textAnchor="end" fontSize="11" fill="#7A8DA5">{tick}%</text></g>)}
      {ordered.length > 1 && <polyline points={ordered.map((row, index) => `${x(index)},${y(row.score)}`).join(' ')} fill="none" stroke={colour} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />}
      {ordered.map((row, index) => <g key={row.dimension}><circle cx={x(index)} cy={y(row.score)} r="6" fill="white" stroke={colour} strokeWidth="4" /><text x={x(index)} y={y(row.score) - 13} textAnchor="middle" fontSize="12" fontWeight="700" fill="#0D1F3C">{row.score}%</text><text x={x(index)} y={height - 42} textAnchor="middle" fontSize="11" fill="#526A88">{row.dimension.length > 15 ? `${row.dimension.slice(0, 14)}…` : row.dimension}</text></g>)}
    </svg></CardContent>
  </Card>
}

export default function ClientHistoricalResultsPage({ dimensions, themes, loading, error, themeError = null, previewMode = false }: Props) {
  const [type, setType] = useState<HistoricalAssessmentType>('culture')
  const [surveyId, setSurveyId] = useState(ALL)
  const surveys = useMemo(() => {
    const byId = new Map<string, { id: string; title: string; assessmentDate: string }>()
    ;[...dimensions, ...themes].filter((row) => row.assessmentType === type).forEach((row) => byId.set(row.surveyId, { id: row.surveyId, title: row.surveyTitle, assessmentDate: row.assessmentDate }))
    return [...byId.values()].sort((a, b) => new Date(b.assessmentDate).getTime() - new Date(a.assessmentDate).getTime())
  }, [dimensions, themes, type])
  const selected = surveyId === ALL || surveys.some((survey) => survey.id === surveyId) ? surveyId : ALL
  const typeDimensions = dimensions.filter((row) => row.assessmentType === type)
  const filteredDimensions = selected === ALL ? typeDimensions : typeDimensions.filter((row) => row.surveyId === selected)
  const filteredThemes = (selected === ALL ? themes.filter((row) => row.assessmentType === type) : themes.filter((row) => row.assessmentType === type && row.surveyId === selected)).sort((a, b) => new Date(b.assessmentDate).getTime() - new Date(a.assessmentDate).getTime() || a.sortOrder - b.sortOrder)
  const summaries = useMemo(() => summarise(filteredDimensions), [filteredDimensions])
  const culture = useMemo(() => summarise(dimensions.filter((row) => row.assessmentType === 'culture')), [dimensions])
  const threeSixty = useMemo(() => summarise(dimensions.filter((row) => row.assessmentType === '360')), [dimensions])
  const overall = summaries.length ? Math.round(summaries.reduce((sum, row) => sum + row.score, 0) / summaries.length) : null
  const chooseType = (next: HistoricalAssessmentType) => { setType(next); setSurveyId(ALL) }

  return <div className="space-y-6">
    <section className="overflow-hidden rounded-2xl bg-[linear-gradient(135deg,#0D1F3C_0%,#12395A_58%,#0B716B_100%)] px-7 py-8 text-white sm:px-9"><p className="text-xs font-bold tracking-[0.18em] text-[#75E4DA] uppercase">Culture intelligence</p><h1 className="mt-3 text-3xl font-extrabold sm:text-4xl">Historical Results</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-white/65">{previewMode ? 'Read-only organisation-level trends across completed assessments.' : 'Track aggregate organisation results from completed assessments assigned to you.'}</p></section>
    <Card className="border-[#DCE5EF]"><CardContent className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between"><div className="flex flex-wrap gap-2"><Button variant={type === 'culture' ? 'default' : 'outline'} onClick={() => chooseType('culture')} className={type === 'culture' ? 'bg-[#1BBFB0] hover:bg-[#16AFA1]' : ''}>Culture assessments</Button><Button variant={type === '360' ? 'default' : 'outline'} onClick={() => chooseType('360')} className={type === '360' ? 'bg-[#315B8A] hover:bg-[#284D76]' : ''}>360° assessments</Button></div><Select value={selected} onValueChange={(value) => setSurveyId(value || ALL)}><SelectTrigger className="w-full bg-white lg:w-[360px]" aria-label="Select historical survey"><SelectValue>{(value) => value === ALL ? 'All surveys — weighted average' : surveys.find((survey) => survey.id === value)?.title || 'Select survey'}</SelectValue></SelectTrigger><SelectContent><SelectItem value={ALL}>All surveys — weighted average</SelectItem>{surveys.map((survey) => <SelectItem key={survey.id} value={survey.id}>{survey.title} · {formatDate(survey.assessmentDate)}</SelectItem>)}</SelectContent></Select></CardContent></Card>
    {loading ? <div className="grid gap-4 md:grid-cols-2">{[1, 2, 3, 4].map((item) => <div key={item} className="h-40 animate-pulse rounded-2xl bg-white" />)}</div>
      : error ? <Card className="border-[#F1C7BE] bg-[#FFF7F5]"><CardContent className="py-12 text-center"><ShieldCheck className="mx-auto size-10 text-[#B4533C]" /><h2 className="mt-4 font-extrabold text-[#0D1F3C]">Historical results are unavailable</h2><p className="mt-2 text-sm text-[#7A8DA5]">Support can trace the error using the reference shown in the notification.</p></CardContent></Card>
      : summaries.length === 0 && filteredThemes.length === 0 && !themeError ? <Card><CardContent className="py-14 text-center"><BarChart3 className="mx-auto size-11 text-[#2A78B5]" /><h2 className="mt-4 text-lg font-extrabold text-[#0D1F3C]">No completed {type === '360' ? '360°' : 'Culture'} results yet</h2><p className="mt-2 text-sm text-[#7A8DA5]">Results appear after an eligible assessment closes and has submitted responses.</p></CardContent></Card>
      : <>
        <section className="grid gap-4 md:grid-cols-3"><Card className="border-[#A9E1DB] bg-[#F3FCFB]"><CardContent className="p-5"><TrendingUp className="size-6 text-[#07877B]" /><div className="mt-3 text-4xl font-extrabold text-[#0A8A7E]">{overall == null ? '—' : `${overall}%`}</div><div className="mt-1 text-sm font-bold text-[#526A88]">Average dimension score</div></CardContent></Card><Card><CardContent className="p-5"><BarChart3 className="size-6 text-[#2A78B5]" /><div className="mt-3 text-4xl font-extrabold text-[#0D1F3C]">{summaries.length}</div><div className="mt-1 text-sm font-bold text-[#526A88]">Measured dimensions</div></CardContent></Card><Card><CardContent className="p-5"><MessageSquareText className="size-6 text-[#A06A22]" /><div className="mt-3 text-4xl font-extrabold text-[#0D1F3C]">{filteredThemes.length}</div><div className="mt-1 text-sm font-bold text-[#526A88]">Published themes</div></CardContent></Card></section>
        {selected === ALL ? <section className="grid gap-5 xl:grid-cols-2">{culture.length > 0 && <LineGraph title="Culture assessments" subtitle="Weighted dimension scores across completed Culture assessments." rows={culture} colour="#1BBFB0" />}{threeSixty.length > 0 && <LineGraph title="360° assessments" subtitle="Weighted dimension scores across completed 360° assessments." rows={threeSixty} colour="#315B8A" />}</section> : summaries.length > 0 && <LineGraph title={type === '360' ? '360° dimension profile' : 'Culture dimension profile'} subtitle="Dimension scores for the selected assessment." rows={summaries} colour={type === '360' ? '#315B8A' : '#1BBFB0'} />}
        {summaries.length > 0 && <Card className="border-[#DCE5EF]"><CardHeader className="border-b"><CardTitle className="text-xl text-[#0D1F3C]">Dimension scores</CardTitle><p className="text-sm text-[#7A8DA5]">Normalised from the 1–5 Likert scale. All-survey scores are response-weighted.</p></CardHeader><CardContent className="grid gap-4 p-6 lg:grid-cols-2">{summaries.map((item) => <div key={item.dimension} className="rounded-xl border border-[#DFE7EF] bg-[#FAFCFD] p-4"><div className="flex justify-between gap-4"><div><h3 className="font-extrabold text-[#0D1F3C]">{item.dimension}</h3><p className="mt-1 text-xs text-[#8A9BB0]">{item.surveyCount} survey{item.surveyCount === 1 ? '' : 's'} · up to {item.responseCount} responses</p></div><div className="text-2xl font-extrabold text-[#0A8A7E]">{item.score}%</div></div><div className="mt-4 h-2 overflow-hidden rounded-full bg-[#E7EDF3]"><div className="h-full rounded-full bg-[linear-gradient(90deg,#2A78B5,#1BBFB0)]" style={{ width: `${item.score}%` }} /></div>{selected === ALL && item.rows.length > 1 && <div className="mt-3 flex flex-wrap gap-1.5">{item.rows.map((row) => <Badge key={`${row.surveyId}-${row.dimension}`} variant="outline" className="bg-white text-[#526A88]">{formatDate(row.assessmentDate)} · {row.score}%</Badge>)}</div>}</div>)}</CardContent></Card>}
        <Card className="border-[#DCE5EF]"><CardHeader className="border-b"><CardTitle className="text-xl text-[#0D1F3C]">Key themes from open-ended feedback</CardTitle><p className="text-sm text-[#7A8DA5]">Approved aggregate summaries only. Raw comments and respondent identities are never shown.</p></CardHeader><CardContent className="p-6">{themeError ? <div className="rounded-xl border border-[#E9D39F] bg-[#FFF9EA] p-4"><p className="font-bold text-[#785B18]">Result themes are not available yet</p><p className="mt-1 text-sm text-[#866F3D]">An administrator needs to finish enabling this feature. Support can use the reference in the notification.</p></div> : filteredThemes.length === 0 ? <p className="py-6 text-center text-sm text-[#7A8DA5]">No published theme summaries are available for this selection.</p> : <div className="grid gap-4 md:grid-cols-2">{filteredThemes.map((item) => <article key={`${item.surveyId}-${item.theme}`} className="rounded-xl border border-[#DFE7EF] bg-[#FAFCFD] p-5"><div className="flex flex-wrap items-start justify-between gap-2"><h3 className="font-extrabold text-[#0D1F3C]">{item.theme}</h3><Badge variant="outline">{item.assessmentType === '360' ? '360°' : 'Culture'}</Badge></div><p className="mt-3 text-sm leading-6 text-[#526A88]">{item.summary}</p><div className="mt-4 flex items-center gap-1.5 text-xs text-[#8A9BB0]"><CalendarDays className="size-3.5" />{item.surveyTitle} · {formatDate(item.assessmentDate)}</div></article>)}</div>}</CardContent></Card>
      </>}
  </div>
}
