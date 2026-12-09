import { useState, type ReactNode } from 'react'
import {
  BarChart3,
  Blocks,
  Bug,
  Building2,
  ChevronUp,
  ChevronsUpDown,
  ClipboardList,
  FileStack,
  Files,
  LayoutDashboard,
  Lightbulb,
  ListChecks,
  LogOut,
  MonitorUp,
  Newspaper,
  Settings,
  SlidersHorizontal,
  UserRound,
  UsersRound,
} from 'lucide-react'

import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar'
import { useAuth } from '@/hooks/useAuth'

export type ConsultantScreen =
  | 'home'
  | 'active-surveys'
  | 'historical-results'
  | 'dashboard'
  | 'survey'
  | 'survey-templates'
  | 'analytics'
  | 'organisations'
  | 'clients'
  | 'control-lists'
  | 'news-updates'
  | 'my-issues'
  | 'issues'
  | 'my-feature-requests'
  | 'feature-requests'
  | 'owner-overview'
  | 'owner-people'
  | 'owner-assessments'
  | 'owner-analytics'
  | 'profile'
  | 'settings'

type ConsultantSidebarProps = {
  screen: ConsultantScreen
  onScreenChange: (screen: ConsultantScreen) => void
  logo: ReactNode
  variant?: 'consultant' | 'client' | 'organisation-owner'
  navigationBadges?: Record<string, number>
  clientPreviewOrganisationId?: string | null
}

type ConsultantAuth = {
  profile: {
    full_name?: string | null
    email?: string | null
  } | null
  role: string | null
  signOut: () => Promise<void>
}

