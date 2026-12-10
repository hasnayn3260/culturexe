# CultureXe chat handover and project history

**Created:** 9 December 2026  
**Repository:** `/Users/aiamacbook/Documents/GitHub/Github/culturexe`  
**Purpose:** Preserve the working context, decisions, implementation history, current worktree state, and continuation point when moving to a new chat.

## Instructions for the next chat

Start the new chat with:

> Read `docs/chat-handover-2026-12-09.md` completely before making changes. Continue from its current checkpoint, inspect the dirty worktree first, preserve all existing functionality, and do not redo completed work.

Then ask the agent to run `git status --short` and inspect the relevant diffs before editing. The files currently changed are active work, not disposable changes.

This document is a handover record. It complements, rather than replaces:

- `docs/application.md` — generated architecture document.
- `docs/implementation-notes.md` — implementation decisions and checkpoints.
- `docs/platform-architecture-roadmap.md` — roles, architecture, backlog, and sequencing.
- `docs/error-code-registry.md` — normalized error codes and API behavior.
- `README.md` — setup, development, schema, validation, and deployment commands.

## Current checkpoint

The active work is the bulk-user import and durable onboarding-email delivery flow.

The latest requested behavior is:

1. A CSV import must not make the user delete duplicate rows manually.
2. Duplicate rows must be detected case-insensitively and skipped automatically.
3. Import progress must include every row, including duplicates.
4. The UI must distinguish four outcomes:
   - successful;
   - skipped;
   - duplicate;
   - failed.
5. Existing users in the same organisation remain update candidates, not duplicate failures.
6. Postmark allowance or temporary delivery failures must not roll back or fail the user import.
7. Onboarding access emails must enter a durable queue and resume when Postmark becomes available again.

### Latest implementation

Duplicate handling was implemented across:

- `src/features/users/import/userImportSchema.ts`
- `src/features/users/import/parseUserImportCsv.ts`
- `src/features/users/services/usersClient.ts`
- `src/features/users/components/UserImportDialog.tsx`
- `src/features/users/pages/UsersPage.tsx`
- `api/users/import.ts`

Current semantics:

- The first occurrence of an email, username, or phone is eligible for processing.
- Later occurrences are returned as `status: "skipped"` with `reason: "duplicate"`.
- Duplicate rows do not block the import and are not counted as invalid rows.
- Duplicate rows count toward percentage progress.
- Ordinary skipped rows and duplicates are displayed separately.
- Existing same-organisation users can be updated.
- Cross-organisation ownership conflicts still fail safely.

The durable email queue is implemented in:

- `api/cron/onboarding-emails.ts`
- `api/users/onboardingEmailQueue.ts`
- `supabase/migrations/20261209150000_onboarding_email_queue.sql`
- `supabase/migrations/20261209151000_validate_onboarding_email_queue.sql`
- related modifications in `api/email/postmark.ts`, user APIs, schema, and `vercel.json`.

Queue behavior:

- A single onboarding-email job exists per user.
- The worker atomically claims due jobs.
- Postmark allowance failures pause unsent work rather than failing the import.
- Retries use a delayed/backoff flow.
- A temporary password is generated for a send attempt and the profile is updated only after successful delivery acceptance.
- The Vercel cron invokes `/api/cron/onboarding-emails` every five minutes.
- `CRON_SECRET` protects the cron endpoint.

The onboarding queue validator passed all checks:

- claim function exists;
- claim function is secured;
- queue columns exist;
- queue table exists;
- RLS is enabled and forced;
- one job exists per user;
- only the service role can claim jobs.

### Verification already completed

- `npm run build` passed after the duplicate-import changes.
- The build processed 3,002 modules and only reported the existing chunk-size warning.
- `git diff --check` passed.

### Current dirty worktree

At handover time the worktree contained:

```text
 M api/email/postmark.ts
 M api/users/import.ts
 M api/users/index.ts
 M docs/application.md
 M src/features/users/components/UserImportDialog.tsx
 M src/features/users/hooks/useUsers.ts
 M src/features/users/import/parseUserImportCsv.ts
 M src/features/users/import/userImportSchema.ts
 M src/features/users/pages/UsersPage.tsx
 M src/features/users/services/usersClient.ts
 M supabase/schema.sql
 M vercel.json
?? api/cron/onboarding-emails.ts
?? api/users/onboardingEmailQueue.ts
?? supabase/migrations/20261209150000_onboarding_email_queue.sql
?? supabase/migrations/20261209151000_validate_onboarding_email_queue.sql
```

