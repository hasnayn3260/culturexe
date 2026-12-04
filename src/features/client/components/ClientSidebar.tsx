import ConsultantSidebar, {
  type ConsultantScreen,
} from '@/features/navigation/components/ConsultantSidebar'
import CultureXeMark from '@/features/navigation/components/CultureXeMark'

export type ClientScreen =
  | 'home'
  | 'active-surveys'
  | 'historical-results'
  | 'news-updates'
  | 'my-issues'
  | 'my-feature-requests'
  | 'profile'
  | 'settings'

type ClientSidebarProps = {
  screen: ClientScreen
  onScreenChange: (screen: ClientScreen) => void
  unreadNewsCount?: number
}

export default function ClientSidebar({ screen, onScreenChange, unreadNewsCount = 0 }: ClientSidebarProps) {
  return (
    <ConsultantSidebar
      variant="client"
      screen={screen}
      onScreenChange={(nextScreen: ConsultantScreen) => {
        if (
          nextScreen === 'home' ||
          nextScreen === 'active-surveys' ||
          nextScreen === 'historical-results' ||
          nextScreen === 'news-updates' ||
          nextScreen === 'my-issues' ||
          nextScreen === 'my-feature-requests' ||
          nextScreen === 'profile' ||
          nextScreen === 'settings'
        ) onScreenChange(nextScreen)
      }}
      logo={<span className="fluid-breathe"><CultureXeMark size={38} id="client-sidebar-logo" /></span>}
      navigationBadges={{ 'news-updates': unreadNewsCount }}
    />
  )
}
