# CultureXe

CultureXe is a multi-tenant culture-assessment platform. It contains a consultant portal for organisation, user, survey and analytics administration; a client portal for assigned surveys and aggregate results; token-scoped survey participation; Postmark email delivery; and Supabase-backed authentication, PostgreSQL data, storage, row-level security and realtime updates.

## Technology

- React 19, TypeScript and Vite
- Tailwind CSS and Base UI/shadcn components
- Supabase Auth, PostgreSQL, Storage and Realtime
- Vercel server functions under `api/`
- Postmark transactional email and delivery webhooks

The generated system architecture is available in [`docs/application.md`](docs/application.md).

## Prerequisites

- Node.js 22 or newer
- npm
- Access to a CultureXe Supabase development project
- A Postmark server when testing email delivery
- A Cloudflare Turnstile site key for pages that render the verification widget

Do not use production Supabase or Postmark secrets for routine local development.

## Local setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy the environment template:

   ```bash
   cp .env.example .env.development
   ```

3. Populate `.env.development` with credentials for the development services. At minimum, normal authenticated application flows require:

   ```text
   VITE_SUPABASE_URL
   VITE_SUPABASE_ANON_KEY
   SUPABASE_URL
   SUPABASE_SECRET_KEY
   VITE_TURNSTILE_SITE_KEY
   ```

   Email, webhook and scheduled-delivery workflows also require the relevant Postmark and webhook variables documented in `.env.example`.
   Address autocomplete in organisation and profile forms uses the authenticated
   `/api/places` proxy. Set the server-only `GOOGLE_MAPS_API_KEY` for the primary
   provider and restrict it to Places API (New). Set an optional
   `GEOAPIFY_API_KEY` to keep autocomplete available during Google outages or
   quota exhaustion. Both forms support manual entry when search is unavailable.

   Keep the Maps key in a dedicated CultureXe Google Cloud project. In Google
   Maps Platform > Quotas, set every enabled billable Places request quota to
   no more than 300 requests per day. At 31 days this remains below Google's
   current 10,000 monthly free-usage cap per eligible Places SKU. CultureXe also
   enforces `GOOGLE_PLACES_MONTHLY_LIMIT` through an atomic database counter.
   The application defaults to 9,000 and hard-caps any configured value at
   9,300 requests per calendar month. Configure a billing budget alert as an
   additional warning; a budget alert is not a hard spending limit.

4. Start the development server:

   ```bash
   npm run dev
   ```

