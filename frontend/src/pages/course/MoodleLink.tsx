// SPDX-License-Identifier: AGPL-3.0-or-later
import { ExternalLink } from 'lucide-react'
import { useT } from '@/i18n/useT'

/** The same way back to the university system everywhere on a course page. */
export function MoodleLink({
  url,
  about,
  iconOnly = false,
  className = 'moodle-link',
}: {
  url: string | null | undefined
  /** Names the target for screen readers when the link stands in a list. */
  about?: string
  iconOnly?: boolean
  className?: string
}) {
  const { t } = useT('courses')
  if (!url) return null
  const label = about ? t('openInMoodleAbout', { about }) : t('openInMoodle')
  return (
    <a
      className={`${className} ${iconOnly ? 'is-icon' : ''}`}
      href={url}
      target="_blank"
      rel="noreferrer"
      aria-label={about || iconOnly ? label : undefined}
      title={iconOnly ? label : undefined}
    >
      {!iconOnly && <span>{t('openInMoodle')}</span>}
      <ExternalLink size={14} aria-hidden="true" />
    </a>
  )
}
