# CultureXe API

This directory is reserved for server-only Vercel functions.

Each API capability should be grouped by business domain instead of being added
to one large router or controller:

```text
api/
  auth/
  organisations/
  surveys/
  reports/
  notifications/
  _shared/
```

Files inside `api/` are already HTTP routes on Vercel. For example,
`api/surveys/send.ts` becomes `/api/surveys/send`, so an additional `routes/`
directory is unnecessary.

Use `api/_shared/` for server-only utilities such as authentication checks,
Supabase admin clients, validation, and response helpers. Never import these
modules into the browser application under `src/`.

Supabase Edge Functions remain under `supabase/functions/`. Before adding a new
backend operation, choose one runtime for that complete operation; do not split
the same workflow between a Vercel function and a Supabase Edge Function.

The issue-reporting routes at `/api/bug-reports` and `/api/feature-requests`
also expect these server-only variables in Vercel:

```text
POSTMARK_BUG_RECEIPT_TEMPLATE_ALIAS=bug-report-receipt
POSTMARK_BUG_STATUS_TEMPLATE_ALIAS=bug-report-status
POSTMARK_FEATURE_RECEIPT_TEMPLATE_ALIAS=feature-request-receipt
POSTMARK_FEATURE_STATUS_TEMPLATE_ALIAS=feature-request-status
FEATURE_REQUEST_TO_EMAIL=support@culturexe.com
POSTMARK_FROM_SUPPORT=support@culturexe.com
BUG_REPORT_TO_EMAIL=support@culturexe.com
```

It uses the existing `POSTMARK_SERVER_TOKEN`, Supabase service credentials and
optional `POSTMARK_STREAM_SUPPORT`. None of these values belong in `VITE_*`
variables or browser code.

Survey engagement webhooks use:

```text
POSTMARK_WEBHOOK_SECRET=<a random server-only secret>
```

Configure `/api/webhooks/postmark` as a webhook on every Postmark message stream
used by `POSTMARK_STREAM_SURVEYS` and `POSTMARK_STREAM_REMINDERS`. Add the same
secret as the custom `X-Webhook-Secret` request header and enable Delivery,
Open (first open only), Click, Bounce, Spam Complaint and Subscription Change.
The endpoint stores only scoped event counts and safe status fields; it does not
store recipient addresses, message bodies, survey links, tokens, IP addresses or
raw webhook payloads.
