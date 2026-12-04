# FYNLOP — Stories Beyond Reality

A digital comics and books storefront built with Next.js 16, TypeScript, AWS DynamoDB, Cognito and private S3 storage. Hosted checkout and verified payment events use Dodo Payments.

## AWS setup

1. Install dependencies with `npm install`.
2. Configure `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_COGNITO_USER_POOL_ID`, `AWS_COGNITO_CLIENT_ID`, `AWS_S3_BUCKET`, `AWS_SES_FROM_EMAIL`, `ADMIN_EMAIL`, and the four `DYNAMODB_*_TABLE` values in `.env.local`.
3. Run `node scripts/setup-aws.js` to create or reuse the DynamoDB tables, enable TTL cleanup for API rate-limit records, configure the S3 bucket and Cognito resources. The script configures Cognito verification codes to use the branded FYNLOP SES template. Verify the SES sender before testing sign-up; if it wasn't verified yet, rerun setup after verification.
4. Start with `npm run dev`. Register the `ADMIN_EMAIL` address at `/my-library`, verify the emailed code, then sign in at `/admin`.

PDFs stay in private S3 storage. Downloads use short lived signed URLs only after account purchase verification. The in-app reader uses a separate short lived inline URL and stores reading progress in the existing DynamoDB users table. Storefront page totals use the uploaded ordered-image count when available and otherwise fall back to the saved page total for the PDF edition.

Admins can add an optional free-text book category or genre to products. API routes use DynamoDB-backed per-IP limits: 100 general requests, 10 authentication requests and 20 purchase requests per 15-minute window. Welcome and purchase emails are sent through SES; Cognito sends the matching OTP verification template.

### Vercel environments

Configure environment variables in **Vercel → Project Settings → Environment Variables**; Vercel does not use a committed `.env.production` file. Keep all credentials server-only and scope production values to the Production environment. Vercel sets `NODE_ENV=production` for production deployments.

For the production AWS backend, configure `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_COGNITO_USER_POOL_ID`, `AWS_COGNITO_CLIENT_ID`, `AWS_S3_BUCKET`, `AWS_SES_FROM_EMAIL`, `ADMIN_EMAIL`, `DYNAMODB_PRODUCTS_TABLE`, `DYNAMODB_ORDERS_TABLE`, `DYNAMODB_USERS_TABLE`, and `DYNAMODB_SETTINGS_TABLE`. These are the variable names used by this app; the four DynamoDB tables cannot be replaced with a single `DYNAMODB_TABLE_NAME`.

Preview deployments do not inherit Production variables. Configure them separately and set `DODO_PAYMENTS_ENVIRONMENT=test` with Dodo test credentials to run sandbox checkouts.

## Dodo Payments setup

The app selects Dodo's test or live API using server-side deployment configuration. It creates a USD digital product for each catalog item on first checkout and saves separate test/live product IDs to DynamoDB. Dodo honors the checkout line item `amount` override only when the product has **pay what you want** enabled. Checkout sessions are created server side; purchases are granted only after webhook signature verification.

Set `DODO_PAYMENTS_ENVIRONMENT` to `test` or `live` in the deployment environment. It defaults to `test`; selecting `live` is rejected outside a production deployment. Configure the matching credentials in Vercel (or a local, ignored `.env.local`):

- `DODO_PAYMENTS_TEST_API_KEY` and `DODO_PAYMENTS_TEST_WEBHOOK_SECRET` — Dodo test credentials
- `DODO_PAYMENTS_LIVE_API_KEY` and `DODO_PAYMENTS_LIVE_WEBHOOK_SECRET` — Dodo live credentials
- `NEXT_PUBLIC_APP_URL` — production app URL, for example `https://app.fynlop.com`
- `DODO_PAYMENTS_RETURN_URL` — optional checkout return URL

For local development or preview deployments, use Dodo's **test-mode** webhook URL and signing secret. For the live deployment, configure `POST https://app.fynlop.com/api/webhooks/dodo` with the live signing secret and subscribe to `payment.succeeded`, `payment.failed`, `payment.cancelled`, `checkout.expired`, and `refund.succeeded` where available. Each processed event is signature-verified and stored idempotently.

Checkout sessions are saved with their hosted URL and checked against Dodo before retrying. Customers can resume an open session; unpaid sessions with no payment status are released locally after 30 minutes. The installed Dodo SDK does not expose a hosted-session cancellation endpoint, so the app does not pretend to cancel an active Dodo checkout.

Use separate staging AWS resources for test deployments (DynamoDB tables, Cognito pool, and S3 bucket). Test webhooks update orders and grant library access in the configured AWS account, so sharing production AWS resources would mix test purchases with live customer data. Live credentials may also use the existing `DODO_PAYMENTS_API_KEY` and `DODO_WEBHOOK_SECRET` names for compatibility, but the explicit `*_LIVE_*` variables are preferred.

Dodo account approval, live API key, webhook secret, and webhook endpoint configuration must be completed in the Dodo dashboard. Dodo checkout may show a customer’s local payment currency depending on account-level provider settings; the FYNLOP catalog remains USD and the checkout is requested as USD with currency selection disabled.

Legacy Razorpay orders are preserved as read-only records.

## USD catalog

Catalog prices use integer USD cents. Existing products with legacy INR prices are preserved, but are intentionally unavailable for checkout until an administrator reviews and sets a USD price. Historical INR order records are retained and marked as legacy by the absence of a `currency` field.

## Checks

```bash
npm run lint
npm run build
```
