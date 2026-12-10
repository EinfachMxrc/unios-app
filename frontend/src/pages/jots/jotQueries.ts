// SPDX-License-Identifier: AGPL-3.0-or-later

import { queryClient } from '@/offlineCache'
import type { Jot } from '@/types'

/** How a quick note is named in messages: its first words. */
const NAME_LENGTH = 60

export const jotName = (jot: Pick<Jot, 'body'>) =>
  jot.body.length > NAME_LENGTH ? `${jot.body.slice(0, NAME_LENGTH).trimEnd()}…` : jot.body

export function invalidateJots() {
  // The base key also matches every paginated/targeted read. The existing
  // offline outbox invalidates this same prefix when its upload completes.
  void queryClient.invalidateQueries({ queryKey: ['api', '/api/jots'] })
}

export function invalidateNoteReads() {
  void queryClient.invalidateQueries({
    predicate: (query) =>
      query.queryKey[0] === 'api' &&
      typeof query.queryKey[1] === 'string' &&
      query.queryKey[1].startsWith('/api/notes'),
  })
}
