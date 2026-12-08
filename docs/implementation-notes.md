# Implementation notes

## Preserve existing functionality

- Adding a function, page, filter, navigation option, or control does not authorise replacing or removing an existing function.
- Extend the current workflow by default. Preserve existing behaviour and controls unless the requested change is incompatible with them.
- If a replacement or removal appears necessary, explain the conflict and obtain explicit approval before making that change.
- Example: adding an Active Surveys page or client navigation must not remove or replace the existing survey-list selector/dropdown. Both functions should remain available unless the user explicitly requests otherwise.

## Product scope exclusions

- Do not build CXW-25, Project Planning & Strategy Management, in CultureXe.
- Project planning and strategy management belong with StratXe and will be handled there later. Implementing the same capability independently in CultureXe would duplicate product functionality and development effort.
- Treat CXW-25 as out of scope when planning or recommending the next CultureXe work item unless the user explicitly reverses this decision.
- Defer CXW-4, the CultureXe chatbot, until the StratXe chatbot has been completed. The StratXe implementation should establish the reusable behaviour and boundaries before CultureXe receives its version.
- Do not recommend or start CXW-4 as current CultureXe work unless the user explicitly brings it forward after the StratXe chatbot is complete.

## CXW-29 super-admin impersonation — 3 December 2026

- Added a Users and profiles action that lets an active super admin start a
  temporary session as an active, verified, non-super-admin user.
- Impersonation switches into a real Supabase target-user session. Existing
  RLS, organisation scoping, assigned-survey visibility and client navigation
  therefore remain authoritative; no parallel browser-side permission model
  was introduced.
- Impersonation opens in a separate named browser tab. That tab uses isolated
  session storage, while the original administrator tab remains on the normal
  administrator session. No administrator token is transferred to the
  impersonation tab. A persistent banner identifies the impersonated account,
  shows the remaining time and provides Return to admin.
- Sessions last no more than 60 minutes. Returning, signing out, server-side
  invalidation or reaching the exact expiry closes the impersonation tab. The
  client also checks server validity every minute and closes the tab if the
  origin loses active super-admin access or the target becomes inactive or
  privileged.
- Added a service-role-only, RLS-protected audit ledger recording the origin,
  target, start, expiry, end and end reason. Starting a new session supersedes
  an unfinished session from the same administrator.
- Existing login, profile, user-edit, activation, deletion and client portal
  functions were preserved.

## Backlog sequencing

- Defer CXW-17, AI-Powered Analysis, until the end of the current CultureXe
  backlog. Do not recommend or start it as the next task unless the user
  explicitly brings it forward again.

## CXW-24 checkpoint — 27 November 2026

Work completed before the temporary deviation:

- Restored and preserved the client survey selector in the top bar.
- Added survey classification: Culture, Pulse, 360 and Other.
- Added the Full culture model flag. Only full-model Culture assessments may contribute to the overall culture score.
- Added all-survey consultant dashboard portfolio totals without removing the established engagement metrics.
- Fixed duplicate Supabase realtime channel topics in `useSurveys`; every mounted subscription now has a unique topic.
- Enforced assignment-only client survey visibility. Organisation membership alone does not grant access.
- Removed automatic survey enrolment from the new-user trigger.
- Prevented clients from creating their own respondent assignments.
- Replaced broad anonymous survey access with invitation/open-token-scoped functions.
- Added the client Active Surveys page and sidebar item without removing Home, Profile or the top-bar selector.
- Confirmed invitation and reminder delivery still runs through authorised server endpoints/service-role clients. All invitation and reminder policy tests pass.
- Implemented the client Culture Score and historical comparison block. It uses only assigned, closed, full-model Culture assessments and returns aggregate results only.

Database migration and validation state:

1. `20261127130000_classify_surveys.sql` — applied; validator passed.
2. `20261127140000_enforce_assigned_survey_visibility.sql` — applied; reported checks passed.
3. `20261127141000_prevent_client_self_assignment.sql` — applied; validator passed.
4. `20261127142000_client_culture_score_history.sql` — applied. All checks passed except the retained explicit anonymous execute privilege.
5. `20261127143000_revoke_anonymous_culture_history.sql` — applied; the focused anonymous-access validator passed.

Current verification state:

- TypeScript passes.
- Production build passes.
- All 32 existing automated tests pass.
- No packages were installed.

Resume point:

1. Verify the Culture Score block with a client assigned to a closed survey marked Culture + Full culture model.
2. Continue CXW-24 with the client News and Updates task.

