import ConsultantSidebar, {
  type ConsultantScreen,
} from '@/features/navigation/components/ConsultantSidebar'
import CultureXeMark from '@/features/navigation/components/CultureXeMark'

import type { OrganisationOwnerScreen } from '../types'

type Props = {
  screen: OrganisationOwnerScreen
  onScreenChange: (screen: OrganisationOwnerScreen) => void
}

const OWNER_SCREENS = new Set<ConsultantScreen>([
  'owner-overview',
  'owner-people',
  'owner-assessments',
  'owner-analytics',
  'news-updates',
  'my-issues',
  'my-feature-requests',
  'profile',
  'settings',
])

export default function OrganisationOwnerSidebar({ screen, onScreenChange }: Props) {
  return (
    <ConsultantSidebar
      variant="organisation-owner"
      screen={screen}
      onScreenChange={(nextScreen) => {
        if (OWNER_SCREENS.has(nextScreen)) {
          onScreenChange(nextScreen as OrganisationOwnerScreen)
        }
      }}
      logo={(
        <span className="fluid-breathe">
          <CultureXeMark size={38} id="organisation-owner-sidebar-logo" />
        </span>
      )}
    />
  )
}