Do not discard or overwrite these changes. Re-run `git status --short` because the list may have evolved after this file was created.

### Immediate continuation checklist

1. Inspect the combined diffs for the import, queue, cron, schema, and Vercel configuration.
2. Confirm the duplicate results remain one of the four user-facing outcomes.
3. Confirm partial imports can be retried without duplicate accounts or duplicate access emails.
4. Confirm the deployed cron has `CRON_SECRET` and calls the worker successfully.
5. Confirm a Postmark allowance error pauses jobs, and a later worker run resumes them.
6. Reconcile the queue code’s fallback support address if it still differs from the configured CultureXe support address. Do not silently change production sender behavior without checking the environment.
7. Run the focused import tests, build, lint where practical, and migration validator.
8. Do not move into acceptance testing merely because implementation is complete; the project lead controls the review/acceptance stage.

## Non-negotiable working rules

These rules were established repeatedly during the project:

1. Adding a feature does not authorize removing or replacing an existing feature. Extend the application. Ask before removing unrelated behavior.
2. Preserve selectors, filters, exports, navigation, and existing workflows unless the user explicitly requests their removal. The survey selector/dropdown is the canonical example.
3. Use TypeScript and TSX for new application and test work where practical. Avoid introducing `.mjs` when TS is suitable.
4. Do not remove functionality to simplify a layout or implementation.
5. Do not edit generated architecture prose manually. Regenerate `docs/application.md` using the documented script.
6. Do not create another README. Update the existing `README.md`.
7. Do not create Postmark HTML files in the repository unless explicitly requested. Postmark templates live in Postmark; provide the full HTML in chat when requested.
8. Keep technical errors in logs and support records. Show users safe, specific, normalized messages with stable error codes and reference IDs.
9. Avoid vague “something went wrong” messages when a known, useful explanation exists.
10. New functionality must reduce user effort. Prefer automatic recovery, skipping, prefill, queues, and clear status over forcing cleanup clicks.
11. Super-admin client preview is read-only. A super admin audits and administers; they never submit a real response.
12. Clients may see only surveys to which they were explicitly added or invited. Organisation membership alone is insufficient.
13. Email work is durable and eventual. A missed schedule, provider outage, or exhausted allowance must not silently lose an invitation, reminder, or onboarding message.
14. Right-click must retain the browser’s native menu. The issue-report shortcut uses Option/Alt plus right-click rather than blocking copy/paste and native actions.
15. Keep compact statistical cards and use internal scrolling for long tables, generally five visible rows.
16. Use the established Survey-style segmented tabs for equivalent tab navigation.
17. Keep global organisation and survey selectors effective across content, lists, and stat cards.
18. Archive operations are reversible. Excluding archived test statistics happens only when the user checks the explicit option.
19. Postmark message bodies/content are not needed for engagement analytics and should not be stored.
20. Privacy-sensitive client/owner analytics are aggregate-only and use a minimum respondent threshold of five.
21. Every new or amended migration must ship with its matching, read-only verification SQL. Give the user the runnable verification SQL with the migration, including when the migration has only been tested locally. Report the expected result and where it was actually run. Every check must report `PASS` with `issue_count = 0` before the migration is considered verified in that environment.
22. “In review” means implementation is finished and the project lead now needs to review it. Do not label unfinished work “in review.”
23. The user has explicitly deferred acceptance testing. Focus on implementation unless acceptance testing is requested.
24. Never infer authority to build Project Planning & Strategy in CultureXe; it belongs to the StratXe product.

## Product and technical architecture

### Stack

- React 19 with Vite.
- TypeScript/TSX for newer modules, with legacy JSX still present.
- Tailwind CSS and the established shadcn/Base UI component patterns.
- Supabase Auth, PostgreSQL, Storage, Realtime, RLS, RPCs, and migrations.
- Vercel serverless functions under `api/`.
- Postmark for transactional email, templates, streams, and webhook engagement data.

### Multi-tenant boundaries

