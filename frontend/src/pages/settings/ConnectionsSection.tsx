// SPDX-License-Identifier: AGPL-3.0-or-later
/** Every outside connection as a card with its state, then the technology behind it. */
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, FolderGit2, GraduationCap, Landmark, Mail, Smartphone } from 'lucide-react'
import { localDate, useApi } from '@/api'
import { CalendarSubscriptionPanel, DevicesPanel } from '@/components/DevicesPanel'
import { MoodleRefresh } from '@/components/MoodleRefresh'
import { ClientSettings, useClientState } from '@/components/ServerConnection'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/useT'
import { usePreferences } from '@/preferences'
import type { DeviceView, SystemResponse } from '@/types'
import { AreaAction } from './AreaAction'
import { ConnectionCard, type ConnectionTone } from './ConnectionCard'
import { AutoTakeoverRow, IntervalRow } from './RuntimeRows'
import { ServerToggleRow } from './ServerToggleRow'
import { SettingAdvanced, SettingBlock, SettingGroup, SettingRow } from './SettingsParts'

type Capability = { key: string; status: 'ready' | 'attention' | 'disabled' | 'unavailable' }
type MailState = { connected: boolean; last_success_at: string | null; last_error: string }

/** What to show while a status is loading or cannot be read. */
function usePending() {
  const { t } = useT('settings')
  return (error: string | null): { tone: ConnectionTone; status: string } =>
    error ? { tone: 'attention', status: t('statusUnknown') } : { tone: 'checking', status: t('statusChecking') }
}

function MoodleCard() {
  const { t } = useT('settings')
  const pending = usePending()
  const system = useApi<SystemResponse>('/api/system')
  const setup = useApi<{ moodle_available: boolean }>('/api/setup/status')
  const data = system.data
  const unavailable = setup.data?.moodle_available === false
  const health = data?.health.find((item) => item.connector === 'moodle')
  const failing = health ? !['ok', 'success', 'running'].includes(health.status) : false
  const state = unavailable
    ? { tone: 'off' as const, status: t('statusDisabled'), detail: t('moodleDisabled') }
    : !data
      ? { ...pending(system.error), detail: undefined }
      : !data.moodle_configured
        ? { tone: 'off' as const, status: t('statusOff'), detail: t('moodleSetUpHint') }
        : {
            tone: failing ? ('attention' as const) : ('ok' as const),
            status: failing ? t('statusAttention') : t('statusConnected'),
            detail: health?.last_success_at
              ? t('moodleLastSync', { date: localDate(health.last_success_at) })
              : t('moodleNeverSynced'),
          }
  return (
    <ConnectionCard
      id="connections.moodle"
      icon={GraduationCap}
      {...state}
      actions={
        !unavailable &&
        data && (
          <>
            {data.moodle_configured && <MoodleRefresh />}
            <Button asChild size="sm" variant={data.moodle_configured ? 'ghost' : 'default'}>
              <Link to="/setup">{data.moodle_configured ? t('manage') : t('moodleSetUp')}</Link>
            </Button>
          </>
        )
      }
    />
  )
}

function PortalsCard({ capabilities, error }: { capabilities: Capability[] | null; error: string | null }) {
  const { t } = useT('settings')
  const pending = usePending()
  const portals = capabilities?.filter((item) => item.key === 'primuss' || item.key === 'mycampus') ?? []
  const connected = portals.filter((item) => item.status === 'ready').length
  const attention = portals.some((item) => item.status === 'attention')
  const state = !capabilities
    ? pending(error)
    : attention
      ? { tone: 'attention' as const, status: t('statusAttention') }
      : connected
        ? { tone: 'ok' as const, status: t('statusConnected') }
        : { tone: 'off' as const, status: t('statusOff') }
  return (
    <ConnectionCard
      id="connections.portals"
      icon={Landmark}
      {...state}
      detail={capabilities ? t('portalsDetail', { connected }) : undefined}
      actions={
        <Button asChild size="sm" variant="outline">
          <Link to="/setup">{connected ? t('manage') : t('portalsSetUp')}</Link>
        </Button>
      }
    />
  )
}