## Error normalization deviation — 27 November 2026

- Added one shared error catalogue for database, API, authentication, email,
  file, network, validation and unknown failures.
- API errors retain their existing fields and now also return a safe `message`,
  stable `code` and unique support `reference`.
- Failed bulk-import rows receive their own code and reference.
- Technical details are logged against the reference but suppressed from the UI.
- Error toasts show the safe message, code and reference. Unhandled browser errors,
  rejected promises and the application error boundary use the same path.
- Existing invite, reminder, survey, user, organisation, template, file and export
  workflows were preserved; only their error presentation was normalized.
- Added stable `CX004`, `CX005` and `CX006` database exceptions to the current
  respondent submission function without changing its timing or access behavior.
- Migration `20261127144000_normalise_submit_error_codes.sql` was applied. All six
  validator checks passed with `issue_count = 0`, including access, fixed search
  path, stable codes and preservation of submission timing.
- TypeScript, the production build and all 43 automated tests pass.

## CXW-24 client News & Updates — 30 November 2026

- Added the three non-clickable client dashboard summaries: active surveys,
  latest eligible culture score, and unread news updates.
- Added a client News & Updates sidebar tab with an unread badge.
- Client announcements are ordered newest first, remain available after reading,
  open into a full announcement view, and are marked read per user.
- Added consultant/admin News & Updates management without changing the existing
  survey, organisation, client, profile, settings or selector workflows.
- Staff can create, edit, publish, unpublish and delete updates and target one or
  multiple active organisations.
- Added migration `20261130090000_client_news_updates.sql` with organisation-scoped
  RLS, per-user read receipts, atomic staff saves, fixed search paths and no
  anonymous access.
- Migration `20261130090000_client_news_updates.sql` was applied. Its table,
  constraint, RLS, policy and access checks passed; the secured-function check
  identified that the live database had received the migration before those
  functions were added.
- Follow-up `20261130091000_secure_news_functions.sql` was applied. All five
  checks in `validate_secure_news_functions.sql` passed with `issue_count = 0`,
  covering function existence, fixed search paths, security-definer execution,
  authenticated access, anonymous denial and secured client policies.
- The follow-up also requested an immediate PostgREST schema-cache reload so
  consultant saves can resolve `save_news_update`.
- A live save then exposed that the legacy `get_my_role()` and `get_my_org()`
  helpers contain search-path-dependent `profiles` references. Added forward-only
  repair `20261130092000_fix_news_profile_lookup.sql`; it makes both news
  functions query `public.profiles` directly while retaining their fixed empty
  search paths and execution grants. The repair was applied and all three checks
  in `validate_fix_news_profile_lookup.sql` passed with `issue_count = 0`.
- Tightened the shared file-error classifier so the word `profiles` cannot be
  mistaken for `file`. Missing-relation SQL errors are now suppressed as
  `CXE-SRV-001` rather than exposing database details in a `CXE-FILE-001` toast.
- Suppressed server errors now use the calling workflow's contextual fallback in
  the toast while retaining the stable error code and support reference. Known
  mapped errors, such as duplicate phone numbers, keep their specific safe
  message rather than being replaced by a generic workflow fallback.
- PGRST, Auth and missing-relation error codes are treated as technical even when
  their message text lacks a technical keyword. Schema-cache and RPC names are
  therefore never exposed in user-facing toasts.
- Missing backend functions (`PGRST202`) use the dedicated `CXE-SRV-002` code and
  an actionable workflow-specific message telling the user to contact support
  with the reference, rather than a generic server-error message.

## Super-admin client preview — 30 November 2026

- Client Portal Preview now carries the selected global organisation into the
  preview and provides its own organisation selector for super admins.
- Preview mode loads the selected organisation's survey definitions directly;
  it does not require or create a respondent assignment.
- Preview is strictly read-only: respondent linking, access tracking, answers,
  uploads, draft saves, read receipts and survey submissions are disabled.
- Real client accounts retain assignment-only survey visibility and normal
  submission behaviour. Their organisation boundary was not relaxed.
- Added aggregate-only RPC
  `list_organisation_culture_score_history(uuid)` for the selected preview
  organisation. It is restricted to super admins and returns no raw answers or
  respondent identity fields.
- Migration `20261130100000_superadmin_client_preview.sql` was applied. All five
  checks in `validate_superadmin_client_preview.sql` passed with
  `issue_count = 0`, covering function existence, super-admin and organisation
  scope, fixed security settings, anonymous denial and aggregate-only output.