- Organisations are the tenant boundary.
- Profiles belong to an organisation through the repository’s current profile organisation key.
- Surveys belong to an organisation.
- Respondent assignments, not merely organisation membership, grant client survey access.
- Super-admin preview requires an explicit organisation and remains read-only.
- Security-definer functions use a fixed empty `search_path` and qualified table names.

### Roles encountered

- super admin / consultant administration;
- staff/consultant roles;
- organisation owner;
- client/respondent;
- anonymous token respondent for explicitly token-scoped operations;
- service role for trusted APIs, queues, webhooks, and audit ledgers.

## Chronological implementation history

### 1. Submission engagement and response quality

The analytics originally displayed metrics such as assigned users, submitted responses, completion rate, Likert average, overall score, question count, and dimension count.

A Submission Quality area was introduced with:

- average completion time;
- average open-response word count;
- average open-response sentence count;
- open-response coverage;
- responses requiring review;
- strong, mixed, review, and insufficient submission signals.

Quality logic requirements:

- Use a 30-second baseline per question as the starting budget.
- Weight question types differently because typed responses take longer than multiple choice, dropdown, and other selection questions.
- Consider word count and sentence count for open responses.
- Detect combinations such as unrealistically short completion time and minimal typed feedback.
- Completion/engagement and response quality are separate flags with different metrics. Do not concatenate them into one confusing label.
- Timing data may be unavailable for older submissions and must be shown honestly rather than fabricated.

Relevant modules introduced or changed include `SubmissionQualitySummary.tsx` and `submissionQuality.ts`. The user explicitly requested TS/TSX for this work.

### 2. CSV user imports, validation, domains, and managers

Import behavior was progressively hardened:

- Row-level API errors are displayed in toasts and import detail, rather than serializing as `{}`.
- Known Supabase/Auth/Postmark failures are normalized to useful messages.
- Duplicate phone numbers are reported explicitly because two auth accounts cannot share one phone number.
- CSV comparisons are case-insensitive where appropriate.
- Organisation imports require email addresses matching the organisation’s configured `email_domain`.
- The organisation schema gained an `email_domain` with a lowercase hostname constraint.
- The domain excludes protocol, path, `www`, and `@`.
- Same-organisation users can be updated.
- Users belonging to another organisation fail with a clear ownership conflict.
- Managers are resolved in a manager-first/two-pass flow so a subordinate can appear before the manager in the CSV.
- Manager eligibility is based on Manager or Senior Manager employment level.
- Manager lookup is organisation scoped and exposed through a secured function.
- Imports do not require managers to verify an account before becoming selectable; they must exist with the eligible profile classification.

Password setup was also corrected so the requirements panel closes when criteria are fulfilled or the user leaves the field.

### 3. Survey management and global selectors

- The global organisation selector filters Clients, Surveys, lists, and stat cards.
- Page-level organisation filters compose with the global filter.
- A global survey selector was restored and retained.
- Selecting all organisations and all surveys shows the portfolio view.
- Selecting an organisation and all surveys shows all surveys for that organisation.
- Dashboard and Analytics both use the global scope.
- Survey tabs are ordered: Survey List, Survey Builder, Survey Settings, Survey Controls.
- The tab appearance must match the established Survey tabs exactly.
- Survey file uploads use a tenant/user-scoped storage path.
- Respondents may be added from company users or invited by email.
- Company-user selection supports job title, branch, and employment-level filtering without a cluttered layout.

### 4. Survey scheduling, invitations, and reminders

- Automatic reminders use the established switch/toggle component.
- Time displays use 24-hour format.
- Reminder validation respects the survey’s actual opening time and timezone.
- Reminder and invitation delivery uses a queue/eventual-send model.
- If a scheduled send time passes while a worker is unavailable, the next worker run must still fulfil it.
- The survey must be live/open before relevant reminders are delivered.
- Adding respondents and starting a survey must not lose invitations because a provider call failed.
- The client top bar includes a survey selector so a respondent can switch among explicitly assigned surveys.

### 5. Email templates and Postmark decisions

- Email templates should render only the intended template, without an unwanted blue-grey outer background.
- Existing Postmark variables must be preserved exactly.
- Full HTML is provided when requested; snippets are insufficient for template replacement.
- Postmark API tokens remain separate per application/server, but email credits/allowance belong to the relevant Postmark account/plan rather than being isolated by token.
- Bug-report receipt/status templates and feature-suggestion status templates were created in Postmark.
- Postmark webhook engagement tracking records delivery, bounce, spam complaint, open, link click, and subscription change as appropriate.
- “Include message content” is unnecessary for analytics and should remain disabled.

