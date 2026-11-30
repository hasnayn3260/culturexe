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
- `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY` is server-only and must never be exposed through a `VITE_` variable.
- `POSTMARK_SERVER_TOKEN`, webhook secrets and `CRON_SECRET` are server-only.
- Sender addresses must be verified in the configured Postmark server.
- `.env`, `.env.development` and other populated environment files are ignored by Git. Commit changes to `.env.example`, never real secrets.

## Postmark webhooks

Configure this production endpoint on each Postmark stream used by survey and reminder emails:

```text
https://your-domain.example/api/webhooks/postmark
```

Add `POSTMARK_WEBHOOK_SECRET` as the custom `X-Webhook-Secret` header. Enable Delivery, Open (first open only), Link Click, Bounce, Spam Complaint and Subscription Change. Do not enable message content; the analytics workflow does not require or store email bodies.

## Available commands

```bash
# Start Vite and the local API adapter
npm run dev

# Create and preview a production build
npm run build
npm run preview

# Run ESLint
npm run lint

# Run analytics unit tests
npm run test:analytics

# Run individual server policy tests
npm run test:survey-files
npm run test:reminders
npm run test:invitations
```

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
