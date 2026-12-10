// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { activeIntlLocale, localDate, request, useApi } from '@/api'
import { Failure, ListRows, Panel } from '@/components/State'
import { Button } from '@/components/ui/button'
import { useWritableHost } from '@/hooks/host'
import { extractApiErrorMessage } from '@/hooks/useApiMutation'
import { useT } from '@/i18n/useT'

type Enrollment = {
  title: string
  status: 'complete' | 'open' | 'unclear'
  deadline_at: string | null
  checked_at: string
}
type EnrollmentReport = { rows: Enrollment[]; warnings: string[] }
type PrimussStatus = { enrollment_available: boolean; session_available: boolean }
type CampusStatus = {
  timetable_available: boolean
  events_available: boolean
  news_available: boolean
  session_available: boolean
  alias_map_available: boolean
  connection_state: string
  last_attempt_at: string | null
  last_success_at: string | null
}
type CampusNews = { id: number; title: string; published_at: string | null; checked_at: string }
type CampusReport = {
  events_created: number
  events_updated: number
  news_created: number
  news_updated: number
  skipped: number
  warnings: string[]
}
type PublicPeriod = {
  id: number
  semester: string
  kind: string
  starts_on: string
  ends_on: string
  source_url: string
  checked_at: string
}
type PublicPeriodsStatus = {
  configured: boolean
  state: string
  last_success_at: string | null
  periods: PublicPeriod[]
}
type PublicPeriodsReport = { checked: number; created: number; updated: number }
function dateOnly(value: string) {
  return new Intl.DateTimeFormat(activeIntlLocale(), { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${value}T12:00:00Z`),
  )
}

/** Where deadlines and university events come from, and the buttons to read them again. */
export function DeadlineSources({ onChanged: reloadDeadlines }: { onChanged: () => void }) {
  const { t } = useT('deadlines')
  const portalQuery = useApi<PrimussStatus>('/api/primuss/status')
  const enrollmentQuery = useApi<Enrollment[]>('/api/primuss/enrollment')
  const campusQuery = useApi<CampusStatus>('/api/mycampus/status')
  const newsQuery = useApi<CampusNews[]>('/api/mycampus/news')
  const publicQuery = useApi<PublicPeriodsStatus>('/api/public-periods')
  const { data: portalStatus, reload: reloadPortalStatus } = portalQuery
  const { data: enrollment, reload: reloadEnrollment } = enrollmentQuery
  const { data: campusStatus, reload: reloadCampusStatus } = campusQuery
  const { data: campusNews, reload: reloadCampusNews } = newsQuery
  const { data: publicPeriods, reload: reloadPublicPeriods } = publicQuery
  const portalLoading = portalQuery.loading || portalQuery.refreshing
  const portalError = portalQuery.refreshError ?? portalQuery.error
  const enrollmentLoading = enrollmentQuery.loading || enrollmentQuery.refreshing
  const enrollmentFetchError = enrollmentQuery.refreshError ?? enrollmentQuery.error
  const campusLoading = campusQuery.loading || campusQuery.refreshing
  const campusFetchError = campusQuery.refreshError ?? campusQuery.error
  const newsLoading = newsQuery.loading || newsQuery.refreshing
  const newsError = newsQuery.refreshError ?? newsQuery.error
  const publicLoading = publicQuery.loading || publicQuery.refreshing
  const publicFetchError = publicQuery.refreshError ?? publicQuery.error
  const canWrite = useWritableHost()
  const [checking, setChecking] = useState(false)
  const [enrollmentError, setEnrollmentError] = useState('')
  const [warnings, setWarnings] = useState<string[]>([])
  const [campusBusy, setCampusBusy] = useState(false)
  const [campusError, setCampusError] = useState('')
  const [campusReport, setCampusReport] = useState<CampusReport | null>(null)
  const [publicBusy, setPublicBusy] = useState(false)
  const [publicError, setPublicError] = useState('')
  const [publicReport, setPublicReport] = useState<PublicPeriodsReport | null>(null)
  const campusAvailable = Boolean(
    campusStatus?.timetable_available || campusStatus?.events_available || campusStatus?.news_available,
  )

  async function recheckEnrollment() {
    setChecking(true)
    setEnrollmentError('')
    setWarnings([])
    try {
      const result = await request<EnrollmentReport>('/api/primuss/enrollment/recheck', { method: 'POST' })
      setWarnings(result.warnings)
      reloadEnrollment()
      reloadDeadlines()
    } catch (cause) {
      setEnrollmentError(extractApiErrorMessage(cause))
    } finally {
      setChecking(false)
    }
  }

  async function syncCampus() {
    setCampusBusy(true)
    setCampusError('')
    setCampusReport(null)
    try {
      const result = await request<CampusReport>('/api/mycampus/sync', { method: 'POST' })
      setCampusReport(result)
      reloadCampusNews()
      reloadDeadlines()
    } catch (cause) {
      setCampusError(extractApiErrorMessage(cause))
    } finally {
      reloadCampusStatus()
      setCampusBusy(false)
    }
  }
  async function recheckPublicPeriods() {
    setPublicBusy(true)
    setPublicError('')
    setPublicReport(null)
    try {
      const result = await request<PublicPeriodsReport>('/api/public-periods/recheck', { method: 'POST' })
      setPublicReport(result)
      reloadPublicPeriods()
    } catch (cause) {
      setPublicError(extractApiErrorMessage(cause))
    } finally {
      setPublicBusy(false)
    }
  }
  return (
    <details className="deadline-sources">
      <summary>{t('sourcesHeading')}</summary>
      <Panel title={t('enrollmentTitle')}>
        <p className="muted-text">{t('enrollmentIntro')}</p>
        {portalLoading && <p role="status">{t('sourceLoading')}</p>}
        {portalError && <Failure message={portalError} retry={reloadPortalStatus} />}
        {!portalLoading && !portalError && portalStatus && !portalStatus.enrollment_available && (
          <p>
            {t('enrollmentNotSetUp')} <Link to="/setup">{t('setupPrimuss')}</Link>
          </p>
        )}
        {!portalLoading && !portalError && portalStatus?.enrollment_available && !portalStatus.session_available && (
          <p>{t('enrollmentLoginRequired')}</p>
        )}
        <Button
          variant="outline"
          disabled={
            !canWrite ||
            portalLoading ||
            !!portalError ||
            !portalStatus?.enrollment_available ||
            !portalStatus.session_available ||
            checking
          }
          onClick={() => void recheckEnrollment()}
        >
          {checking ? t('checkingEnrollment') : t('checkEnrollment')}
        </Button>
        {enrollmentError && <Failure message={enrollmentError} />}
        {enrollmentLoading && <p role="status">{t('enrollmentLoading')}</p>}
        {enrollmentFetchError && <Failure message={enrollmentFetchError} retry={reloadEnrollment} />}
        {enrollment?.map((row) => (
          <div className="data-row" key={row.title}>
            <div>
              <strong>{row.title}</strong>
              <p>
                {row.status === 'complete'
                  ? t('enrollmentComplete')
                  : row.status === 'open'
                    ? t('enrollmentOpen')
                    : t('enrollmentUnclear')}
              </p>
              <span className="row-subtitle">
                {row.deadline_at ? t('deadlineLabel', { date: localDate(row.deadline_at) }) : t('deadlineUnclear')}
                {t('checkedLabel', { date: localDate(row.checked_at) })}
              </span>
            </div>
          </div>
        ))}
        {warnings.map((warning, index) => (
          <p className="muted-text" key={index}>
            {warning}
          </p>
        ))}
      </Panel>
      <Panel title={t('publicPeriodsTitle')}>
        <p className="muted-text">{t('publicPeriodsIntro')}</p>
        {publicLoading && <p role="status">{t('sourceLoading')}</p>}
        {publicFetchError && <Failure message={publicFetchError} retry={reloadPublicPeriods} />}
        {!publicLoading && !publicFetchError && publicPeriods && !publicPeriods.configured && (
          <p>
            {t('publicPeriodsNotSetUp')} <Link to="/setup">{t('setupUniversity')}</Link>
          </p>
        )}
        {publicPeriods?.state === 'error' && <p>{t('publicPeriodsError')}</p>}
        <Button
          variant="outline"
          disabled={!canWrite || publicLoading || !!publicFetchError || !publicPeriods?.configured || publicBusy}
          onClick={() => void recheckPublicPeriods()}
        >
          {publicBusy ? t('checkingPublicPeriods') : t('checkPublicPeriods')}
        </Button>
        {publicError && <Failure message={publicError} />}
        {publicReport && (
          <p role="status">
            {t('publicPeriodsReport', {
              checked: publicReport.checked,
              created: publicReport.created,
              updated: publicReport.updated,
            })}
          </p>
        )}
        {publicPeriods?.last_success_at && (
          <p className="muted-text">{t('lastReadLabel', { date: localDate(publicPeriods.last_success_at) })}</p>
        )}
        {publicPeriods?.periods.map((period) => (
          <div className="data-row" key={period.id}>
            <div>
              <strong>
                {period.kind === 'enrollment' ? t('enrollmentPeriod') : t('examRegistrationPeriod')} · {period.semester}
              </strong>
              <p className="row-subtitle">
                {t('periodRange', { start: dateOnly(period.starts_on), end: dateOnly(period.ends_on) })}
                <a href={period.source_url} target="_blank" rel="noreferrer">
                  {t('sourceUniversity')}
                </a>
              </p>
            </div>
          </div>
        ))}
      </Panel>
      <Panel title={t('campusTitle')}>
        <p className="muted-text">{t('campusIntro')}</p>
        {campusLoading && <p role="status">{t('sourceLoading')}</p>}
        {campusFetchError && <Failure message={campusFetchError} retry={reloadCampusStatus} />}
        {!campusLoading && !campusFetchError && campusStatus && !campusAvailable && (
          <p>{campusStatus?.alias_map_available === false ? t('campusAliasMapMissing') : t('campusNotSetUp')}</p>
        )}
        {!campusLoading && !campusFetchError && campusAvailable && !campusStatus?.session_available && (
          <p>{t('campusLoginRequired')}</p>
        )}
        {campusAvailable && campusStatus?.connection_state === 'login_required' && <p>{t('campusLoginNeededAgain')}</p>}
        {campusStatus?.last_success_at && (
          <p className="muted-text">{t('campusLastSuccess', { date: localDate(campusStatus.last_success_at) })}</p>
        )}
        <Button
          variant="outline"
          disabled={
            !canWrite ||
            campusLoading ||
            !!campusFetchError ||
            !campusAvailable ||
            !campusStatus?.session_available ||
            campusBusy
          }
          onClick={() => void syncCampus()}
        >
          {campusBusy ? t('syncingCampus') : t('syncCampus')}
        </Button>
        {campusError && <Failure message={campusError} />}
        {newsLoading && <p role="status">{t('newsLoading')}</p>}
        {newsError && <Failure message={newsError} retry={reloadCampusNews} />}
        {campusReport && (
          <div role="status">
            <p>
              {t('campusReport', {
                eventsCreated: campusReport.events_created,
                newsCreated: campusReport.news_created,
                eventsUpdated: campusReport.events_updated,
                newsUpdated: campusReport.news_updated,
                skipped: campusReport.skipped,
              })}
            </p>
            {campusReport.warnings.map((warning, index) => (
              <p className="muted-text" key={index}>
                {warning}
              </p>
            ))}
          </div>
        )}
        {campusNews && campusNews.length > 0 && (
          <div>
            <h3>{t('newsHeading')}</h3>
            <ListRows>
              {campusNews.map((item) => (
                <div className="data-row" key={item.id}>
                  <div>
                    <strong>{item.title}</strong>
                    <p className="row-subtitle">
                      {item.published_at ? localDate(item.published_at) : t('datePublishedUnknown')}
                    </p>
                  </div>
                </div>
              ))}
            </ListRows>
          </div>
        )}
      </Panel>
    </details>
  )
}