### 6. Client portal structure and access

The client portal was moved toward its own feature/folder structure and aligned visually with the consultant/super-admin shell:

- matching CultureXe/Africa International Advisors branding;
- matching sidebar dimensions and collapse pattern;
- Home navigation as a collapsible group rather than an isolated button;
- profile/account control at the bottom;
- later additions for Active Surveys, Historical Results, News & Updates, My Issues, and My Suggestions.

Home behavior:

- Scheduled surveys show a countdown instead of a blank page.
- Previous survey state can show days since the last survey and days until the next survey.
- Countdown functionality must not be removed when empty states are added.
- Required empty-state copy is exactly: “There are currently no active surveys available for you to complete.”
- The home page contains compact historical dimension results and published themes beneath the summary cards.
- Published news/update badges disappear when all accessible items have been read.
- Clients have a notification block and personal feed.

Access rules:

- Clients see only explicitly assigned/invited surveys.
- Broad survey/question read policies were removed.
- Anonymous respondents use token-scoped functions rather than direct table access.
- Clients cannot create their own survey assignments.
- Invite and reminder flows must remain functional after access policy hardening.

### 7. Analytics and exports

The agreed information architecture is:

- Dashboard: aggregate executive/portfolio view.
- Analytics: detailed exploration scoped by organisation and/or survey.

Analytics tabs:

- Response Analytics;
- Engagement Analytics;
- Client Themes.

Engagement Analytics uses Postmark events and survey activity. Response Analytics retains response/quality metrics. Client Themes is a separate curated publishing workflow and does not expose raw answers.

The retained dashboard access cards are:

- Registered;
- Completed Survey;
- Started — Not Done;
- Incomplete Accesses;
- Repeat Accesses.

Other redundant access cards were removed when explicitly requested.

Exports:

- Keep the user export under Users.
- Keep dashboard exports under Dashboard rather than promoting them to a top-level navigation item.
- Provide raw, calculated, and complete-report exports where designed.
- The analysed workbook direction was based on `AIA_SALGA_2026 Culture Survey Analysis_v1.xlsx` and includes structured analysis/insight sheets, not only raw response rows.
- Existing exports must be extended, not replaced.

### 8. Settings, profiles, MFA, and sessions

- Duplicate shallow User Management was removed from Settings because the platform has a deeper Users area.
- Security became a full Settings page rather than a popup.
- Profile became a full page rather than a popup.
- Profiles include the expanded employment/organisation fields and required-field behavior.
- Equivalent profile improvements apply to client accounts.

Staff settings order:

1. Account security;
2. authenticator MFA;
3. session management.

Client settings:

- account security;
- session management;
- email MFA rather than authenticator-app MFA.

Client email MFA:

- uses a service-managed challenge ledger;
- stores hashes rather than plain codes;
- has attempt/expiry controls;
- is enforced by a PostgREST pre-request guard;
- has fixed-search-path security-definer functions;
- browser roles cannot read secrets;
- request-role invocation grants were repaired and validated.

Session management provides:

- current/active device sessions;
- last-used and signed-in timestamps;
- logout current session/device;
- logout all sessions;
- owner-scoped revocation.

### 9. Survey/template archive and deletion

- Surveys and reusable templates support reversible archiving.
- Archived items can be viewed through a dropdown/filter.
- The archive confirmation includes a checkbox to exclude the survey’s statistics when the item is test data.
- Archive without statistics exclusion remains possible.
- `analytics_excluded` is valid only while the survey is archived.
- Existing surveys were not archived or excluded automatically.
- All six aggregate analytics functions were repaired to honour the exclusion flag; the final validator passed.
- Deletion is separate from archiving and should be reserved for the intended safe cases.

### 10. Error normalization, bug reporting, and support

The application gained a normalized error system:

- frontend-safe code;
- correlation/reference ID;
- technical log context;
- registry mapping;
- safe toast text;
- support-friendly diagnostics.

Manual bug reporting:

