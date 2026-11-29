// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Pin } from 'lucide-react'
import { activeIntlLocale, dateFromApi, localDate } from '@/api'
import { PinButton } from '@/components/PinButton'
import { PIN_KIND_ICONS } from '@/components/pinKindIcons'
import { Shell } from '@/components/Shell'
import { Empty, Failure, Loading } from '@/components/State'
import { Button } from '@/components/ui/button'
import { useCampusDay } from '@/hooks/useCampusDay'
import { useT } from '@/i18n/useT'
import { courseHue } from '@/lib/courseHue'
import { groupPins, PIN_KIND_ORDER, usePins, type PinItem, type PinKind } from '@/lib/pins'
import { relativeDuration } from '@/lib/relativeTime'
import './PinnedPage.css'

const DAY: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit', year: 'numeric' }

/** Everything the student pinned, across all areas: by course, then by kind. */
export function PinnedPage() {
  const { t } = useT('pins')
  const { data, loading, error, updatedAt, reload } = usePins()
  const [filter, setFilter] = useState<PinKind | null>(null)
  const pins = data?.pins ?? []
  const present = PIN_KIND_ORDER.filter((kind) => pins.some((pin) => pin.kind === kind))
  // A filter for a kind that was just unpinned away falls back to "all".
  const active = filter && present.includes(filter) ? filter : null
  const groups = groupPins(active ? pins.filter((pin) => pin.kind === active) : pins, activeIntlLocale())

  return (
    <Shell title={t('pageTitle')} description={t('intro')} cachedAt={updatedAt}>
      {loading && !data ? (
        <Loading />
      ) : error && !data ? (
        <Failure message={error} retry={reload} />
      ) : !pins.length ? (
        <Empty
          icon={Pin}
          title={t('emptyTitle')}
          text={t('emptyText')}
          action={
            <Button asChild>
              <Link to="/courses">{t('emptyAction')}</Link>
            </Button>
          }
        />
      ) : (
        <>
          <div className="pinned-bar">
            {present.length > 1 && (
              <div className="view-switch" role="group" aria-label={t('filterLabel')}>
                <button type="button" aria-pressed={!active} onClick={() => setFilter(null)}>
                  {t('filterAll')}
                </button>
                {present.map((kind) => (
                  <button key={kind} type="button" aria-pressed={active === kind} onClick={() => setFilter(kind)}>
                    {t(`kind.${kind}`)}
                  </button>
                ))}
              </div>
            )}
            <span className="pinned-total">{t('summary', { count: pins.length })}</span>
          </div>
          <div className="pinned-groups">
            {groups.map((group) => {
              const heading = `pinned-${group.courseId ?? 'none'}`
              return (
                <section
                  key={group.courseId ?? 'none'}
                  className="pinned-course"
                  data-hue={group.courseId === null ? undefined : courseHue(group.courseId)}
                  aria-labelledby={heading}
                >
                  <header>
                    <h2 id={heading}>{group.courseName ?? t('noCourse')}</h2>
                    <span className="pinned-count">{t('summary', { count: group.count })}</span>
                    {group.courseId !== null && (
                      <Link className="pinned-course-link" to={`/courses/${group.courseId}`}>
                        {t('openCourse')} <ArrowUpRight size={13} aria-hidden="true" />
                      </Link>
                    )}
                  </header>
                  {group.kinds.map(({ kind, items }) => {
                    const Icon = PIN_KIND_ICONS[kind]
                    return (
                      <div className="pinned-kind" key={kind}>
                        <h3>
                          <Icon size={14} aria-hidden="true" /> {t(`kind.${kind}`)}
                          <span>{items.length}</span>
                        </h3>
                        <ul>
                          {items.map((item) => (
                            <PinnedRow key={item.id} item={item} />
                          ))}
                        </ul>
                      </div>
                    )
                  })}
                </section>
              )
            })}
          </div>
        </>
      )}
    </Shell>
  )
}

function PinnedRow({ item }: { item: PinItem }) {
  const { t } = useT('pins')
  const { day: today } = useCampusDay()
  const external = /^https?:/i.test(item.url)
  let meta = t('pinnedAt', { when: relativeDuration(dateFromApi(item.pinned_at), new Date(), activeIntlLocale()) })
  let late = false
  if (item.done) meta = t('done')
  else if (item.due_on) {
    late = item.due_on < today
    meta = t(late ? 'overdue' : 'due', { date: localDate(`${item.due_on}T12:00:00Z`, DAY) })
  } else if (item.due_at) {
    // A handed-in assignment is not known here, so past dates are shown without judging them.
    meta = t(item.kind === 'exam' ? 'examOn' : 'due', { date: localDate(item.due_at, DAY) })
  }
  return (
    <li className="pinned-row">
      {external ? (
        <a href={item.url} target="_blank" rel="noreferrer">
          {item.title}
        </a>
      ) : (
        <Link to={item.url}>{item.title}</Link>
      )}
      <small className={late ? 'is-late' : undefined}>{meta}</small>
      <PinButton kind={item.kind} id={item.id} title={item.title} />
    </li>
  )
}