- Dummy/test submissions were deliberately not added because they would distort
  completion, reminder, quality and analytics data. Any future test-submission
  facility should use isolated synthetic data or an explicit sandbox flag.

## CXW-24 client Historical Results — 30 November 2026

- Added Historical Results to the client sidebar without removing Home, Active
  Surveys, News & Updates, Profile or the established top survey selector.
- Added separate Culture and 360° result views. Culture results include only
  closed full-model Culture assessments; 360° assessments remain isolated.
- Added a survey selector with an All surveys response-weighted average.
- Added aggregate dimension scores, per-survey historical score badges and
  responsive SVG line graphs. With All surveys selected, Culture and 360°
  profiles are shown side by side and are never combined into one score.
- Replaced basic open-response coverage with staff-curated theme summaries.
  Consultants can save a theme as a staff-only draft or explicitly publish it;
  clients receive only published, de-identified aggregate summaries. Raw
  comments and respondent identities remain in the existing staff analytics.
- Real clients can see aggregate history only for surveys to which they were
  explicitly assigned. Super admins can select an organisation only through the
  read-only Client Portal Preview.
- Migration `20261130101000_client_historical_results.sql` was applied. All six
  checks in `validate_client_historical_results.sql` passed with
  `issue_count = 0`, covering function existence, fixed security settings,
  assignment/super-admin scope, anonymous denial, aggregate-only output and
  separation of Culture and 360° assessments.
- Migration `20261130102000_curated_result_themes.sql` was applied. All seven
  checks in `validate_curated_result_themes.sql` passed with `issue_count = 0`,
  covering table/function existence, fixed security settings, anonymous denial,
  assignment/super-admin preview scope, published-only client output and
  exclusion of raw answer/identity fields.

## CXW-24 client dashboard completion — 1 December 2026

- Added a compact Historical Results overview directly beneath the three client
  Home summary cards. It shows separate Culture and 360° dimension sparklines,
  the latest published themes and a link to the established full Historical
  Results page; the detailed page and its selectors were not removed.
- Historical aggregate data now loads on Home as well as on the detailed page,
  while retaining the existing assignment-only and read-only preview scope.
- Preserved the scheduled-survey countdown, current survey card, days-since-last
  survey and days-to-next-survey blocks.
- Home now shows “There are currently no active surveys available for you to
  complete.” whenever there is no live or scheduled assigned survey, without
  hiding past-survey information.
- Active Surveys now separates live/upcoming assignments from completed and
  closed survey history. Draft surveys are not exposed in the client list, and
  completed surveys remain reviewable without being presented as actionable.

## Analysed Excel survey export — 3 December 2026

- Added an **Analysed data → Insight workbook (.xlsx)** option to the existing
  Analytics export menu without removing or replacing the Raw Data, Calculated
  Analytics or Complete Report options.
- The insight workbook provides Executive Summary, Question Analysis,
  Dimension Analysis, Demographic Analysis, Participation & Engagement,
  Response Quality, Published Themes and Methodology worksheets.
- Complete Report Excel exports now use the same analysed workbook and append
  the respondent-level Raw Responses worksheet. The analysed-only workbook does
  not contain respondent identities or verbatim open responses.
- Question and dimension sheets include native numeric values for counts,
  averages, medians, population standard deviation, variance, normalised score,
  favourable/neutral/unfavourable distributions and choice distributions.
- Demographic analysis uses the selected survey scope and suppresses calculated
  scores for groups with fewer than five assigned users. Culture, pulse, 360°
  and other assessment types remain explicitly labelled and separate.
- Organisation, survey and analysis filters are retained. Surveys archived with
  analytics exclusion enabled remain outside the reporting source.
- Added focused tests for statistics and the generated workbook structure,
  numeric formats, filters and frozen headers.

## CXW-27 aggregate dashboard — 3 December 2026

- Made the consultant Dashboard the executive portfolio view while preserving
  the existing Overview and Users tabs, quick actions, exports and the separate
  detailed Analytics page.
- Dashboard totals now respect both global selectors: all organisations/all
  surveys, one organisation/all surveys, or one specific survey.
- Added aggregate organisation, assessment, assignment, start, completion and
  completion-rate cards plus an organisation or survey portfolio breakdown.
- Each breakdown row drills into Analytics with the matching organisation and
  survey scope already selected. The existing Analytics tabs and filters were
  not redesigned or removed.
