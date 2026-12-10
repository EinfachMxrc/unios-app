// SPDX-License-Identifier: AGPL-3.0-or-later

/*
 * "What's new" after an update. The build knows the newest released version
 * from CHANGELOG.md; this device remembers the last version it was told about.
 */
export type Release = { version: string; title: string; items: string[] }

export const SEEN_RELEASE_KEY = 'unios-release-seen-v1'

/** Written by ordinary use only, so their presence means UniOS was here before. */
const USED_BEFORE_KEYS = ['unios.materials.seen-through', 'unios:note-draft-device:v1', 'unios-sidebar-open-course']

const HEADING = /^## (\d+\.\d+\.\d+)\s*(?:[–—-]\s*(.*))?$/

/** Released sections of the changelog, newest first; unreleased notes are left out. */
export function parseChangelog(markdown: string): Release[] {
  const releases: Release[] = []
  let current: Release | null = null
  for (const line of markdown.split(/\r?\n/)) {
    if (line.startsWith('## ')) {
      const heading = HEADING.exec(line)
      current = heading ? { version: heading[1], title: (heading[2] ?? '').trim(), items: [] } : null
      if (current) releases.push(current)
    } else if (current) {
      const item = /^[-*] (.+)$/.exec(line)
      if (item) current.items.push(item[1].trim())
    }
  }
  return releases.sort((left, right) => compareVersions(right.version, left.version))
}

export function compareVersions(left: string, right: string): number {
  const a = left.split('.').map(Number)
  const b = right.split('.').map(Number)
  for (let index = 0; index < 3; index += 1) {
    const difference = (a[index] || 0) - (b[index] || 0)
    if (difference) return difference
  }
  return 0
}

/**
 * Decides once at start whether there is news. A fresh installation has nothing
 * to catch up on and only records the version. `since` is null when the last
 * seen version is unknown; then only the newest release is shown.
 */
export function pendingNews(latest: string): { since: string | null } | null {
  if (!latest) return null
  try {
    const seen = localStorage.getItem(SEEN_RELEASE_KEY)
    if (seen) return compareVersions(latest, seen) > 0 ? { since: seen } : null
    if (USED_BEFORE_KEYS.some((key) => localStorage.getItem(key) !== null)) return { since: null }
    localStorage.setItem(SEEN_RELEASE_KEY, latest)
    return null
  } catch {
    // Without storage the notice would return on every start.
    return null
  }
}

export function acknowledgeNews(latest: string) {
  try {
    localStorage.setItem(SEEN_RELEASE_KEY, latest)
  } catch {
    /* The dialog stays closed in this window. */
  }
}