const NAVIGATION_GROUPS = [
  {
    key: 'consultant-dashboard',
    label: 'Consultant Dashboard',
    icon: Blocks,
    items: [
      { key: 'home', label: 'Home', icon: LayoutDashboard },
      { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    ],
  },
  {
    key: 'survey-management',
    label: 'Survey Management',
    icon: Files,
    items: [
      { key: 'survey', label: 'Surveys', icon: ClipboardList },
      { key: 'survey-templates', label: 'Survey Templates', icon: FileStack },
      { key: 'analytics', label: 'Analytics', icon: BarChart3 },
    ],
  },
  {
    key: 'client-content',
    label: 'Client Portal Content',
    icon: Newspaper,
    items: [
      { key: 'news-updates', label: 'News & Updates', icon: Newspaper },
      {
        key: 'client-portal-preview',
        label: 'Client Portal Preview',
        icon: MonitorUp,
        href: '/client?preview=1',
      },
    ],
  },
  {
    key: 'configuration',
    label: 'Configuration',
    icon: SlidersHorizontal,
    items: [
      { key: 'organisations', label: 'Organisations', icon: Building2 },
      { key: 'clients', label: 'Clients', icon: UsersRound },
      { key: 'control-lists', label: 'Control lists', icon: ListChecks },
    ],
  },
  {
    key: 'support',
    label: 'Support',
    icon: Bug,
    items: [
      { key: 'my-issues', label: 'My Issues', icon: UserRound },
      { key: 'my-feature-requests', label: 'My Suggestions', icon: Lightbulb },
      { key: 'issues', label: 'Reported Issues', icon: Bug },
      { key: 'feature-requests', label: 'Feature Suggestions', icon: Lightbulb },
    ],
  },
] as const

const CLIENT_NAVIGATION_GROUPS = [
  {
    key: 'client-portal',
    label: 'Client Portal',
    icon: Blocks,
    items: [
      { key: 'home', label: 'Home', icon: LayoutDashboard },
    ],
  },
  {
    key: 'client-assessments',
    label: 'Assessments',
    icon: ClipboardList,
    items: [
      { key: 'active-surveys', label: 'Active Surveys', icon: ClipboardList },
      { key: 'historical-results', label: 'Historical Results', icon: BarChart3 },
    ],
  },
  {
    key: 'client-communications',
    label: 'Communications',
    icon: Newspaper,
    items: [
      { key: 'news-updates', label: 'News & Updates', icon: Newspaper },
    ],
  },
  {
    key: 'client-support',
    label: 'Support',
    icon: Bug,
    items: [
      { key: 'my-issues', label: 'My Issues', icon: Bug },
      { key: 'my-feature-requests', label: 'My Suggestions', icon: Lightbulb },
    ],
  },
] as const

const ORGANISATION_OWNER_NAVIGATION_GROUPS = [
  {
    key: 'organisation-portal',
    label: 'Organisation Portal',
    icon: Blocks,
    items: [
      { key: 'owner-overview', label: 'Home', icon: LayoutDashboard },
    ],
  },
  {
    key: 'organisation-management',
    label: 'Organisation Management',
    icon: Building2,
    items: [
      { key: 'owner-people', label: 'People', icon: UsersRound },
      { key: 'owner-assessments', label: 'Assessments', icon: ClipboardList },
      { key: 'owner-analytics', label: 'Analytics', icon: BarChart3 },
    ],
  },
  {
    key: 'owner-communications',
    label: 'Communications',
    icon: Newspaper,
    items: [
      { key: 'news-updates', label: 'News & Updates', icon: Newspaper },
    ],
  },
  {
    key: 'owner-support',
    label: 'Support',
    icon: Bug,
    items: [
      { key: 'my-issues', label: 'My Issues', icon: Bug },
      { key: 'my-feature-requests', label: 'My Suggestions', icon: Lightbulb },
    ],
  },
] as const

const ROLE_LABELS: Record<string, string> = {
  superadmin: 'Super Admin',
  super_admin: 'Super Admin',
  consultant: 'Consultant',
  client: 'Client',
  employee: 'Employee',
  organisation_owner: 'Organisation Owner',
}

function getInitials(fullName?: string | null): string {
  if (!fullName) return '?'

  return fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
}

export default function ConsultantSidebar({
  screen,
  onScreenChange,
  logo,
  variant = 'consultant',
  navigationBadges = {},
  clientPreviewOrganisationId = null,
}: ConsultantSidebarProps) {
  const { isMobile, state } = useSidebar()
  const auth = useAuth() as unknown as ConsultantAuth
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    'consultant-dashboard': true,
    'survey-management': true,
    'client-content': true,
    configuration: true,
    support: true,
    'client-portal': true,
    'client-assessments': true,
    'client-communications': true,
    'client-support': true,
    'organisation-portal': true,
    'organisation-management': true,
    'owner-support': true,
  })

  const fullName = auth.profile?.full_name || 'CultureXe User'
  const email = auth.profile?.email || ''
  const roleLabel = auth.role ? ROLE_LABELS[auth.role] || auth.role : ''
  const isSuperAdmin = auth.role === 'superadmin' || auth.role === 'super_admin'
  const isCollapsed = state === 'collapsed' && !isMobile
  const navigationGroups = variant === 'client'
    ? CLIENT_NAVIGATION_GROUPS
    : variant === 'organisation-owner'
      ? ORGANISATION_OWNER_NAVIGATION_GROUPS
      : NAVIGATION_GROUPS
  const clientPreviewHref = clientPreviewOrganisationId
    ? `/client?preview=1&organisationId=${encodeURIComponent(clientPreviewOrganisationId)}`
    : '/client?preview=1'

  return (
    <>
      <Sidebar collapsible="icon" className="border-r-0">
        <SidebarHeader className="border-b border-white/10 p-0">
          <div
            className={`flex items-center ${
              isCollapsed
                ? 'h-16 justify-center px-0'
                : 'h-[108px] gap-3 px-5'
            }`}
          >
            <div className="shrink-0">{logo}</div>
            {!isCollapsed && (
              <div className="min-w-0">
                <div className="text-[18px] leading-none font-extrabold tracking-[-0.3px] text-white">
                  Culture<span className="text-[#1BBFB0]">Xe</span>
                </div>
                <div className="mt-2 text-[9px] leading-[1.55] tracking-[2.5px] text-white/35 uppercase">
                  by Africa International Advisors
                </div>
              </div>
            )}
          </div>
        </SidebarHeader>

        <SidebarContent
          className={isCollapsed
            ? 'w-(--sidebar-width-icon)! min-w-(--sidebar-width-icon)! max-w-(--sidebar-width-icon)! gap-1 py-3'
            : 'w-(--sidebar-width)! min-w-(--sidebar-width)! max-w-(--sidebar-width)! gap-1 py-4'}
        >
          {navigationGroups.filter(
            (group) => variant !== 'consultant' || group.key !== 'configuration' || isSuperAdmin,
          ).map((group) => {
            const groupOpen = openGroups[group.key] !== false
            const GroupIcon = group.icon

            return (
              <SidebarGroup
                key={group.key}
                className={isCollapsed
                  ? 'w-(--sidebar-width-icon)! min-w-(--sidebar-width-icon)! max-w-(--sidebar-width-icon)! px-2 py-1'
                  : 'w-(--sidebar-width)! min-w-(--sidebar-width)! max-w-(--sidebar-width)! px-2 py-1.5'}
              >
                {!isCollapsed && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenGroups((current) => ({
                        ...current,
                        [group.key]: !groupOpen,
                      }))
                    }}
                    aria-expanded={groupOpen}
                    className="flex h-9 w-full items-center gap-2 rounded-[8px] px-2 text-left text-[12.5px] font-semibold text-white/80 transition-colors hover:bg-white/[0.05] hover:text-white"
                  >
                    <GroupIcon className="size-[17px] shrink-0 text-white/75" />
                    <span className="min-w-0 flex-1 truncate">{group.label}</span>
                    <ChevronUp
                      className={`size-4 shrink-0 text-white/60 transition-transform ${
                        groupOpen ? '' : 'rotate-180'
                      }`}
                    />
                  </button>
                )}

                <SidebarGroupContent
                  className={`${isCollapsed || groupOpen ? 'block' : 'hidden'} w-full!`}
                >
                  <div
                    className={
                      isCollapsed
                        ? 'm-0 border-0 p-0'
                        : 'mt-1 ml-[17px] border-l border-white/45 pl-3'
                    }
                  >
                    <SidebarMenu className="w-full! gap-1.5">
                      {group.items
                        .filter((item) =>
                          variant !== 'consultant' || item.key !== 'survey-templates' || isSuperAdmin)
                        .map((item) => {
                          const isExternalLink = 'href' in item

                          return (
                          <SidebarMenuItem key={item.key} className="w-full!">
                            <SidebarMenuButton
                              type="button"
                              size="lg"
                              tooltip={item.label}
                              isActive={!isExternalLink && screen === item.key}
                              onClick={() => {
                                if (isExternalLink) {
                                  window.open(
                                    clientPreviewHref,
                                    '_blank',
                                    'noopener,noreferrer',
                                  )
                                  return
                                }

                                onScreenChange(item.key)
                              }}
                              className={`${
                                isCollapsed
                                  ? 'mx-auto size-10! justify-center p-0!'
                                  : 'h-10 w-full! px-3'
                              } rounded-[9px] text-[13.5px] font-medium text-white/65 hover:bg-white/[0.07] hover:text-white data-active:bg-[#16B8C1] data-active:font-semibold data-active:text-white [&_svg]:text-white/65 data-active:[&_svg]:text-white`}
                            >
                              <item.icon />
                              {!isCollapsed && <span className="min-w-0 flex-1 truncate">{item.label}</span>}
                              {(navigationBadges[item.key] || 0) > 0 && (
                                <span className={isCollapsed
                                  ? 'absolute top-1 right-1 size-2 rounded-full bg-[#FF8B73]'
                                  : 'ml-auto min-w-5 rounded-full bg-[#FF8B73] px-1.5 text-center text-[10px] leading-5 font-extrabold text-white'}>
                                  {isCollapsed ? '' : Math.min(navigationBadges[item.key] || 0, 99)}
                                </span>
                              )}
                            </SidebarMenuButton>
                          </SidebarMenuItem>
                          )
                        })}
                    </SidebarMenu>
                  </div>
                </SidebarGroupContent>
              </SidebarGroup>
            )
          })}
        </SidebarContent>

        <SidebarFooter
          className={`border-t border-white/10 ${isCollapsed ? 'p-2' : 'p-2.5'}`}
        >
          <SidebarMenu>
            <SidebarMenuItem>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <SidebarMenuButton
                      size="lg"
                      className={`${
                        isCollapsed
                          ? 'mx-auto size-10! min-h-10 justify-center p-0!'
                          : 'h-auto min-h-14 px-2.5 py-2'
                      } rounded-[10px] text-white hover:bg-white/[0.07] hover:text-white data-open:bg-white/[0.07] data-open:text-white`}
                    >
                      <Avatar size="lg" className="ring-0 after:border-white/10">
                        <AvatarFallback className="bg-gradient-to-br from-[#1BBFB0] to-[#3A8FC4] text-xs font-extrabold text-white">
                          {getInitials(fullName)}
                        </AvatarFallback>
                      </Avatar>
                      {!isCollapsed && (
                        <>
                          <div className="min-w-0 flex-1 text-left">
                            <div className="truncate text-[12.5px] font-semibold text-white">
                              {fullName}
                            </div>
                            <div className="mt-0.5 truncate text-[10.5px] text-white/40">
                              {roleLabel}
                            </div>
                          </div>
                          <ChevronsUpDown className="ml-auto text-white/40" />
                        </>
                      )}
                    </SidebarMenuButton>
                  }
                />

                <DropdownMenuContent
                  side={isMobile ? 'bottom' : 'right'}
                  align="end"
                  sideOffset={8}
                  className="w-64 rounded-xl bg-white p-1.5 text-[#0D1F3C] shadow-[0_12px_40px_rgba(13,31,60,0.18)] ring-[#E2E8F0]"
                >
                  <DropdownMenuGroup>
                    <DropdownMenuLabel className="px-2 py-2 font-normal">
                      <div className="flex items-center gap-2.5">
                        <Avatar size="lg" className="after:border-[#E2E8F0]">
                          <AvatarFallback className="bg-gradient-to-br from-[#1BBFB0] to-[#3A8FC4] text-xs font-extrabold text-white">
                            {getInitials(fullName)}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <div className="truncate text-[13px] font-semibold text-[#0D1F3C]">
                            {fullName}
                          </div>
                          <div className="truncate text-[11px] text-[#8A9BB0]">{email}</div>
                        </div>
                      </div>
                    </DropdownMenuLabel>
                  </DropdownMenuGroup>

                  <DropdownMenuSeparator className="bg-[#E2E8F0]" />

                  <DropdownMenuGroup>
                    <DropdownMenuItem
                      onClick={() => onScreenChange('profile')}
                      className="gap-2 rounded-lg px-2 py-2 text-[13px] focus:bg-[#F7F9FC] focus:text-[#0D1F3C]"
                    >
                      <UserRound className="text-[#4A6380]" />
                      My Profile
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => onScreenChange('settings')}
                      className="gap-2 rounded-lg px-2 py-2 text-[13px] focus:bg-[#F7F9FC] focus:text-[#0D1F3C]"
                    >
                      <Settings className="text-[#4A6380]" />
                      Settings
                    </DropdownMenuItem>
                  </DropdownMenuGroup>

                  <DropdownMenuSeparator className="bg-[#E2E8F0]" />

                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => void auth.signOut()}
                    className="gap-2 rounded-lg px-2 py-2 text-[13px]"
                  >
                    <LogOut />
                    Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>

        <SidebarRail />
      </Sidebar>

    </>
  )
}
