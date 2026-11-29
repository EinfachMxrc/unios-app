// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/editor/StudioDialog'
import { Mascot } from '@/components/Mascot'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/useT'
import { acknowledgeNews, compareVersions, parseChangelog, pendingNews, type Release } from '@/lib/releaseNotes'
import './WhatsNew.css'

const SHOWN = 3
/** Screens that come before the app is in use. */
const QUIET = ['/setup', '/welcome', '/import']

// Read before any page writes to storage, so a fresh installation is recognised.
const atStart = pendingNews(__UNIOS_RELEASE__)

/** `code` spans of the changelog; everything else is plain text. */
function Inline({ text }: { text: string }) {
  return text.split('`').map((part, index) => (index % 2 ? <code key={index}>{part}</code> : part))
}

export function WhatsNew({ news = atStart, latest = __UNIOS_RELEASE__ }) {
  const { t } = useT('entry')
  const { pathname } = useLocation()
  const [releases, setReleases] = useState<Release[]>([])
  const [closed, setClosed] = useState(false)
  const confirm = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!news) return
    let active = true
    void import('virtual:unios-changelog')
      .then(({ default: markdown }) => {
        const all = parseChangelog(markdown)
        const unseen = news.since
          ? all.filter((item) => compareVersions(item.version, news.since!) > 0)
          : all.slice(0, 1)
        if (active) setReleases(unseen)
      })
      // Offline without the cached chunk: the notice waits for the next start.
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [news])
  if (closed || !releases.length || QUIET.includes(pathname)) return null
  const close = () => {
    acknowledgeNews(latest)
    setClosed(true)
  }
  const older = releases.length - SHOWN
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent
        className="whats-new"
        // The way out gets the focus, not the long text above it.
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          confirm.current?.focus()
        }}
      >
        <header>
          <Mascot size={52} mood="awake" />
          <div>
            <DialogTitle>{t('newsTitle')}</DialogTitle>
            <DialogDescription>{t('newsIntro')}</DialogDescription>
          </div>
        </header>
        <div className="whats-new-releases" tabIndex={0}>
          {releases.slice(0, SHOWN).map((release) => (
            <section key={release.version} lang="de">
              <p>{t('newsVersion', { version: release.version })}</p>
              {release.title && <h3>{release.title}</h3>}
              <ul>
                {release.items.map((item) => (
                  <li key={item}>
                    <Inline text={item} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {older > 0 && <p className="whats-new-older">{t('newsOlder', { count: older })}</p>}
        </div>
        <footer>
          <Button ref={confirm} onClick={close}>
            {t('newsClose')}
          </Button>
        </footer>
      </DialogContent>
    </Dialog>
  )
}
