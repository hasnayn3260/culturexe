# CultureXe — Generated Application Architecture

> This document is generated deterministically from the CultureXe repository. Do not edit it directly; update the source code or generator and run `npm run docs:architecture`.

## Table of Contents

- [System Overview](#system-overview)
- [Runtime Architecture](#runtime-architecture)
- [Technology Stack](#technology-stack)
- [Application Routes](#application-routes)
- [Feature Modules](#feature-modules)
- [Server API](#server-api)
- [Database and Row-Level Security](#database-and-row-level-security)
- [Database Functions and Triggers](#database-functions-and-triggers)
- [Schema Migration History](#schema-migration-history)
- [Email and Webhook Surfaces](#email-and-webhook-surfaces)
- [Error Handling](#error-handling)
- [Environment Configuration](#environment-configuration)
- [Tests and Database Validators](#tests-and-database-validators)
- [Source Inventory](#source-inventory)

## System Overview

CultureXe is a multi-tenant culture-assessment platform with consultant and client portals, token-scoped survey participation, organisation-scoped administration, analytics, email delivery, realtime updates, and automated issue reporting.

**Core operational hierarchy:** Organisation → Survey → Respondent assignment → Response → Aggregate analytics

The browser application is built with React and Vite. Server operations run through Vercel API functions. Authentication, PostgreSQL data, storage, row-level security, database functions, and realtime delivery are provided through Supabase. Transactional email and delivery engagement events use Postmark.

## Runtime Architecture

```mermaid
flowchart LR
  Browser[React browser application] --> Vercel[Vercel API functions]
  Browser --> SupabaseAuth[Supabase Auth]
  Browser --> SupabaseData[Supabase PostgreSQL and Realtime]
  Browser --> Storage[Supabase Storage]
  Vercel --> SupabaseData
  Vercel --> Storage
  Vercel --> Postmark[Postmark email]
  Postmark --> Webhook[Postmark webhook API]
  Webhook --> SupabaseData
  Cron[Vercel scheduled jobs] --> Vercel
```

The repository currently contains **228 frontend source files**, **33 server TypeScript files**, **57 database migrations**, and **35 SQL validators**.

## Technology Stack

| Package | Version | Scope |
| --- | --- | --- |
| `@base-ui/react` | `^1.9.0` | Runtime |
| `@fontsource-variable/geist` | `^5.3.0` | Runtime |
| `@supabase/supabase-js` | `^2.108.2` | Runtime |
| `@tailwindcss/vite` | `^4.3.5` | Runtime |
| `axios` | `^1.15.0` | Runtime |
| `bcrypt` | `^6.0.0` | Runtime |
| `class-variance-authority` | `^0.7.1` | Runtime |
| `cn` | `^0.5.2` | Runtime |
| `cors` | `^2.8.6` | Runtime |
| `dotenv` | `^17.4.2` | Runtime |
| `exceljs` | `^4.4.0` | Runtime |
| `express` | `^5.2.1` | Runtime |
| `html2canvas` | `^1.4.1` | Runtime |
| `input-otp` | `^1.5.0` | Runtime |
| `intl-tel-input` | `^29.5.13` | Runtime |
| `jsonwebtoken` | `^9.0.3` | Runtime |
| `jspdf` | `^4.2.1` | Runtime |
| `jspdf-autotable` | `^5.0.8` | Runtime |
| `lucide-react` | `^1.75.0` | Runtime |
| `mysql2` | `^3.22.5` | Runtime |
| `react` | `^19.2.4` | Runtime |
| `react-dom` | `^19.2.4` | Runtime |
| `react-router-dom` | `^7.14.1` | Runtime |
| `shadcn` | `^4.23.0` | Runtime |
| `tailwindcss` | `^4.3.5` | Runtime |
| `tw-animate-css` | `^1.4.0` | Runtime |
| `@eslint/js` | `^9.39.4` | Development |
| `@types/node` | `^25.6.0` | Development |
| `@types/react` | `^19.2.14` | Development |
| `@types/react-dom` | `^19.2.3` | Development |
| `@vitejs/plugin-react` | `^6.0.1` | Development |
| `eslint` | `^9.39.4` | Development |
| `eslint-plugin-react-hooks` | `^7.0.1` | Development |
| `eslint-plugin-react-refresh` | `^0.5.2` | Development |
| `globals` | `^17.4.0` | Development |
| `nodemon` | `^3.1.14` | Development |
| `ts-morph` | `^28.0.0` | Development |
| `tsx` | `^4.23.15` | Development |
| `typescript` | `^6.0.3` | Development |
| `typescript-eslint` | `^8.73.0` | Development |
| `vite` | `^8.0.4` | Development |

## Application Routes

Routes are extracted from `src/App.jsx`. Role and MFA requirements are reported when they are statically present in the route tree.

| Route | Entry component | Roles | Guards |
| --- | --- | --- | --- |
| `/` | `Home` | Public or token-scoped | None |
| `/login` | `Login` | Public or token-scoped | None |
| `/signup` | `Signup` | Public or token-scoped | None |
| `/admin-register` | `AdminRegister` | Public or token-scoped | None |
| `/impersonation-session` | `ImpersonationSessionPage` | Public or token-scoped | None |
| `/app` | `Inline route tree` | consultant, superadmin | ProtectedRoute, MFA |
| `/client` | `Inline route tree` | client, superadmin | ProtectedRoute |
| `/organisation` | `Inline route tree` | organisation_owner | ProtectedRoute |
| `/assess/:token` | `Assessment` | Public or token-scoped | None |
| `/assess/open/:openToken` | `OpenAssessmentEntry` | Public or token-scoped | None |
| `/app/surveys/:surveyId/preview` | `Inline route tree` | superadmin | ProtectedRoute, MFA |
| `/forgot-password` | `ForgotPassword` | Public or token-scoped | None |
| `/reset-password` | `ResetPassword` | Public or token-scoped | None |
| `/change-temporary-password` | `ChangeTemporaryPassword` | Public or token-scoped | None |
| `/how-to-guide` | `HowToGuide` | Public or token-scoped | None |

## Feature Modules

| Feature | Files | Pages | Components | Hooks | Services |
| --- | --- | --- | --- | --- | --- |
| `analytics` | 14 | 0 | 5 | 1 | 0 |
| `auth` | 1 | 0 | 0 | 0 | 1 |
| `bug-reporting` | 11 | 2 | 2 | 2 | 1 |
| `client` | 12 | 5 | 3 | 4 | 0 |
| `control-lists` | 6 | 1 | 1 | 1 | 1 |
| `feature-requests` | 8 | 2 | 1 | 2 | 1 |
| `home` | 4 | 1 | 1 | 1 | 0 |
| `impersonation` | 3 | 0 | 0 | 0 | 0 |
| `mfa` | 3 | 0 | 2 | 0 | 1 |
| `navigation` | 2 | 0 | 2 | 0 | 0 |
| `news` | 6 | 2 | 0 | 3 | 0 |
| `organisation-owner` | 4 | 1 | 1 | 1 | 0 |
| `organisations` | 17 | 1 | 6 | 1 | 2 |
| `profile` | 8 | 2 | 5 | 0 | 1 |
| `survey` | 23 | 2 | 10 | 5 | 2 |
| `survey-templates` | 6 | 1 | 2 | 2 | 1 |
| `users` | 16 | 1 | 7 | 1 | 2 |

### Cross-feature imports

```mermaid
flowchart LR
  client --> bug_reporting
  client --> feature_requests
  client --> home
  client --> navigation
  client --> news
  client --> profile
  client --> survey
  organisation_owner --> bug_reporting
  organisation_owner --> feature_requests
  organisation_owner --> home
  organisation_owner --> navigation
  organisation_owner --> news
  organisation_owner --> profile
  organisations --> control_lists
  profile --> control_lists
  profile --> mfa
  profile --> organisations
  profile --> users
  survey_templates --> organisations
  survey_templates --> survey
  survey --> analytics
  survey --> organisations
  survey --> survey_templates
  users --> control_lists
  users --> impersonation
  users --> organisations
```

Only imports that cross feature boundaries are included. Shared components, contexts, and libraries remain application-level dependencies.

## Server API

Each entry represents a deployable or supporting server module under `api/`. HTTP methods are included when they can be detected statically.

| Endpoint | Detected methods | Source |
| --- | --- | --- |
| `/api/bug-reports` | `POST`, `GET`, `PATCH` | `api/bug-reports/index.ts` |
| `/api/client-email-mfa` | Handler-defined | `api/client-email-mfa/index.ts` |
| `/api/control-lists` | `GET`, `POST`, `PATCH` | `api/control-lists/index.ts` |
| `/api/cron/onboarding-emails` | Handler-defined | `api/cron/onboarding-emails.ts` |
| `/api/cron/survey-reminders` | Handler-defined | `api/cron/survey-reminders.ts` |
| `/api/email/engagement` | Handler-defined | `api/email/engagement.ts` |
| `/api/email/postmark` | Handler-defined | `api/email/postmark.ts` |
| `/api/errors` | Handler-defined | `api/errors.ts` |
| `/api/feature-requests` | `POST`, `GET`, `PATCH` | `api/feature-requests/index.ts` |
| `/api/impersonation` | `POST`, `GET`, `DELETE` | `api/impersonation/index.ts` |
| `/api/organisations/errors` | Handler-defined | `api/organisations/errors.ts` |
| `/api/organisations` | Handler-defined | `api/organisations/index.ts` |
| `/api/organisations/model` | Handler-defined | `api/organisations/model.ts` |
| `/api/places` | Handler-defined | `api/places/index.ts` |
| `/api/places/policy` | Handler-defined | `api/places/policy.ts` |
| `/api/survey-templates` | Handler-defined | `api/survey-templates/index.ts` |
| `/api/survey-templates/model` | Handler-defined | `api/survey-templates/model.ts` |
| `/api/surveys/filePolicy` | Handler-defined | `api/surveys/filePolicy.ts` |
| `/api/surveys/files` | Handler-defined | `api/surveys/files.ts` |
| `/api/surveys` | Handler-defined | `api/surveys/index.ts` |
| `/api/surveys/invitationPolicy` | Handler-defined | `api/surveys/invitationPolicy.ts` |
| `/api/surveys/invitations` | Handler-defined | `api/surveys/invitations.ts` |
| `/api/surveys/receipt` | Handler-defined | `api/surveys/receipt.ts` |
| `/api/surveys/reminderPolicy` | Handler-defined | `api/surveys/reminderPolicy.ts` |
| `/api/surveys/reminders` | Handler-defined | `api/surveys/reminders.ts` |
| `/api/surveys/respondent-users` | `GET`, `POST` | `api/surveys/respondent-users.ts` |
| `/api/users/import` | Handler-defined | `api/users/import.ts` |
| `/api/users` | Handler-defined | `api/users/index.ts` |
| `/api/users/onboarding` | Handler-defined | `api/users/onboarding.ts` |
| `/api/users/onboardingEmailQueue` | Handler-defined | `api/users/onboardingEmailQueue.ts` |
| `/api/users/temporaryPassword` | Handler-defined | `api/users/temporaryPassword.ts` |
| `/api/users/username` | Handler-defined | `api/users/username.ts` |
| `/api/webhooks/postmark` | Handler-defined | `api/webhooks/postmark.ts` |

### Scheduled operations

| Path | Schedule |
| --- | --- |
| `/api/cron/survey-reminders` | `*/5 * * * *` |

## Database and Row-Level Security

The migration history defines **29 detected application tables**, **29 RLS-enabled tables**, and **55 named policies**.

| Table | RLS enabled | Detected policies |
| --- | --- | --- |
| `bug_report_attachments` | Yes | 1 |
| `bug_report_events` | Yes | 1 |
| `bug_reports` | Yes | 1 |
| `client_email_mfa_sessions` | Yes | 0 |
| `control_values` | Yes | 0 |
| `feature_request_attachments` | Yes | 1 |
| `feature_request_events` | Yes | 1 |
| `feature_requests` | Yes | 1 |
| `google_places_monthly_usage` | Yes | 0 |
| `home_notification_reads` | Yes | 0 |
| `impersonation_sessions` | Yes | 0 |
| `news_update_organisations` | Yes | 3 |
| `news_update_views` | Yes | 5 |
| `news_updates` | Yes | 3 |
| `onboarding_email_queue` | Yes | 0 |
| `organisation_control_values` | Yes | 0 |
| `organisations` | Yes | 3 |
| `profiles` | Yes | 4 |
| `survey` | Yes | 4 |
| `survey_access_events` | Yes | 1 |
| `survey_email_events` | Yes | 1 |
| `survey_email_messages` | Yes | 1 |
| `survey_questions` | Yes | 4 |
| `survey_respondents` | Yes | 7 |
| `survey_responses` | Yes | 7 |
| `survey_result_themes` | Yes | 1 |
| `survey_review_comments` | Yes | 0 |
| `survey_template_questions` | Yes | 1 |
| `survey_templates` | Yes | 1 |

RLS status is reported from explicit `ENABLE ROW LEVEL SECURITY` statements in committed migrations. Access must still be reviewed whenever a policy, security-definer function, or role grant changes.

## Database Functions and Triggers

### Functions

- `public.add_survey_review_comment`
- `public.can_manage_result_themes`
- `public.can_read_news_update`
- `public.can_read_survey_engagement`
- `public.claim_onboarding_email_jobs`
- `public.client_email_mfa_verified`
- `public.enforce_client_email_mfa`
- `public.enforce_profile_privilege_lock`
- `public.finalize_respondent_on_response`
- `public.get_email_by_username`
- `public.get_my_org`
- `public.get_my_organisation_owner_dashboard`
- `public.get_my_role`
- `public.get_open_survey_bundle`
- `public.get_survey_assignment_bundle`
- `public.handle_new_user`
- `public.is_admin`
- `public.is_superadmin`
- `public.list_client_dimension_score_history`
- `public.list_client_open_theme_history`
- `public.list_client_theme_summaries`
- `public.list_impersonation_audit`
- `public.list_my_auth_sessions`
- `public.list_my_culture_score_history`
- `public.list_my_home_feed`
- `public.list_my_organisation_assessment_questions`
- `public.list_my_organisation_assessments`
- `public.list_my_organisation_dimension_scores`
- `public.list_my_organisation_people`
- `public.list_my_profile_managers`
- `public.list_organisation_culture_score_history`
- `public.list_survey_engagement_funnel`
- `public.list_survey_review_comments`
- `public.mark_all_home_notifications_read`
- `public.mark_home_notification_read`
- `public.protect_temporary_access_fields`
- `public.record_survey_access`
- `public.record_survey_email_event`
- `public.record_survey_email_message`
- `public.register_open_respondent`
- `public.reply_survey_review_comment`
- `public.require_my_organisation_owner_scope`
- `public.reserve_google_places_request`
- `public.revoke_my_auth_session`
- `public.save_news_update`
- `public.save_survey_draft`
- `public.save_survey_result_theme`
- `public.set_survey_review_comment_resolved`
- `public.start_survey_response`
- `public.submit_survey_response`
- `public.survey_accepting_responses`
- `public.sync_organisation_control_values`
- `public.sync_profile_control_values`
- `public.temporary_access_state`
- `public.touch_control_value`
- `public.touch_organisation_control_value`
- `public.update_updated_at`
- `public.validate_organisation_owner_assignment`

### Triggers

- `control_values_touch`
- `finalize_respondent_after_response`
- `on_auth_user_created`
- `organisation_control_values_touch`
- `organisations_sync_control_values`
- `profiles_privilege_lock`
- `profiles_sync_control_values`
- `protect_temporary_access_fields`
- `survey_template_questions_set_updated_at`
- `survey_templates_set_updated_at`
- `validate_organisation_owner_assignment`

## Schema Migration History

| Version | Purpose derived from filename | Source |
| --- | --- | --- |
| `20261120065558` | Remote Schema | `supabase/migrations/20261120065558_remote_schema.sql` |
| `20261120120000` | Temporary Access Onboarding | `supabase/migrations/20261120120000_temporary_access_onboarding.sql` |
| `20261123120000` | Survey Receipt Delivery | `supabase/migrations/20261123120000_survey_receipt_delivery.sql` |
| `20261124120000` | Survey Delivery Settings | `supabase/migrations/20261124120000_survey_delivery_settings.sql` |
| `20261124130000` | Survey Templates | `supabase/migrations/20261124130000_survey_templates.sql` |
| `20261125120000` | Enforce Survey Response Window | `supabase/migrations/20261125120000_enforce_survey_response_window.sql` |
| `20261125170000` | Preserve Partial Survey Answers | `supabase/migrations/20261125170000_preserve_partial_survey_answers.sql` |
| `20261125180000` | Record Survey Completion Time | `supabase/migrations/20261125180000_record_survey_completion_time.sql` |
| `20261125190000` | Track Unique Repeat Survey Access | `supabase/migrations/20261125190000_track_unique_repeat_survey_access.sql` |
| `20261126110000` | Enforce Organisation Email Domain | `supabase/migrations/20261126110000_enforce_organisation_email_domain.sql` |
| `20261126130000` | Secure Survey File Uploads | `supabase/migrations/20261126130000_secure_survey_file_uploads.sql` |
| `20261127120000` | List Profile Managers | `supabase/migrations/20261127120000_list_profile_managers.sql` |
| `20261127130000` | Classify Surveys | `supabase/migrations/20261127130000_classify_surveys.sql` |
| `20261127140000` | Enforce Assigned Survey Visibility | `supabase/migrations/20261127140000_enforce_assigned_survey_visibility.sql` |
| `20261127141000` | Prevent Client Self Assignment | `supabase/migrations/20261127141000_prevent_client_self_assignment.sql` |
| `20261127142000` | Client Culture Score History | `supabase/migrations/20261127142000_client_culture_score_history.sql` |
| `20261127143000` | Revoke Anonymous Culture History | `supabase/migrations/20261127143000_revoke_anonymous_culture_history.sql` |
| `20261127144000` | Normalise Submit Error Codes | `supabase/migrations/20261127144000_normalise_submit_error_codes.sql` |
| `20261130090000` | Client News Updates | `supabase/migrations/20261130090000_client_news_updates.sql` |
| `20261130091000` | Secure News Functions | `supabase/migrations/20261130091000_secure_news_functions.sql` |
| `20261130092000` | Fix News Profile Lookup | `supabase/migrations/20261130092000_fix_news_profile_lookup.sql` |
| `20261130100000` | Superadmin Client Preview | `supabase/migrations/20261130100000_superadmin_client_preview.sql` |
| `20261130101000` | Client Historical Results | `supabase/migrations/20261130101000_client_historical_results.sql` |
| `20261130102000` | Curated Result Themes | `supabase/migrations/20261130102000_curated_result_themes.sql` |
| `20261130103000` | Bug Reporting | `supabase/migrations/20261130103000_bug_reporting.sql` |
| `20261130113000` | Bug Report Realtime | `supabase/migrations/20261130113000_bug_report_realtime.sql` |
| `20261130120000` | Survey Engagement Analytics | `supabase/migrations/20261130120000_survey_engagement_analytics.sql` |
| `20261130130000` | Automatic Error Reporting | `supabase/migrations/20261130130000_automatic_error_reporting.sql` |
| `20261201100000` | Archive Surveys And Templates | `supabase/migrations/20261201100000_archive_surveys_and_templates.sql` |
| `20261201101000` | Apply Archive Analytics Exclusions | `supabase/migrations/20261201101000_apply_archive_analytics_exclusions.sql` |
| `20261201110000` | Archive Bug Reports | `supabase/migrations/20261201110000_archive_bug_reports.sql` |
| `20261203120000` | Superadmin Impersonation | `supabase/migrations/20261203120000_superadmin_impersonation.sql` |
| `20261203130000` | Account Session Management | `supabase/migrations/20261203130000_account_session_management.sql` |
| `20261203140000` | Fix Record Survey Access Ambiguity | `supabase/migrations/20261203140000_fix_record_survey_access_ambiguity.sql` |
| `20261204100000` | Feature Suggestions | `supabase/migrations/20261204100000_feature_suggestions.sql` |
| `20261204103000` | Feature Suggestion Realtime | `supabase/migrations/20261204103000_feature_suggestion_realtime.sql` |
| `20261207100000` | Client Email Mfa | `supabase/migrations/20261207100000_client_email_mfa.sql` |
| `20261207103000` | Client Email Mfa Request Role Grants | `supabase/migrations/20261207103000_client_email_mfa_request_role_grants.sql` |
| `20261207110000` | Organisation Owner Portal | `supabase/migrations/20261207110000_organisation_owner_portal.sql` |
| `20261207111000` | Organisation Owner Email Mfa | `supabase/migrations/20261207111000_organisation_owner_email_mfa.sql` |
| `20261207112000` | Validate Organisation Owner Portal | `supabase/migrations/20261207112000_validate_organisation_owner_portal.sql` |
| `20261207113000` | Repair Email Mfa Request Role Grants | `supabase/migrations/20261207113000_repair_email_mfa_request_role_grants.sql` |
| `20261207113500` | Validate Email Mfa Request Role Grants | `supabase/migrations/20261207113500_validate_email_mfa_request_role_grants.sql` |
| `20261207114000` | Organisation Survey Review Comments | `supabase/migrations/20261207114000_organisation_survey_review_comments.sql` |
| `20261207115000` | Validate Organisation Survey Review Comments | `supabase/migrations/20261207115000_validate_organisation_survey_review_comments.sql` |
| `20261208100000` | Threaded Review And Home Feed | `supabase/migrations/20261208100000_threaded_review_and_home_feed.sql` |
| `20261208101000` | Validate Threaded Review And Home Feed | `supabase/migrations/20261208101000_validate_threaded_review_and_home_feed.sql` |
| `20261208102000` | Superadmin News Read Receipts | `supabase/migrations/20261208102000_superadmin_news_read_receipts.sql` |
| `20261208103000` | Validate Superadmin News Read Receipts | `supabase/migrations/20261208103000_validate_superadmin_news_read_receipts.sql` |
| `20261209100000` | Repair Home Feed Execution Grants | `supabase/migrations/20261209100000_repair_home_feed_execution_grants.sql` |
| `20261209101000` | Validate Home Feed Execution Grants | `supabase/migrations/20261209101000_validate_home_feed_execution_grants.sql` |
| `20261209102000` | Google Places Backend Usage Cap | `supabase/migrations/20261209102000_google_places_backend_usage_cap.sql` |
| `20261209130000` | Organisation Control Lists | `supabase/migrations/20261209130000_organisation_control_lists.sql` |
| `20261209140000` | Global Control Lists | `supabase/migrations/20261209140000_global_control_lists.sql` |
| `20261209150000` | Onboarding Email Queue | `supabase/migrations/20261209150000_onboarding_email_queue.sql` |
| `20261209151000` | Validate Onboarding Email Queue | `supabase/migrations/20261209151000_validate_onboarding_email_queue.sql` |
| `20261209152000` | Expire Temporary Access | `supabase/migrations/20261209152000_expire_temporary_access.sql` |

## Email and Webhook Surfaces

Postmark-related modules and their statically declared tags:

| Module | Tags |
| --- | --- |
| `api/email/engagement.ts` | Not statically declared |
| `api/email/postmark.ts` | `bug-report-receipt`, `bug-report-status`, `feature-request-receipt`, `feature-request-status`, `temporary-access`, `client-email-mfa`, `survey-invitation`, `survey-reminder`, `survey-receipt` |
| `api/surveys/invitations.ts` | `survey-invitation` |
| `api/surveys/receipt.ts` | `survey-receipt` |
| `api/surveys/reminders.ts` | `survey-reminder` |
| `api/webhooks/postmark.ts` | Not statically declared |

Email engagement events are received through the Postmark webhook endpoint and stored as aggregate-safe delivery analytics. Template configuration and secrets remain external deployment configuration.

## Error Handling

The shared error catalogue currently defines **25 detected application error codes**:

- `CX008`
- `CXE-AUTH-001`
- `CXE-AUTH-002`
- `CXE-AUTH-003`
- `CXE-AUTH-004`
- `CXE-DATA-001`
- `CXE-DATA-002`
- `CXE-DATA-003`
- `CXE-DATA-004`
- `CXE-DATA-005`
- `CXE-DATA-006`
- `CXE-DATA-007`
- `CXE-EMAIL-001`
- `CXE-FE-001`
- `CXE-FE-002`
- `CXE-FILE-001`
- `CXE-NET-001`
- `CXE-RATE-001`
- `CXE-SRV-001`
- `CXE-SRV-002`
- `CXE-SUR-001`
- `CXE-SUR-002`
- `CXE-SUR-003`
- `CXE-UNK-001`
- `CXE-VAL-001`

Frontend errors are normalised before display. Handled errors, uncaught runtime errors, rejected promises, failed HTTP responses, failed resources, and React render failures feed the authenticated automatic issue-reporting workflow. Automatic reports are deduplicated by fingerprint and do not send reporter emails.

## Environment Configuration

Only environment-variable names are documented. Values and secrets are never read or written by the generator.

- `BASE_URL`
- `BUG_REPORT_TO_EMAIL`
- `CLIENT_EMAIL_MFA_SECRET`
- `COMPLETION_WEBHOOK_SECRET`
- `CRON_SECRET`
- `CULTUREXE_BANNER_URL`
- `CULTUREXE_LOGO_URL`
- `DEV`
- `FEATURE_REQUEST_TO_EMAIL`
- `GEOAPIFY_API_KEY`
- `GOOGLE_MAPS_API_KEY`
- `GOOGLE_PLACES_MONTHLY_LIMIT`
- `IMPERSONATION_EXPIRATION_MINUTES`
- `POSTMARK_BUG_RECEIPT_TEMPLATE_ALIAS`
- `POSTMARK_BUG_STATUS_TEMPLATE_ALIAS`
- `POSTMARK_CLIENT_EMAIL_MFA_TEMPLATE_ALIAS`
- `POSTMARK_FEATURE_RECEIPT_TEMPLATE_ALIAS`
- `POSTMARK_FEATURE_STATUS_TEMPLATE_ALIAS`
- `POSTMARK_FROM_ACCOUNTS`
- `POSTMARK_FROM_NOTIFICATIONS`
- `POSTMARK_FROM_REMINDERS`
- `POSTMARK_FROM_SUPPORT`
- `POSTMARK_FROM_SURVEYS`
- `POSTMARK_REPLY_TO`
- `POSTMARK_SERVER_TOKEN`
- `POSTMARK_STREAM_ACCOUNTS`
- `POSTMARK_STREAM_NOTIFICATIONS`
- `POSTMARK_STREAM_REMINDERS`
- `POSTMARK_STREAM_SUPPORT`
- `POSTMARK_STREAM_SURVEYS`
- `POSTMARK_SURVEY_INVITATION_TEMPLATE_ALIAS`
- `POSTMARK_SURVEY_RECEIPT_TEMPLATE_ALIAS`
- `POSTMARK_SURVEY_REMINDER_TEMPLATE_ALIAS`
- `POSTMARK_TEMP_ACCESS_TEMPLATE_ALIAS`
- `POSTMARK_WEBHOOK_SECRET`
- `PUBLIC_SITE_URL`
- `SITE_URL`
- `SUPABASE_SECRET_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SUPABASE_URL`
- `SUPPORT_EMAIL`
- `SURVEY_COMPLETION_WEBHOOK_SECRET`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_SUPABASE_URL`
- `VITE_TURNSTILE_SITE_KEY`

## Tests and Database Validators

The repository contains **49 detected automated test or validator files**.

### Application tests

- `api/errors.test.ts`
- `api/organisations/errors.test.ts`
- `api/places/policy.test.ts`
- `api/surveys/filePolicy.test.ts`
- `api/surveys/invitationPolicy.test.ts`
- `api/surveys/reminderPolicy.test.ts`
- `src/features/analytics/exports/analysedWorkbook.test.ts`
- `src/features/analytics/exports/analysisStatistics.test.ts`
- `src/features/analytics/utils/likertScore.test.ts`
- `src/features/analytics/utils/submissionQuality.test.ts`
- `src/features/bug-reporting/utils/automaticIncident.test.ts`
- `src/features/organisations/utils/googlePlaces.test.ts`
- `src/features/organisations/utils/organisationDraft.test.ts`
- `src/lib/errors/normaliseClientError.test.ts`

### Database validators

| Validator | Source |
| --- | --- |
| Account Session Management | `supabase/validators/validate_account_session_management.sql` |
| Apply Archive Analytics Exclusions | `supabase/validators/validate_apply_archive_analytics_exclusions.sql` |
| Archive Bug Reports | `supabase/validators/validate_archive_bug_reports.sql` |
| Archive Surveys And Templates | `supabase/validators/validate_archive_surveys_and_templates.sql` |
| Assigned Survey Visibility | `supabase/validators/validate_assigned_survey_visibility.sql` |
| Automatic Error Reporting | `supabase/validators/validate_automatic_error_reporting.sql` |
| Bug Report Realtime | `supabase/validators/validate_bug_report_realtime.sql` |
| Bug Reporting | `supabase/validators/validate_bug_reporting.sql` |
| Classify Surveys | `supabase/validators/validate_classify_surveys.sql` |
| Client Culture Score History | `supabase/validators/validate_client_culture_score_history.sql` |
| Client Email Mfa | `supabase/validators/validate_client_email_mfa.sql` |
| Client Historical Results | `supabase/validators/validate_client_historical_results.sql` |
| Client News Updates | `supabase/validators/validate_client_news_updates.sql` |
| Curated Result Themes | `supabase/validators/validate_curated_result_themes.sql` |
| Feature Suggestion Realtime | `supabase/validators/validate_feature_suggestion_realtime.sql` |
| Feature Suggestions | `supabase/validators/validate_feature_suggestions.sql` |
| Fix News Profile Lookup | `supabase/validators/validate_fix_news_profile_lookup.sql` |
| Fix Record Survey Access Ambiguity | `supabase/validators/validate_fix_record_survey_access_ambiguity.sql` |
| Global Control Lists | `supabase/validators/validate_global_control_lists.sql` |
| Google Places Backend Usage Cap | `supabase/validators/validate_google_places_backend_usage_cap.sql` |
| List Profile Managers | `supabase/validators/validate_list_profile_managers.sql` |
| Normalise Submit Error Codes | `supabase/validators/validate_normalise_submit_error_codes.sql` |
| Organisation Control Lists | `supabase/validators/validate_organisation_control_lists.sql` |
| Organisation Email Domain | `supabase/validators/validate_organisation_email_domain.sql` |
| Preserve Partial Survey Answers | `supabase/validators/validate_preserve_partial_survey_answers.sql` |
| Prevent Client Self Assignment | `supabase/validators/validate_prevent_client_self_assignment.sql` |
| Record Survey Completion Time | `supabase/validators/validate_record_survey_completion_time.sql` |
| Revoke Anonymous Culture History | `supabase/validators/validate_revoke_anonymous_culture_history.sql` |
| Secure News Functions | `supabase/validators/validate_secure_news_functions.sql` |
| Secure Survey File Uploads | `supabase/validators/validate_secure_survey_file_uploads.sql` |
| Superadmin Client Preview | `supabase/validators/validate_superadmin_client_preview.sql` |
| Superadmin Impersonation | `supabase/validators/validate_superadmin_impersonation.sql` |
| Survey Engagement Analytics | `supabase/validators/validate_survey_engagement_analytics.sql` |
| Temporary Access Expiry | `supabase/validators/validate_temporary_access_expiry.sql` |
| Track Unique Repeat Survey Access | `supabase/validators/validate_track_unique_repeat_survey_access.sql` |

## Source Inventory

| Area | Count |
| --- | --- |
| Frontend source files | 228 |
| Feature modules | 17 |
| Server TypeScript files | 33 |
| Supabase migrations | 57 |
| Supabase validators | 35 |
| Database tables detected | 29 |
| Database functions detected | 58 |
| Database triggers detected | 11 |
| Environment keys detected | 45 |
| Error codes detected | 25 |

---

Generated by `scripts/architecture/generate.ts`.