- Report button near global selectors.
- Option/Alt plus right-click can open the dialog while preserving the native context menu.
- Captures route, page, browser/device, app version, viewport, target element, reporter, organisation, description, optional context, and attachments.
- Sends support notification and reporter receipt/status emails.
- Issues have reported, investigating, resolved, closed, and duplicate states.
- Duplicate status requires a linked original issue.
- Reporters see a personal realtime channel.
- Staff have stat cards, filters, status updates, archive/restore, and Markdown report download.
- Tables show approximately five rows and scroll internally.

Automatic error logging:

- captures unhandled frontend crashes;
- captures normalized frontend failures;
- captures backend/API failures;
- deduplicates by source/fingerprint;
- increments occurrence count and first/last seen timestamps;
- distinguishes frontend crash, frontend error, backend error, validation, and known operational categories;
- does not send reporter receipts/emails for automatic entries;
- must continue logging even if an earlier instance was archived;
- archive must not become a logging blockade.

Feature suggestions are deliberately separate from bugs:

- separate tables, audit events, and attachment metadata;
- statuses such as submitted, planned/under review/in progress where defined, completed/closed, and duplicate;
- owner/staff-scoped reads;
- realtime personal status;
- separate Postmark status template;
- My Suggestions and staff management views.

### 11. News, communications, and personal home feed

- News & Updates has organisation audience targeting and per-user read receipts.
- Published news requires a publication date.
- Client reads are audience scoped.
- Super-admin preview may record that super admin’s personal read receipt for an explicitly previewed organisation.
- The unread red badge must be derived from unread accessible items and disappear after all are read.

The personal home feed was added for roles without an adequate home page:

- comments requiring attention;
- issue updates/unresolved issues;
- feature-suggestion updates;
- upcoming deadlines;
- news/communications;
- click-through to the relevant location;
- per-user read state;
- mark one/all read;
- periodic/realtime refresh where supported.

Review comments became threaded/two-way so organisation owners and staff can respond without losing context.

### 12. Super-admin preview and impersonation

Super-admin client preview:

- requires an explicit organisation;
- is read-only;
- disables answers, drafts, uploads, access events, and submissions;
- can inspect permitted aggregate results and published content;
- must not impersonate participation.

Impersonation:

- opens in a new browser tab;
- closes that tab when the session ends or expires where browser policy permits;
- is time-limited;
- is audited in a service-managed ledger;
- only one active impersonation exists per originating administrator;
- browser roles cannot read the raw audit table;
- server-side environment configuration is required in Vercel.

### 13. Organisation owner portal / CXW-28

Work started on a dedicated organisation-owner experience:

- explicit `owner_profile_id` assignment;
- owner must belong to the same organisation and hold the eligible role;
- email MFA uses the existing client verification mechanism;
- dashboard, people, assessments, questions, and analytics functions;
- aggregate-only assessment output;
- no raw answers, response tokens, or respondent identity exposure;
- minimum group threshold of five;
- questionnaire review comments and secured two-way replies.

A SQL error caused by using `position` in a return definition was corrected. Return-type changes require dropping/recreating an existing function when PostgreSQL cannot alter its OUT row type.

### 14. Organisation creation, Google Places, and control lists

Organisation creation gained draft saving so incomplete information or a recoverable error does not force the user to refill the form.

Address autocomplete:

- uses Google Places through a backend proxy;
- frontend keys are not trusted with unrestricted service access;
- application usage is capped in the database/backend;
- default monthly cap is 9,000 and the backend hard maximum is 9,300;
- a separate Google Cloud quota should also be configured, commonly about 300 requests/day, to prevent billing surprises.

Control lists:

- job titles and departments are searchable dropdowns;
- an Add action is always visible at the bottom, not only after a failed search;
- adding opens a clear popup/dialog;
- job titles and departments use a shared global vocabulary to avoid duplicate effort across organisations;
- timezone and locale use standardized lists;
- a Configuration control-list management page exists/planned in the established configuration group;
- imports and normal profile/organisation edits synchronize newly encountered values;
- the superseded organisation-scoped control-list table was removed after migration to the global table.

### 15. LHDA bulk import and Postmark allowance incident

The source workbook was `LHDA STAFF LIST FOR OCCS 2026.2027.xlsx`, transformed into the CultureXe import template.