function MailCard() {
  const { t } = useT('settings')
  const pending = usePending()
  const preferences = usePreferences()
  const { data, error } = useApi<MailState>('/api/mail/connection')
  const forwarding = useApi<MailState>('/api/mail/forwarding')
  const sources = [data, forwarding.data].filter((item): item is MailState => Boolean(item?.connected))
  const lastRead = sources
    .map((item) => item.last_success_at)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1)
  const state = !data
    ? pending(error)
    : sources.some((item) => item.last_error)
      ? { tone: 'attention' as const, status: t('statusAttention') }
      : sources.length
        ? { tone: 'ok' as const, status: t('statusConnected') }
        : { tone: 'off' as const, status: t('statusOff') }
  return (
    <ConnectionCard
      id="connections.mail"
      icon={Mail}
      {...state}
      detail={
        !preferences.modules.mail
          ? t('mailHidden')
          : lastRead
            ? t('mailLastSync', { date: localDate(lastRead) })
            : data && !sources.length
              ? t('mailNotConnected')
              : undefined
      }
      actions={<AreaAction module="mail" to="/mail" label={t('mailOpen')} enableLabel={t('mailEnable')} />}
    />
  )
}

function CalendarFeedCard() {
  const { t } = useT('settings')
  const [open, setOpen] = useState(false)
  return (
    <ConnectionCard
      id="connections.calendarFeed"
      icon={CalendarDays}
      tone="info"
      status={t('statusAvailable')}
      detail={t('feedDetail')}
      actions={
        <Button size="sm" variant="outline" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          {open ? t('hideDetails') : t('feedShow')}
        </Button>
      }
      // The private link is only requested once somebody asks to see it.
      extra={open && <CalendarSubscriptionPanel />}
    />
  )
}

function DevicesCard() {
  const { t } = useT('settings')
  const pending = usePending()
  const { data, error } = useApi<DeviceView[]>('/api/session/devices')
  const [open, setOpen] = useState(false)
  const state = !data
    ? pending(error)
    : data.length
      ? { tone: 'ok' as const, status: t('devicesCount', { count: data.length }) }
      : { tone: 'off' as const, status: t('devicesNone') }
  return (
    <ConnectionCard
      id="connections.devices"
      icon={Smartphone}
      {...state}
      actions={
        <Button size="sm" variant="outline" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          {open ? t('hideDetails') : t('devicesManage')}
        </Button>
      }
      extra={open && <DevicesPanel />}
    />
  )
}

function GithubCard({ capabilities, error }: { capabilities: Capability[] | null; error: string | null }) {
  const { t } = useT('settings')
  const pending = usePending()
  const preferences = usePreferences()
  const github = capabilities?.find((item) => item.key === 'github')
  const state = !capabilities
    ? pending(error)
    : github && github.status !== 'disabled'
      ? {
          tone: github.status === 'ready' ? ('ok' as const) : ('attention' as const),
          status: github.status === 'ready' ? t('statusConnected') : t('statusAttention'),
        }
      : { tone: 'off' as const, status: t('statusOff') }
  return (
    <ConnectionCard
      id="connections.github"
      icon={FolderGit2}
      {...state}
      detail={!preferences.modules.projects ? t('projectsHidden') : t('githubSetUp')}
      actions={
        <AreaAction module="projects" to="/projects" label={t('githubOpen')} enableLabel={t('projectsEnable')} />
      }
    />
  )
}

export function ConnectionsSection() {
  const { t } = useT('settings')
  const client = useClientState().data?.mode === 'client'
  const capabilities = useApi<Capability[]>('/api/capabilities')
  return (
    <>
      <SettingGroup title={t('groupServices')} layout="cards">
        {client && (
          <SettingBlock id="connections.server" wide>
            <ClientSettings />
          </SettingBlock>
        )}
        <MoodleCard />
        <PortalsCard capabilities={capabilities.data} error={capabilities.error} />
        <MailCard />
        <CalendarFeedCard />
        {/* A paired client manages devices inside its server panel above. */}
        {!client && <DevicesCard />}
        <GithubCard capabilities={capabilities.data} error={capabilities.error} />
      </SettingGroup>
      <SettingAdvanced>
        <IntervalRow id="connections.syncInterval" field="sync_interval_minutes" min={5} />
        <AutoTakeoverRow />
        <ServerToggleRow
          id="connections.submissions"
          path="/api/submissions/control"
          method="PUT"
          messages={{
            saving: t('submissionControlSavingStatus'),
            on: t('submissionControlOn'),
            off: t('submissionControlOff'),
          }}
        />
        <SettingRow id="connections.system">
          {() => (
            <Button asChild size="sm" variant="outline">
              <Link to="/system">{t('systemOpen')}</Link>
            </Button>
          )}
        </SettingRow>
      </SettingAdvanced>
    </>
  )
}
