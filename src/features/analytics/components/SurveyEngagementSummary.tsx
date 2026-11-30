import {
  AlertTriangle,
  CheckCircle2,
  Mail,
  MailCheck,
  MousePointerClick,
  RefreshCw,
  Repeat2,
  Send,
  ShieldAlert,
  SquareArrowOutUpRight,
  UserRoundCheck,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useSurveyEngagement } from '@/features/analytics/hooks/useSurveyEngagement'

type SurveyEngagementSummaryProps = {
  organisationId: string | null
  surveyId: string | null
  scopeLabel: string
}

function percentage(value: number, total: number): string {
  return total > 0 ? `${Math.round((value / total) * 100)}%` : '—'
}

export default function SurveyEngagementSummary({
  organisationId,
  surveyId,
  scopeLabel,
}: SurveyEngagementSummaryProps) {
  const { data, loading, error, refresh } = useSurveyEngagement(organisationId, surveyId)
  const stages = [
    { label: 'Invited', value: data.assignedCount, icon: UserRoundCheck },
    { label: 'Email sent', value: data.emailSentCount, icon: Send },
    { label: 'Delivered', value: data.deliveredCount, icon: MailCheck },
    { label: 'Tracked open', value: data.openedCount, icon: Mail },
    { label: 'Link clicked', value: data.clickedCount, icon: MousePointerClick },
    { label: 'Survey accessed', value: data.accessedCount, icon: SquareArrowOutUpRight },
    { label: 'Started', value: data.startedCount, icon: RefreshCw },
    { label: 'Completed', value: data.completedCount, icon: CheckCircle2 },
  ]
  const signals = [
    {
      label: 'Started or accessed, not completed',
      value: data.abandonedCount,
      icon: AlertTriangle,
      tone: 'text-[#A16B12] bg-[#FFF7E6]',
    },
    {
      label: 'Repeat access',
      value: data.repeatAccessCount,
      icon: Repeat2,
      tone: 'text-[#6650A4] bg-[#F5F1FF]',
    },
    {
      label: 'Bounced',
      value: data.bouncedCount,
      icon: ShieldAlert,
      tone: 'text-[#B54835] bg-[#FFF0ED]',
    },
    {
      label: 'Spam complaints',
      value: data.spamComplaintCount,
      icon: ShieldAlert,
      tone: 'text-[#B54835] bg-[#FFF0ED]',
    },
  ]

  return (
    <Card className="mb-6 w-full items-stretch gap-0 overflow-hidden py-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-5">
        <div>
          <h2 className="text-xl font-extrabold text-[#0D2342]">Engagement funnel</h2>
          <p className="mt-1 text-sm text-[#6F819B]">
            Postmark email activity combined with survey access and completion events.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="h-auto px-3 py-1.5 text-sm text-[#0A8177]">
            {scopeLabel}
          </Badge>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Refresh engagement analytics"
            onClick={() => void refresh()}
            disabled={loading}
          >
            <RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </div>

      {error ? (
        <div className="m-6 rounded-xl border border-[#F0C0B7] bg-[#FFF3F0] px-4 py-3 text-sm font-medium text-[#9A3825]">
          {error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 border-b sm:grid-cols-4 xl:grid-cols-8">
            {stages.map((stage, index) => {
              const Icon = stage.icon
              return (
                <div
                  key={stage.label}
                  className="relative min-h-36 border-r border-b px-4 py-5 last:border-r-0 xl:border-b-0"
                >
                  <div className="flex size-9 items-center justify-center rounded-full bg-[#E8F8F6] text-[#0B958A]">
                    <Icon className="size-4" />
                  </div>
                  <div className="mt-4 text-3xl font-extrabold text-[#0D2342]">
                    {loading ? '—' : stage.value}
                  </div>
                  <div className="mt-1 text-xs font-bold uppercase tracking-[0.08em] text-[#71839D]">
                    {stage.label}
                  </div>
                  {index > 0 && !loading && (
                    <div className="mt-2 text-xs font-semibold text-[#0B958A]">
                      {percentage(stage.value, data.assignedCount)} of invited
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          <div className="grid gap-3 bg-[#F7FAFD] p-5 sm:grid-cols-2 xl:grid-cols-4">
            {signals.map((signal) => {
              const Icon = signal.icon
              return (
                <div key={signal.label} className="flex items-center gap-3 rounded-xl border bg-white px-4 py-3">
                  <div className={`flex size-9 shrink-0 items-center justify-center rounded-full ${signal.tone}`}>
                    <Icon className="size-4" />
                  </div>
                  <div>
                    <div className="text-xl font-extrabold text-[#0D2342]">
                      {loading ? '—' : signal.value}
                    </div>
                    <div className="text-xs font-semibold text-[#71839D]">{signal.label}</div>
                  </div>
                </div>
              )
            })}
          </div>

          <div className="border-t px-6 py-3 text-xs text-[#7B8CA4]">
            Opens can be affected by image blocking and privacy proxies; link clicks and in-app access are stronger engagement signals.
          </div>
        </>
      )}
    </Card>
  )
}