- Source count was 353.
- Six external-domain rows were removed, producing 347 rows. The user initially expected five; the observed count difference was six.
- Several manager rows required classification cleanup because selected managers must have Manager or Senior Manager employment level.
- The preview/import UI gained percentage progress because hundreds of rows take time.
- Postmark reached 120 of 100 emails for the period.
- User creation/import must remain successful even when access-email delivery pauses.
- This incident led to the durable onboarding-email queue described in the current checkpoint.

## Database and validator history

The following failures were encountered and subsequently repaired/validated:

- Anonymous access to culture-score history was revoked.
- Clients were prevented from creating their own respondent assignments.
- News save/audience functions were secured, schema-cache signatures aligned, and `public.profiles` references qualified.
- Super-admin organisation culture-score preview function was added and secured.
- Historical dimension/theme functions were added with assignment or explicit preview scope.
- Archived-stat exclusion initially failed for six aggregate functions; all six were repaired and passed.
- Email MFA request roles initially lacked execution on the pre-request guard; grants were repaired and passed.
- News read receipts were extended for super-admin preview without weakening anonymous access.
- Home-feed execution grants were repaired and passed.
- Organisation control lists were corrected to use the actual profile organisation key, then migrated to a global shared vocabulary.
- Onboarding email queue and atomic claim validation passed.

Recent migration sequence includes:

```text
20261207100000_client_email_mfa.sql
20261207103000_client_email_mfa_request_role_grants.sql
20261207110000_organisation_owner_portal.sql
20261207111000_organisation_owner_email_mfa.sql
20261207112000_validate_organisation_owner_portal.sql
20261207113000_repair_email_mfa_request_role_grants.sql
20261207113500_validate_email_mfa_request_role_grants.sql
20261207114000_organisation_survey_review_comments.sql
20261207115000_validate_organisation_survey_review_comments.sql
20261208100000_threaded_review_and_home_feed.sql
20261208101000_validate_threaded_review_and_home_feed.sql
20261208102000_superadmin_news_read_receipts.sql
20261208103000_validate_superadmin_news_read_receipts.sql
20261209100000_repair_home_feed_execution_grants.sql
20261209101000_validate_home_feed_execution_grants.sql
20261209102000_google_places_backend_usage_cap.sql
20261209130000_organisation_control_lists.sql
20261209140000_global_control_lists.sql
20261209150000_onboarding_email_queue.sql
20261209151000_validate_onboarding_email_queue.sql
```

The repository uses migration-based validation in some places and also has `supabase/validators`. Always inspect the exact convention before adding another validator.

## Commands and environment

### Local setup

The user runs package installation. When a dependency is needed, send the exact package command for the user to run. Leave package-manager installation, updates, and removals to the user, including commands such as `npm install` and `npm ci`.

```bash
npm ci
cp .env.example .env.development
npm run dev
```

If the project toolchain is managed with mise:

```bash
mise exec -- npm run dev
```

### Quality and builds

For routine code verification, run `npm run lint`, `npm run build`, and the project's existing test batch. The README lists the standard batch as `test:analytics`, `test:survey-files`, `test:reminders`, and `test:invitations`. Run the aggregate analytics command once because it already runs the individual analytics suites. Use additional browser checks, ad hoc scripts, or repeated runs only when the user requests them or when needed to diagnose a specific failure in the standard checks. Documentation-only edits can be verified by reviewing the diff.

```bash
npm run build
npm run preview
npm run lint
npm run test:likert
npm run test:quality
npm run test:analytics-export
npm run test:survey-files
npm run test:reminders
npm run test:invitations
npm run test:places
npm run test:analytics
```

### Architecture documentation

```bash
npm run docs:architecture
npm run docs:architecture:check
```

The update command is `npm run docs:architecture`. It regenerates `docs/application.md` from the codebase.

### Supabase

```bash
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase migration list
npx supabase db push
```

Run the relevant validator after applying a migration. Every returned row must say `PASS` with `issue_count = 0`. Use the existing README for the exact schema/type refresh workflow rather than inventing a second process.

### Important environment groups

See `.env.example` for the authoritative names. The configuration includes:

- Supabase public and server credentials;
- Turnstile site key;
- Google Maps/Places server key and monthly limit;
- public/site URLs;
- Postmark token, streams, sender addresses, reply-to address, and template aliases;
- Postmark webhook secret;
- CultureXe support and report destination addresses;
- client email MFA secret;
- survey completion webhook secret;
- `CRON_SECRET`;
- impersonation expiration;
- branding asset URLs.

