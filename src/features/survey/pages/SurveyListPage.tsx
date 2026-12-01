import { useCallback, useMemo, useState } from 'react'
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FilePenLine,
  Radio,
} from 'lucide-react'

import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  ALL_ORGANISATIONS,
  useOrganisationScope,
} from '@/context/OrganisationScopeContext'
import { useAvailableSurveyTemplates } from '@/features/survey-templates/hooks/useAvailableSurveyTemplates'

import SurveyFormDialog from '../components/SurveyFormDialog'
import SurveyListTable from '../components/SurveyListTable'
import SurveyListToolbar from '../components/SurveyListToolbar'
import { useSurveyManagementState } from '../hooks/useSurveyManagementState'
import { useSurveyMutations } from '../hooks/useSurveyMutations'
import { useSurveys } from '../hooks/useSurveys'
import {
  DEFAULT_SURVEY_LIST_FILTERS,
  DEFAULT_SURVEY_SORT,
  type CreateSurveyInput,
  type SurveyListFilters,
  type SurveyListItem,
  type SurveyListStats,
  type SurveyOrganisationReference,
  type SurveySort,
  type UpdateSurveyInput,
} from '../types'
import { filterAndSortSurveys } from '../utils/surveyList'
import { useOrganisations } from '../../organisations/hooks/useOrganisations'

type StatTone = 'blue' | 'teal' | 'amber' | 'grey' | 'coral'

