// SPDX-License-Identifier: AGPL-3.0-or-later

import { useT } from '@/i18n/useT'

/** The portal's registration state in words; anything unknown stays "unclear". */
export function useRegistrationName() {
  const { t } = useT('exams')
  return (status: string) =>
    status === 'registered' ? t('registered') : status === 'unregistered' ? t('unregistered') : t('unclear')
}
