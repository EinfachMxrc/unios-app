// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react'
import { CheckCircle2, CircleAlert, CircleDashed, Info, LoaderCircle, type LucideIcon } from 'lucide-react'
import { SettingBlock, useSettingText } from './SettingsParts'
import type { SettingId } from './catalog'

export type ConnectionTone = 'ok' | 'attention' | 'off' | 'info' | 'checking'
const toneIcons: Record<ConnectionTone, LucideIcon> = {
  ok: CheckCircle2,
  attention: CircleAlert,
  off: CircleDashed,
  info: Info,
  checking: LoaderCircle,
}

/** One connected service: what it is, how it is doing, and the next thing to do. */
export function ConnectionCard({
  id,
  icon: Icon,
  tone,
  status,
  detail,
  actions,
  extra,
}: {
  id: SettingId
  icon: LucideIcon
  tone: ConnectionTone
  status: string
  detail?: string
  actions?: ReactNode
  /** Managing panel shown below the card; it takes the full width. */
  extra?: ReactNode
}) {
  const { title, help } = useSettingText(id)
  const StatusIcon = toneIcons[tone]
  return (
    <SettingBlock id={id} wide={Boolean(extra)}>
      <article className="connection-card" data-tone={tone} aria-labelledby={`${id}-title`}>
        <header>
          <span className="connection-symbol" aria-hidden="true">
            <Icon size={18} strokeWidth={1.8} />
          </span>
          <div>
            <h4 id={`${id}-title`}>{title}</h4>
            <p className="connection-status">
              <StatusIcon size={14} aria-hidden="true" /> {status}
            </p>
          </div>
        </header>
        <p className="connection-help">{help}</p>
        {detail && <p className="connection-detail">{detail}</p>}
        {actions && <div className="connection-actions">{actions}</div>}
      </article>
      {extra && <div className="connection-extra">{extra}</div>}
    </SettingBlock>
  )
}