- Department, response-timing and dimension detail remains available on the
  Dashboard when one survey is explicitly selected. At multi-survey scope, the
  Dashboard links to Analytics instead of blending different surveys and
  assessment types into one misleading score.
- Reminder and lifecycle actions now require one explicit survey selection, so
  an aggregate Dashboard action cannot accidentally mutate the first survey in
  a multi-survey result set.
- Dashboard Excel exports now include the same portfolio breakdown and preserve
  each user's actual organisation and survey rather than labelling all rows with
  the aggregate scope name.

## CXW-22 issue reporting — 30 November 2026

- Added authenticated page-issue reporting from a persistent top-bar button
  and an Option/Alt + right-click shortcut. Ordinary right-click is never
  intercepted, preserving the browser's copy, paste, inspect and accessibility
  actions.
- Reports capture safe route, release, browser, device, viewport, selected UI
  element and recent support-code context. Survey answers and typed page content
  are deliberately excluded.
- Added private diagnostic attachments with a maximum of three files, 5 MB per
  file and 10 MB combined. Supported formats are common images, PDF, plain text,
  CSV and JSON.
- Added Configuration → Reported Issues for super-admin triage, including
  counts, filters, report details, private attachment links, support notes and
  reported, investigating, resolved, closed and duplicate workflows.
- Initial receipt and subsequent status emails use the Postmark template aliases
  `bug-report-receipt` and `bug-report-status`. The detailed support notification
  is generated server-side so its structured diagnostic payload and attachments
  are not constrained by a template.
- Report persistence is not rolled back when Postmark delivery is delayed. The
  failed email is recorded in the immutable event history and the interface
  gives staff or the reporter a clear delivery warning.
- Migration `20261130103000_bug_reporting.sql` was applied. All seven checks in
  `validate_bug_reporting.sql` passed with `issue_count = 0`, covering table and
  bucket configuration, generated report numbers, constrained states and
  duplicate links, RLS, authenticated-only access and owner/staff read scope.
- Added a personal Client Portal → My Issues channel. The authenticated API
  returns only the current reporter's rows for this view, while the staff issue
  dashboard retains its all-report scope. Status notes and private attachments
  are visible in-app alongside the existing receipt and status emails.
- Added forward migration `20261130113000_bug_report_realtime.sql` so owner-RLS
  filtered report changes publish through Supabase Realtime. The client channel
  refetches automatically after a matching row change; manual refresh remains
  available if the realtime connection is interrupted.
- Moved the global report-opening event helper out of the React provider module
  so Vite Fast Refresh sees a component-only boundary and no longer flashes the
  development-only incompatible HMR export warning.

## CXW-21 engagement analytics — 30 November 2026

- Started the database foundation in
  `20261130120000_survey_engagement_analytics.sql`.
- Added a survey-email send ledger keyed by Postmark message ID and an
  append-only, idempotent delivery/open/click/bounce/complaint event ledger.
- Email analytics are linked to organisation, survey and respondent IDs already
  included in invitation and reminder metadata. The ledger deliberately excludes
  recipient email addresses, message bodies, survey tokens, raw links, IP
  addresses and raw webhook payloads.
- Added service-role-only recording functions and a staff-only aggregate funnel
  covering assigned, email accepted, delivered, opened, clicked, accessed,
  started, completed, abandoned, repeat access, bounced and complained counts.
- Migration `20261130120000_survey_engagement_analytics.sql` was applied and all
  eight validator checks passed with `issue_count = 0`.
- Invitations, reminders and completion receipts now record Postmark message IDs
  without turning a post-send analytics failure into a duplicate email retry.
- Added `/api/webhooks/postmark`, protected by `POSTMARK_WEBHOOK_SECRET`, with
  deterministic retry deduplication and safe event-field allowlisting.
- The production Postmark webhook was verified for Delivery, Bounce, Spam
  Complaint, first Open, Link Click and Subscription Change events. Safe event
  enrichment retains platform, mail-client family, operating-system family and
  coarse country/region fields while excluding message content, recipient
  addresses, survey links, tokens, IPs, precise location and user-agent strings.
- Added the engagement funnel to the existing Analytics page; it respects the
  established global organisation and survey selectors and does not replace the
  per-question analytics, quality metrics, themes or exports.
- Split the Analytics page into Response Analytics and Engagement Analytics
  tabs so email/access funnel reporting does not clutter the established
  response analysis workflow.

## Account sessions and impersonation audit — 3 December 2026

- Expanded the existing Settings page without removing multi-factor
  authentication. Account holders can update their password, request the
  established reset email, inspect active Supabase Auth sessions and revoke one
  device or every session.