Never put service-role keys, Postmark tokens, webhook secrets, MFA secrets, or cron secrets into browser-exposed variables.

### Current Vercel cron routes

- `/api/cron/survey-reminders` every five minutes.
- `/api/cron/onboarding-emails` every five minutes.

## Deferred, excluded, and remaining scope

### Explicitly deferred

- **Chatbot / CXW-4:** defer until the StratXe chatbot implementation is complete.
- **AI analysis / CXW-17:** return to this near the end, not as the immediate next item.
- The user also said another item (“3”) will be completed with StratXe later; do not guess its ticket mapping without checking the latest Jira export.
- Acceptance testing is deferred until the project lead requests it.

### Explicitly excluded

- **Project Planning & Strategy / CXW-25:** do not build it in CultureXe. It is part of another product and would duplicate effort.

### AI analysis, when resumed

The intended AI analysis is not a chatbot and not raw-answer exposure. It should focus on:

- aggregate survey narrative summaries;
- trends and material dimension changes;
- recurring qualitative themes;
- strengths, risks, and suggested actions;
- clear separation of generated drafts from published client content;
- human review/edit/publish controls;
- auditability and prompt/model/version metadata where required;
- privacy thresholds and removal of respondent-identifying data.

### Remaining implementation candidates

The latest Jira files, not memory, determine exact ordering. Likely continuation areas include:

- finishing and deploying the durable onboarding-email queue;
- confirming the four import outcomes end-to-end;
- completing any remaining CXW-28 owner-portal surfaces and moving them to review only when implementation is actually complete;
- returning to deferred AI analysis last;
- reviewing the most recent Jira PDF/CSV before selecting another ticket.

Do not begin acceptance testing just because no implementation item is immediately obvious.

## Reference artifacts used during the project

Some references were supplied outside the repository and may need to be reattached in a new chat:

- `Jira.pdf`
- `Jira-4.csv` and earlier Jira CSV exports
- `application-2.md` architecture/style reference
- `AIA_SALGA_2026 Culture Survey Analysis_v1.xlsx`
- `LHDA STAFF LIST FOR OCCS 2026.2027.xlsx`
- CultureXe CSV user-import templates
- multiple `BUG-xxxxx-full-report.md` diagnostic exports
- `favicon-set.zip`
- pasted Postmark templates, logs, and payload examples

Do not copy sensitive temporary passwords, tokens, personal phone numbers, or raw personal data into documentation.

## Known cautions and ambiguities

- The latest Jira rank/order is not fully reproduced here. Read the newest Jira export before declaring “what is next.”
- Some work is represented by dirty, uncommitted files. Do not treat an absent commit as absent implementation.
- Several SQL “validate” files live in the migration sequence because that is an established repository pattern; inspect before adding a different convention.
- An archived automatic issue should not suppress future error detection. Verify whether recurrence restores the archived record or creates a visible recurrence before changing this behavior.
- The email queue currently has configured support/from values plus fallbacks. Environment configuration is authoritative in production.
- Postmark accepting a message is not the same as delivery; webhook engagement and bounce state remain separate.
- A hard bounce affects a recipient email but should not corrupt or roll back the imported account.
- Keep manager eligibility and manager-first resolution separate from duplicate-row detection.

## Definition of a safe handoff

Before finishing the next task, the agent should:

1. State exactly what changed.
2. State what existing behavior was deliberately preserved.
3. Use the standard verification commands under Quality and builds.
4. Report any migration the user still needs to apply.
5. Send the runnable verification SQL for every migration along with the migration itself, and state the expected all-PASS result.
6. Avoid generic success claims if only part of the flow was tested.
7. Update `docs/implementation-notes.md` or this handover when a material architectural decision changes.
8. Regenerate `docs/application.md` when architecture-visible code changes require it.

## Final continuation point

Continue with the current bulk-import/onboarding-email work. The user’s last product decision was that duplicate CSV rows should be painless: automatically detected, counted in progress, skipped without blocking, and clearly separated from successful, ordinarily skipped, and failed rows. The main account import must be independent from Postmark allowance, while durable queued onboarding email resumes later.

Inspect the current diffs before doing anything else.
