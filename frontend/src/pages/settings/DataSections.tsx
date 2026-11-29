// SPDX-License-Identifier: AGPL-3.0-or-later
/** Backup of the person's data, and what UniOS is, sends and records. */
import { useApi } from '@/api'
import { BackupPanel } from '@/components/BackupPanel'
import { DataExportPanel } from '@/components/DataExportPanel'
import { FeedbackPanel } from '@/components/FeedbackPanel'
import { Button } from '@/components/ui/button'
import { UsageMetricsPanel } from '@/components/UsageMetricsPanel'
import { useT } from '@/i18n/useT'
import { IntervalRow } from './RuntimeRows'
import { SettingAdvanced, SettingBlock, SettingGroup, SettingRow } from './SettingsParts'

export function BackupSection() {
  return (
    <>
      <SettingGroup layout="stack">
        <SettingBlock id="backup.status">
          <BackupPanel />
        </SettingBlock>
        <SettingBlock id="backup.export">
          <DataExportPanel />
        </SettingBlock>
      </SettingGroup>
      <SettingAdvanced>
        <IntervalRow id="backup.snapshotInterval" field="snapshot_interval_minutes" min={1} />
      </SettingAdvanced>
    </>
  )
}

const SOURCE_URL = 'https://github.com/EinfachMxrc/unios-app'

export function AboutSection() {
  const { t } = useT('settings')
  const { data, error } = useApi<{ app_version: string; schema_version: string | null; os: string }>(
    '/api/feedback/diagnostics',
  )
  return (
    <>
      <SettingGroup title={t('groupApp')}>
        <SettingRow id="about.version">
          {() => (
            <span className="settings-value is-stacked">
              {data ? (
                <>
                  <strong>{t('versionValue', { version: data.app_version })}</strong>
                  <small>{t('versionSchema', { schema: data.schema_version ?? '–', os: data.os })}</small>
                </>
              ) : error ? (
                t('versionUnknown')
              ) : (
                t('statusChecking')
              )}
            </span>
          )}
        </SettingRow>
        <SettingRow id="about.source">
          {() => (
            <Button asChild size="sm" variant="outline">
              <a href={SOURCE_URL} target="_blank" rel="noreferrer">
                {t('sourceOpen')}
              </a>
            </Button>
          )}
        </SettingRow>
      </SettingGroup>
      <SettingGroup title={t('groupFeedback')} layout="stack">
        <SettingBlock id="about.feedback">
          <FeedbackPanel />
        </SettingBlock>
        <SettingBlock id="about.usageMetrics">
          <UsageMetricsPanel />
        </SettingBlock>
      </SettingGroup>
    </>
  )
}
