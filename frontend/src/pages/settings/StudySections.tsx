// SPDX-License-Identifier: AGPL-3.0-or-later
/** Settings around writing and studying. */
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useApi } from '@/api'
import { ActionFeedback } from '@/components/ActionFeedback'
import { clearStudyQuickAccess, countStudyFavorites, useStudyQuickAccess } from '@/components/editor/studyQuickAccess'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/useT'
import { noteTextSizes, setEditorPreferences, useEditorPreferences } from '@/lib/editorPreferences'
import { Select, SettingGroup, SettingRow, Switch } from './SettingsParts'

export function EditorSection() {
  const { t } = useT('settings')
  const preferences = useEditorPreferences()
  const { preferences: quickAccess } = useStudyQuickAccess()
  const [cleared, setCleared] = useState(false)
  const favorites = countStudyFavorites(quickAccess)
  const used = favorites + quickAccess.templates.recent.length + quickAccess.tools.recent.length
  const sizeLabels = {
    small: t('textSmall'),
    normal: t('textNormal'),
    large: t('textLarge'),
    xlarge: t('textXlarge'),
  }
  return (
    <SettingGroup title={t('groupWriting')}>
      <SettingRow id="editor.textSize">
        {(control) => (
          <Select
            {...control}
            value={preferences.textSize}
            onChange={(textSize) => setEditorPreferences({ textSize })}
            options={noteTextSizes.map((value) => ({ value, label: sizeLabels[value] }))}
          />
        )}
      </SettingRow>
      <SettingRow id="editor.spellcheck">
        {(control) => (
          <Switch
            {...control}
            checked={preferences.spellcheck}
            onChange={(spellcheck) => setEditorPreferences({ spellcheck })}
          />
        )}
      </SettingRow>
      <SettingRow
        id="editor.quickAccess"
        status={cleared ? <ActionFeedback tone="success" message={t('quickAccessCleared')} /> : null}
      >
        {(control) => (
          <>
            <span className="settings-value">{t('quickAccessCount', { count: favorites })}</span>
            <Button
              {...control}
              aria-label={`${control['aria-label']}: ${t('quickAccessReset')}`}
              size="sm"
              variant="outline"
              disabled={!used}
              onClick={() => {
                clearStudyQuickAccess()
                setCleared(true)
              }}
            >
              {t('quickAccessReset')}
            </Button>
          </>
        )}
      </SettingRow>
    </SettingGroup>
  )
}

export function LearningSection() {
  const { t } = useT('settings')
  const { data } = useApi<{ due: number; cards: number }>('/api/anki/study/status')
  const links = [
    { id: 'learning.decks', to: '/study', label: t('studyOpen') },
    { id: 'learning.exercises', to: '/exercises', label: t('exercisesOpen') },
    { id: 'learning.analytics', to: '/analytics', label: t('analyticsOpen') },
  ] as const
  return (
    <SettingGroup title={t('groupStudy')}>
      {links.map((link) => (
        <SettingRow key={link.id} id={link.id}>
          {() => (
            <>
              {link.id === 'learning.decks' && data && (
                <span className="settings-value">{t('studyDue', { due: data.due, cards: data.cards })}</span>
              )}
              <Button asChild size="sm" variant="outline">
                <Link to={link.to}>{link.label}</Link>
              </Button>
            </>
          )}
        </SettingRow>
      ))}
    </SettingGroup>
  )
}