5. Open [http://localhost:5173](http://localhost:5173).

Vite loads `.env.development` and runs the browser application with hot-module replacement. The custom Vite development adapter also runs the application-facing modules under `api/` so the frontend can call `/api/...` locally.

### Supabase database

The application normally connects to a shared development Supabase project using the values in `.env.development`. Database changes are committed as ordered SQL migrations under `supabase/migrations/` and security checks live under `supabase/validators/`.

To link the repository to a Supabase project and apply pending migrations:

```bash
npx supabase login
npx supabase link --project-ref your-project-ref
npx supabase db push
```

Only run `db push` against the intended development or deployment project. Review migrations before applying them. Validators are designed to be run after their corresponding migration and every returned row must report `PASS` with `issue_count = 0`.

The repository contains Supabase local configuration, but it does not contain production data or credentials. Developers using a fully local Supabase instance must provide their own seed data and update `.env.development` with the local URL and keys printed by the Supabase CLI.

## Environment-variable rules

- Variables prefixed with `VITE_` are browser-visible. Only public values belong there.
- `GOOGLE_MAPS_API_KEY` is server-only and must be restricted to Places API
  (New). Never expose it through a `VITE_` variable.
- `GEOAPIFY_API_KEY` is an optional server-only key for fallback address autocomplete.
  Create a Geoapify project on the Free plan to use its included daily quota.
- `GOOGLE_PLACES_MONTHLY_LIMIT` defaults to 9,000 and cannot exceed the
  database and server ceiling of 9,300 requests per calendar month.
- `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY` is server-only and must never be exposed through a `VITE_` variable.
- `POSTMARK_SERVER_TOKEN`, webhook secrets and `CRON_SECRET` are server-only.
- Sender addresses must be verified in the configured Postmark server.
- Client email MFA requires the server-only `CLIENT_EMAIL_MFA_SECRET` and the
  `client-email-mfa` Postmark template. Generate the secret with
  `openssl rand -hex 32`; never expose it through a `VITE_` variable.
- `.env`, `.env.development` and other populated environment files are ignored by Git. Commit changes to `.env.example`, never real secrets.

Use the alias configured by `POSTMARK_CLIENT_EMAIL_MFA_TEMPLATE_ALIAS`. The
Postmark template uses the subject `Verify your CultureXe sign-in` and this
flat model:

```json
{
  "recipient_name": "Jane Smith",
  "verification_code": "123456",
  "expires_in_minutes": 10,
  "support_email": "support@culturexe.com"
}
```

## Postmark webhooks

Configure this production endpoint on each Postmark stream used by survey and reminder emails:

```text
https://your-domain.example/api/webhooks/postmark
```

Add `POSTMARK_WEBHOOK_SECRET` as the custom `X-Webhook-Secret` header. Enable Delivery, Open (first open only), Link Click, Bounce, Spam Complaint and Subscription Change. Do not enable message content; the analytics workflow does not require or store email bodies.

## Available commands

All Node and npm commands can be run through the project toolchain with
`mise exec --`, for example `mise exec -- npm run dev`. If the correct Node
version is already active, the shorter `npm ...` form is equivalent.

### Install and run

```bash
# Install the locked dependency versions (preferred for a clean checkout or CI)
npm ci

# Update dependencies from package.json when intentionally changing the lockfile
npm install

# Create the local environment file the first time
cp .env.example .env.development

# Start Vite and the local API adapter
npm run dev

# Create a production build
npm run build

# Serve the completed production build locally
npm run preview
```

The common mise equivalents are:

```bash
mise exec -- npm ci
mise exec -- npm run dev
mise exec -- npm run build
mise exec -- npm run preview
```

### Code quality and tests

```bash
# Run ESLint across the repository
npm run lint

# Run every analytics test suite
npm run test:analytics

# Run individual analytics suites
npm run test:likert
npm run test:quality
npm run test:analytics-export

# Run server-policy tests
npm run test:survey-files
npm run test:reminders
npm run test:invitations
```

### Architecture document

```bash
# Regenerate docs/application.md from the current codebase
npm run docs:architecture

# Regenerate it and fail if the committed document was out of date
npm run docs:architecture:check
```

Commit `docs/application.md` whenever regeneration changes it. Do not edit the
generated file manually.

### Supabase project setup

The examples below use the current Supabase CLI `--remote` syntax. `npx`
downloads or runs the CLI without requiring a global installation.

```bash
# Authenticate the CLI
npx supabase login

# Link this checkout to the intended Supabase project
npx supabase link --project-ref your-project-ref

# Confirm local and remote migration history
npx supabase migration list
```

Always confirm the linked project before a command that targets `--remote`.

### Create and apply a database migration

```bash
# Create an empty timestamped migration
npx supabase migration new descriptive_change_name

# Review which pending migrations would be applied; this changes nothing
npx supabase db push --remote --dry-run

# Apply pending migrations to the linked project
npx supabase db push --remote

# Confirm that migration history now matches
npx supabase migration list
```

Write schema, function, RLS, grant, storage and realtime changes in the new SQL
file under `supabase/migrations/`. Do not make an untracked Dashboard-only
change: if an emergency change is made in the Dashboard, capture it immediately
with `npx supabase db pull --remote` and review the generated migration before
committing it.

### Validate a database migration

Include matching, read-only verification SQL with every new or amended migration.
Share the runnable verification SQL alongside the migration. Run it after
pushing the migration and record where it ran. Every row must return `PASS`
with `issue_count = 0`.

```bash
# Run one validator against the linked project
npx supabase db query --remote --read-only \
  --file supabase/validators/validate_feature_suggestions.sql \
  --output table

# Substitute the matching validator for another migration
npx supabase db query --remote --read-only \
  --file supabase/validators/validate_name_of_change.sql \
  --output table
```

The same validator file can be pasted into the Supabase SQL Editor when CLI
database-query access is unavailable.

### Refresh the committed schema and generated database types

Run these after the migration and validator succeed:

```bash
# Refresh the public-schema snapshot from the linked project
npx supabase db dump --remote --schema public --file supabase/schema.sql

# Refresh generated TypeScript types from the linked project
npx supabase gen types --remote --lang typescript --schema public \
  > supabase/database.types.ts

# Review both generated changes before committing
git diff -- supabase/schema.sql supabase/database.types.ts
```

The schema dump is structure-only; it does not export production records.

### Optional fully local Supabase stack

Docker must be running for these commands.

```bash
# Start local Supabase services
npx supabase start

# Show local URLs, ports and generated keys
npx supabase status

# Rebuild only the local database from migrations and seed data
# WARNING: this deletes data in the local Supabase database.
npx supabase db reset

# Generate a migration from intentional local schema changes
npx supabase db diff --schema public -f descriptive_change_name

# Stop local Supabase services
npx supabase stop
```

Never run `db reset --remote` as part of normal development or deployment.

### Pre-commit and pre-deployment checks

```bash
npm run lint
npm run test:analytics
npm run test:survey-files
npm run test:reminders
npm run test:invitations
npm run build
npm run docs:architecture:check
npx supabase db push --remote --dry-run
```

If the release contains a database migration, apply it and run its matching
validator before releasing frontend or API code that depends on the change.

## Generated architecture documentation

Regenerate the single application architecture document after changing routes, features, APIs, migrations, policies, environment-variable usage or dependencies:

```bash
npm run docs:architecture
```

Verify that the committed document is current:

```bash
npm run docs:architecture:check
```

The generator is [`scripts/architecture/generate.ts`](scripts/architecture/generate.ts). The generated file is [`docs/application.md`](docs/application.md). Do not edit the generated document directly.

## Repository structure

```text
api/                         Vercel server functions and server-only helpers
docs/application.md          Generated application architecture
public/                      Static browser assets
scripts/architecture/        Deterministic architecture generator
shared/                      Code shared by browser and server runtimes
src/components/              Shared application UI
src/features/                Domain-oriented frontend features
src/pages/                   Public and legacy route pages
src/portals/                 Consultant portal composition
supabase/migrations/         Ordered database changes
supabase/validators/         Post-migration security and schema checks
```

## Deployment

The application is deployed on Vercel. Configure the server-only variables from `.env.example` in the Vercel project rather than exposing them to the frontend. `vercel.json` runs `/api/cron/survey-reminders` every five minutes; the scheduled request must use the configured `CRON_SECRET`.

Before deployment, run:

```bash
npm run build
npm run docs:architecture:check
```

Apply and validate any pending Supabase migrations before releasing frontend or API code that depends on them.