function StatCard({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string
  value: number
  icon: typeof ClipboardList
  tone: StatTone
}) {
  const tones: Record<StatTone, string> = {
    blue: 'bg-[#EAF4FB] text-[#2479AF]',
    teal: 'bg-[#E5F8F5] text-[#0A8A7E]',
    amber: 'bg-[#FFF6E8] text-[#B87524]',
    grey: 'bg-[#F0F3F6] text-[#6D7D90]',
    coral: 'bg-[#FFF1EF] text-[#A44B3B]',
  }

  return (
    <div className="flex w-full items-center gap-2.5 rounded-2xl border border-[#DFE6EE] bg-white px-3.5 py-2.5 shadow-[0_6px_20px_rgba(13,31,60,0.04)] sm:w-auto sm:min-w-40">
      <div className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${tones[tone]}`}>
        <Icon className="size-[18px]" />
      </div>
      <div className="min-w-0">
        <div className="text-lg leading-none font-extrabold text-[#0D1F3C]">
          {value.toLocaleString()}
        </div>
        <div className="mt-1 whitespace-nowrap text-xs font-medium text-[#8A9BB0]">
          {label}
        </div>
      </div>
    </div>
  )
}

function organisationReferences(
  organisations: ReturnType<typeof useOrganisations>['organisations'],
): SurveyOrganisationReference[] {
  return organisations
    .filter((organisation) => organisation.status !== 'inactive')
    .map((organisation) => ({
      id: organisation.id,
      name: organisation.name,
      tradingName: organisation.tradingName,
      logoUrl: organisation.logoUrl,
      status: organisation.status,
    }))
    .sort((first, second) =>
      (first.tradingName || first.name).localeCompare(
        second.tradingName || second.name,
        undefined,
        { sensitivity: 'base' },
      ),
    )
}

export default function SurveyListPage() {
  const { organisationScope } = useOrganisationScope()
  const {
    surveys,
    loading,
    refreshing,
    error: surveyLoadError,
    refetch,
  } = useSurveys(
    organisationScope === ALL_ORGANISATIONS ? null : organisationScope,
  )
  const {
    organisations,
    error: organisationLoadError,
  } = useOrganisations()
  const {
    templates: availableTemplates,
    error: templateLoadError,
  } = useAvailableSurveyTemplates()
  const [filters, setFilters] = useState<SurveyListFilters>({
    ...DEFAULT_SURVEY_LIST_FILTERS,
  })
  const [sort, setSort] = useState<SurveySort>({ ...DEFAULT_SURVEY_SORT })
  const [formOpen, setFormOpen] = useState(false)

  const globallyScopedSurveys = useMemo(
    () => organisationScope === ALL_ORGANISATIONS
      ? surveys
      : surveys.filter(
        (survey) => survey.organisationId === organisationScope,
      ),
    [organisationScope, surveys],
  )
  const globallyScopedOrganisations = useMemo(
    () => organisationScope === ALL_ORGANISATIONS
      ? organisations
      : organisations.filter(
        (organisation) => organisation.id === organisationScope,
      ),
    [organisationScope, organisations],
  )
  const effectiveFilters = useMemo<SurveyListFilters>(() => ({
    ...filters,
    organisationId:
      filters.organisationId === 'all' ||
      globallyScopedSurveys.some(
        (survey) => survey.organisationId === filters.organisationId,
      )
        ? filters.organisationId
        : 'all',
  }), [filters, globallyScopedSurveys])
  const organisationScopedSurveys = useMemo(
    () => effectiveFilters.organisationId === 'all'
      ? globallyScopedSurveys
      : globallyScopedSurveys.filter(
        (survey) => survey.organisationId === effectiveFilters.organisationId,
      ),
    [effectiveFilters.organisationId, globallyScopedSurveys],
  )
  const availableSurveyIds = useMemo(
    () => globallyScopedSurveys.map((survey) => survey.id),
    [globallyScopedSurveys],
  )
  const {
    selectedSurveyId,
    selectSurvey,
    clearSelection,
  } = useSurveyManagementState({
    availableSurveyIds,
    surveysLoaded: !loading,
  })

  const refreshAfterMutation = useCallback(
    () => refetch({ silent: true }),
    [refetch],
  )
  const mutations = useSurveyMutations({
    onRefresh: refreshAfterMutation,
    onSurveyDeleted: (surveyId) => {
      if (selectedSurveyId === surveyId) clearSelection({ replace: true })
    },
  })

  const visibleSurveys = useMemo(
    () => filterAndSortSurveys(
      organisationScopedSurveys,
      effectiveFilters,
      sort,
    ),
    [effectiveFilters, organisationScopedSurveys, sort],
  )
  const stats = useMemo(
    () => organisationScopedSurveys
      .filter((survey) => !survey.archivedAt)
      .reduce<SurveyListStats>(
      (totals, survey) => {
        totals.total += 1
        totals[survey.effectiveStatus] += 1
        return totals
      },
      { total: 0, draft: 0, scheduled: 0, live: 0, closed: 0 },
    ),
    [organisationScopedSurveys],
  )
  const availableOrganisations = useMemo(
    () => organisationReferences(globallyScopedOrganisations),
    [globallyScopedOrganisations],
  )
  const pageError = surveyLoadError
    || organisationLoadError
    || templateLoadError
    || mutations.error

  function openCreateDialog() {
    mutations.clearError()
    setFormOpen(true)
  }

  function openSurvey(
    survey: SurveyListItem,
    destination: 'builder' | 'controls' | 'settings' = 'builder',
  ) {
    selectSurvey(survey.id, destination)
  }

  async function submitSurvey(
    values: CreateSurveyInput | UpdateSurveyInput,
  ) {
    const savedSurvey = await mutations.saveSurvey(values)
    setFormOpen(false)
    selectSurvey(
      savedSurvey.id,
      'id' in values ? 'settings' : 'builder',
    )
    return savedSurvey
  }

  return (
    <section className="min-w-0 space-y-5 p-5 md:p-7">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-xs font-bold tracking-[0.16em] text-[#1BBFB0] uppercase">
            Survey management
          </div>
          <h1 className="mt-1 font-['Plus_Jakarta_Sans'] text-2xl font-extrabold tracking-[-0.5px] text-[#0D1F3C] md:text-3xl">
            Surveys
          </h1>
          <p className="mt-1 text-sm text-[#7C8EA5]">
            Create, find and manage every organisation&apos;s survey run.
          </p>
        </div>

        {!loading && (
          <div className="text-sm text-[#7C8EA5]">
            Showing{' '}
            <span className="font-bold text-[#314966]">
              {visibleSurveys.length}
            </span>{' '}
            of{' '}
            <span className="font-bold text-[#314966]">
              {organisationScopedSurveys.length}
            </span>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
        <StatCard
          label="Total surveys"
          value={stats.total}
          icon={ClipboardList}
          tone="blue"
        />
        <StatCard
          label="Draft"
          value={stats.draft}
          icon={FilePenLine}
          tone="grey"
        />
        <StatCard
          label="Scheduled"
          value={stats.scheduled}
          icon={CalendarClock}
          tone="amber"
        />
        <StatCard
          label="Live"
          value={stats.live}
          icon={Radio}
          tone="teal"
        />
        <StatCard
          label="Closed"
          value={stats.closed}
          icon={CheckCircle2}
          tone="coral"
        />
      </div>

      {pageError && (
        <Alert variant="destructive" className="border-[#F4B6AE] bg-[#FFF5F3]">
          <AlertCircle />
          <AlertDescription>{pageError}</AlertDescription>
        </Alert>
      )}

      <SurveyListToolbar
        filters={effectiveFilters}
        surveys={globallyScopedSurveys}
        refreshing={refreshing}
        onFiltersChange={setFilters}
        onRefresh={() => void refetch({ silent: true })}
        onCreateSurvey={openCreateDialog}
      />

      <SurveyListTable
        surveys={visibleSurveys}
        loading={loading}
        archiveStatus={effectiveFilters.archiveStatus}
        sort={sort}
        onArchiveStatusChange={(archiveStatus) =>
          setFilters((current) => ({ ...current, archiveStatus }))}
        onSortChange={setSort}
        onOpenSurvey={openSurvey}
        pendingSurveyId={mutations.pendingSurveyId}
        onArchive={(survey, excludeStatistics) =>
          mutations.archiveSurvey(survey.id, excludeStatistics)}
        onRestore={(survey) => mutations.restoreSurvey(survey.id)}
        onDelete={(survey) => mutations.deleteSurvey(survey.id)}
      />

      <SurveyFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        mode="create"
        organisations={availableOrganisations}
        templates={availableTemplates}
        submitting={mutations.submittingForm}
        onSubmit={submitSurvey}
      />
    </section>
  )
}
