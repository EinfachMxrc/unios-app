// SPDX-License-Identifier: AGPL-3.0-or-later
import { Link } from 'react-router-dom'
import { useApi } from '@/api'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/useT'
import { setModule, usePreferences } from '@/preferences'
import { ServerToggleRow } from './ServerToggleRow'
import { SettingGroup, SettingRow } from './SettingsParts'

type Access = { categories: Record<string, boolean>; courses: { allowed: boolean }[] }

export function AgentSection() {
  const { t } = useT('settings')
  const shown = usePreferences().modules.ai
  const state = useApi<{ configured: boolean; enabled: boolean }>('/api/ai/mcp/state')
  const access = useApi<Access>('/api/ai/access')
  const open = (label: string) =>
    shown ? (
      <Button asChild size="sm" variant="outline">
        <Link to="/ai">{label}</Link>
      </Button>
    ) : null
  const enable = shown ? null : (
    <Button size="sm" variant="outline" onClick={() => setModule('ai', true)}>
      {t('agentEnableArea')}
    </Button>
  )
  return (
    <SettingGroup title={t('groupAgent')} hint={shown ? undefined : t('agentHidden')}>
      {state.data?.configured ? (
        // The switch stays even while the area is hidden, so access can always be withdrawn.
        <ServerToggleRow
          id="agent.access"
          path="/api/ai/mcp/state"
          method="PUT"
          messages={{ saving: t('saving'), on: t('agentEnabled'), off: t('agentPaused') }}
          extra={enable}
        />
      ) : (
        <SettingRow id="agent.access">
          {() => (
            <>
              <span className="settings-value">
                {state.data ? t('agentMissing') : state.error ? t('statusUnknown') : t('statusChecking')}
              </span>
              {enable ?? open(t('agentSetUp'))}
            </>
          )}
        </SettingRow>
      )}
      <SettingRow id="agent.sharing">
        {() => (
          <>
            {access.data && (
              <span className="settings-value">
                {t('agentShared', {
                  courses: access.data.courses.filter((course) => course.allowed).length,
                  categories: Object.values(access.data.categories).filter(Boolean).length,
                })}
              </span>
            )}
            {open(t('manage'))}
          </>
        )}
      </SettingRow>
      <SettingRow id="agent.packages">
        {() => open(t('open')) ?? <span className="settings-value">{t('statusDisabled')}</span>}
      </SettingRow>
    </SettingGroup>
  )
}
