// SPDX-License-Identifier: AGPL-3.0-or-later

import { useLayoutEffect, useRef, useState } from 'react'
import { request } from '@/api'
import { Failure, Panel } from '@/components/State'
import { Button } from '@/components/ui/button'
import { extractApiErrorMessage } from '@/hooks/useApiMutation'
import { useT } from '@/i18n/useT'
import { meanLabel, type Dashboard } from './model'

/** "What if": hypothetical grades for open modules, never saved. */
export function ScenarioPanel({ modules }: { modules: Dashboard['modules'] }) {
  const { t } = useT('grades')
  const [hypothetical, setHypothetical] = useState<Record<number, string>>({})
  const [scenario, setScenario] = useState<{ data: Dashboard; signature: string; inputs: string } | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const [failure, setFailure] = useState('')
  const latest = useRef(0)
  const openModules = modules.filter((module) => module.status === 'open' && !module.archived_at)
  const grades = Object.fromEntries(
    Object.entries(hypothetical).filter(
      ([id, value]) => value !== '' && openModules.some((module) => String(module.id) === id),
    ),
  )
  // A forecast only counts for exactly the inputs and module revisions it was computed from.
  const signature = JSON.stringify({ grades, modules })
  const visible = scenario?.signature === signature ? scenario : null
  useLayoutEffect(() => {
    latest.current += 1
    setPending(null)
  }, [signature])

  async function calculate() {
    const requestId = ++latest.current
    const asked = signature
    const inputs = openModules
      .filter((module) => grades[module.id] !== undefined)
      .map((module) => `${module.title}: ${grades[module.id]}`)
      .join(' · ')
    setPending(asked)
    setFailure('')
    try {
      const data = await request<Dashboard>('/api/grades/scenario', {
        method: 'POST',
        body: JSON.stringify({ grades }),
      })
      if (requestId === latest.current) setScenario({ data, signature: asked, inputs })
    } catch (cause) {
      if (requestId === latest.current) setFailure(extractApiErrorMessage(cause))
    } finally {
      if (requestId === latest.current) setPending(null)
    }
  }

  return (
    <Panel title={t('scenarioPanelTitle')}>
      <div className="grades-scenarios">
        <p className="muted-text">{t('scenarioIntro')}</p>
        {failure && <Failure message={failure} />}
        {openModules.map((module) => (
          <label className="grades-scenario" key={module.id}>
            <span>{module.title}</span>
            <input
              type="number"
              min="0"
              max="100"
              step="0.01"
              placeholder={t('hypotheticalGradePlaceholder')}
              value={hypothetical[module.id] ?? ''}
              onChange={(event) => {
                setHypothetical((previous) => ({ ...previous, [module.id]: event.target.value }))
              }}
            />
          </label>
        ))}
        <Button
          variant="outline"
          disabled={!openModules.length || pending === signature}
          onClick={() => void calculate()}
        >
          {pending === signature ? t('calculatingScenarioButton') : t('calculateScenarioButton')}
        </Button>
        {scenario && !visible && <p role="status">{t('scenarioInputsChanged')}</p>}
        {visible?.data.scenario_average && (
          <div className="grades-result" role="status">
            <strong>{t('hypotheticalAverageResult', { average: visible.data.scenario_average })}</strong>
            <span>
              {t('scenarioResultLine', {
                basis: meanLabel(visible.data.scenario_basis ?? 'no_grades', t),
                ects: visible.data.overall.hypothetical_ects,
              })}
            </span>
            <small>{t('scenarioInputsLabel', { values: visible.inputs })}</small>
          </div>
        )}
      </div>
    </Panel>
  )
}
