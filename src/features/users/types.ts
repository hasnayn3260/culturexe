export type PlatformRole = 'client' | 'organisation_owner' | 'superadmin'

export type EmploymentPosition =
  | 'Executive'
  | 'Senior Manager'
  | 'Manager'
  | 'Team Lead'
  | 'Supervisor'
  | 'Senior Employee'
  | 'Employee'
  | 'Intern'
  | 'Contractor'
  | 'Other'

export const USER_STATUS_LABELS = {
  active: 'Active',
  pending: 'Pending verification',
  inactive: 'Inactive',
} as const

export type UserStatus = keyof typeof USER_STATUS_LABELS
export type UserStatusFilter = 'all' | UserStatus
export type SortDirection = 'asc' | 'desc'

export const USER_ONBOARDING_LABELS = {
  access_email_pending: 'Access email pending',
  awaiting_sign_in: 'Awaiting first sign-in',
  password_change_required: 'Password change required',
  access_expired: 'Temporary access expired',
  verified: 'Verified',
  signed_in: 'Signed in',
  unconfirmed: 'Sign-in unconfirmed',
} as const

export type UserOnboardingStatus = keyof typeof USER_ONBOARDING_LABELS

export type OrganisationReference = {
  id: string
  name: string
}

export type ManagerReference = {
  id: string
  fullName: string | null
  email: string | null
}

export const ACCESS_EMAIL_LABELS = {
  none: 'No access email',
  queued: 'Queued',
  sent: 'Sent',
  hard_bounced: 'Hard bounced',
  unavailable: 'Bounce status unavailable',
} as const

export type AccessEmailStatus = keyof typeof ACCESS_EMAIL_LABELS

export type AccessEmailDelivery = {
  status: AccessEmailStatus
  bounce: { messageId: string; email: string; bouncedAt: string; reason: string } | null
}

/**
 * User record returned by the future super-admin API. It combines protected
 * Supabase Auth information with the organisation data stored in
 * `public.profiles`. The browser must never query `auth.users` directly.
 */
export type ManagedUser = {
  id: string
  fullName: string | null

  // Auth email is authoritative. profileEmail remains available so the API can
  // detect and repair mismatches without hiding them from administration tools.
  email: string | null
  authEmail: string | null
  profileEmail: string | null

  phone: string | null
  authPhone: string | null
  profilePhone: string | null

  role: PlatformRole | null
  active: boolean
  organisationId: string | null
  organisation: OrganisationReference | null

  department: string | null
  branch: string | null
  managerId: string | null
  manager: ManagerReference | null
  locationSite: string | null
  jobTitle: string | null
  position: EmploymentPosition | null
  hireDate: string | null
  username: string | null
  mustChangePassword: boolean
  onboardingStatus: UserOnboardingStatus
  accessEmail: AccessEmailDelivery

  providers: string[]
  providerType: string | null
  authCreatedAt: string | null
  emailConfirmedAt: string | null
  profileCreatedAt: string | null
  lastSignInAt: string | null
}

export function getUserStatus(user: Pick<ManagedUser, 'active' | 'onboardingStatus'>): UserStatus {
  if (!user.active) return 'inactive'
  return user.onboardingStatus === 'verified' ? 'active' : 'pending'
}

export function hasNeverSignedIn(user: Pick<ManagedUser, 'lastSignInAt' | 'onboardingStatus'>): boolean {
  return !user.lastSignInAt && user.onboardingStatus !== 'verified'
}

/** Values shared by both the create-user and edit-user dialogs. */
export type UserFormValues = {
  fullName: string
  email: string
  phone: string
  organisationId: string
  department: string
  branch: string
  managerId: string
  locationSite: string
  jobTitle: string
  position: EmploymentPosition | ''
  hireDate: string
  username: string
  role: PlatformRole
  active: boolean
}

export type CreateManagedUserInput = UserFormValues

export type UpdateManagedUserInput = UserFormValues & {
  id: string
}

export type UserFilters = {
  search: string
  organisationId: string
  role: PlatformRole | 'all'
  status: UserStatusFilter
  onboarding: UserOnboardingStatus | 'all' | 'never_signed_in'
  accessEmail: AccessEmailStatus | 'all'
  department: string
  branch: string
}

export type UserSortKey =
  | 'id'
  | 'fullName'
  | 'email'
  | 'phone'
  | 'organisation'
  | 'department'
  | 'branch'
  | 'manager'
  | 'locationSite'
  | 'jobTitle'
  | 'position'
  | 'hireDate'
  | 'username'
  | 'role'
  | 'active'
  | 'verified'
  | 'onboardingStatus'
  | 'accessEmail'
  | 'providers'
  | 'providerType'
  | 'authCreatedAt'
  | 'lastSignInAt'

export type UserTableColumnId = UserSortKey | 'actions'

export type UserSort = {
  key: UserSortKey
  direction: SortDirection
}

export type UserAction = 'activate' | 'deactivate' | 'delete'

export const DEFAULT_USER_FILTERS: UserFilters = {
  search: '',
  organisationId: 'all',
  role: 'all',
  status: 'all',
  onboarding: 'all',
  accessEmail: 'all',
  department: 'all',
  branch: 'all',
}

export const DEFAULT_USER_SORT: UserSort = {
  key: 'fullName',
  direction: 'asc',
}