- Session functions read and revoke only rows owned by the signed-in user. The
  current session is identified from the authenticated JWT session ID and is
  cleared locally immediately when the user logs it out.
- Added a read-only, super-admin-only impersonation audit under Settings. It
  records the administrator, target user, start and end times, lifecycle outcome,
  device and IP from the existing protected impersonation ledger.
- Applied migrations `20261203120000_superadmin_impersonation.sql` and
  `20261203130000_account_session_management.sql`. Both validator suites passed
  in full with `issue_count = 0`, confirming service-role-only ledger access,
  RLS, one active impersonation per administrator, authenticated-only session
  operations, owner-scoped revocation, fixed search paths and the super-admin
  audit guard.
- Settings now orders account security first, MFA second and device sessions
  third for staff. Client accounts receive the same password and session
  controls from their profile menu, without exposing MFA or the super-admin
  impersonation audit.

## Survey access ambiguity repair — 3 December 2026

- Investigated BUG-00017 and confirmed it was the earlier local Vite hot-refresh
  crash around the Toast provider. The provider/context boundary is already
  separated, the dependency tree contains one React instance and production
  builds do not reproduce it.
- Repaired BUG-00018 in `record_survey_access`. The function's returned
  `respondent_id` field conflicted with PostgreSQL column inference in the
  idempotent `ON CONFLICT` clause. The forward migration now targets the named
  unique constraint and uses local result variables.
- The repair preserves first/repeat classification, page-load idempotency,
  access counters, token validation, CX001/CX004/CX007 error mapping and the
  existing anon/authenticated/service-role execution contract.
- PostgreSQL `42702` is now classified as `CXE-SRV-001`, rather than
  `CXE-VAL-001`, so internal query ambiguity is logged as a backend defect and
  raw SQL detail remains out of the user-facing toast.

## Feature suggestions — 4 December 2026

- Added a product-suggestion workflow alongside, but separate from, operational
  issue reporting. The existing bug-report dialog, automated error capture and
  reported-issue queue remain unchanged.
- Staff and clients can submit a suggestion from the persistent top bar with a
  product area, value, problem or opportunity, desired outcome, expected
  benefit, optional context and up to three private supporting files.
- Added personal `My Suggestions` history with realtime status updates, plus a
  staff `Feature Suggestions` queue under Support with compact statistics,
  search, status/archive filters, Markdown download, private attachments and
  submitted, under-review, planned, declined, delivered and duplicate states.
- Added separate `feature_requests`, `feature_request_events` and
  `feature_request_attachments` tables with owner-or-staff read scope, private
  five-megabyte attachment storage and an immutable workflow audit trail.
- Added the forward realtime migration
  `20261204103000_feature_suggestion_realtime.sql` after the base migration was
  applied, so personal and staff status views refresh immediately without
  rewriting applied migration history.
- Product notifications are generated server-side and sent to
  `FEATURE_REQUEST_TO_EMAIL`. Reporter receipts and status updates use the
  `feature-request-receipt` and `feature-request-status` Postmark template
  aliases. A delayed email never rolls back a saved suggestion.

## Client email multi-factor authentication — 7 December 2026

- Added a client-only email verification step after password authentication.
  Consultant and super-admin authenticator-app MFA remains unchanged.
- Verification codes are six digits, expire after ten minutes, are HMAC-hashed
  with the server-only `CLIENT_EMAIL_MFA_SECRET`, and are bound to the exact
  Supabase Auth user and session ID that requested them.
- A successful challenge verifies that client session for twelve hours. The
  gate rechecks at expiry, while sign-out or session revocation naturally
  requires a new challenge because a different Auth session ID is issued.
- Added a PostgREST pre-request guard so client table and RPC access is rejected
  until the matching session is verified. The only pre-verification database
  exceptions are the owner-scoped profile read needed to determine the role and
  the temporary-password profile update required during first login.
- Active, audited super-admin impersonation sessions trust only their exact
  temporary target session and expire with the impersonation window; no email
  is sent to the impersonated client.
- Added the `client-email-mfa` Postmark account email, safe resend throttling,
  five-attempt limit and a cleanup path so a failed provider send does not lock
  the resend control.
- Added forward migration
  `20261207103000_client_email_mfa_request_role_grants.sql` after validation
  identified that PostgREST assumes the anonymous or authenticated request role
  before invoking its pre-request hook. The repair grants hook execution only;
  the MFA challenge ledger remains inaccessible to browser roles.
