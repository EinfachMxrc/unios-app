// SPDX-License-Identifier: AGPL-3.0-or-later
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { setModule, usePreferences, type ModuleKey } from '@/preferences'

/** Opens an area, or offers to show it first when it is switched off. */
export function AreaAction({
  module,
  to,
  label,
  enableLabel,
}: {
  module: ModuleKey
  to: string
  label: string
  enableLabel: string
}) {
  const preferences = usePreferences()
  return preferences.modules[module] ? (
    <Button asChild size="sm" variant="outline">
      <Link to={to}>{label}</Link>
    </Button>
  ) : (
    <Button size="sm" variant="outline" onClick={() => setModule(module, true)}>
      {enableLabel}
    </Button>
  )
}
