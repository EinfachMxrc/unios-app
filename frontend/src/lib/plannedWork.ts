// SPDX-License-Identifier: AGPL-3.0-or-later

/** The next accepted item: the soonest upcoming one, else the most recent past one. */
export function nextAccepted<Item extends { status: string }>(
  items: readonly Item[] | null | undefined,
  time: (item: Item) => string,
  now = Date.now(),
): Item | undefined {
  return items
    ?.filter((item) => item.status === 'accepted')
    .sort((a, b) => {
      const first = Date.parse(time(a))
      const second = Date.parse(time(b))
      const firstFuture = first >= now
      if (firstFuture !== second >= now) return firstFuture ? -1 : 1
      return firstFuture ? first - second : second - first
    })[0]
}
