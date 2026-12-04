# FYNLOP — Stories Beyond Reality

A digital comics and books storefront built with Next.js 16, TypeScript, AWS DynamoDB, Cognito and private S3 storage. Hosted checkout and verified payment events use Dodo Payments.

## AWS setup

1. Install dependencies with `npm install`.
2. Configure `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_COGNITO_USER_POOL_ID`, `AWS_COGNITO_CLIENT_ID`, `AWS_S3_BUCKET`, `AWS_SES_FROM_EMAIL`, `ADMIN_EMAIL`, and the four `DYNAMODB_*_TABLE` values in `.env.local`.
3. Run `node scripts/setup-aws.js` to create or reuse the DynamoDB tables, enable TTL cleanup for API rate-limit records, configure the S3 bucket and Cognito resources. The script configures Cognito verification codes to use the branded FYNLOP SES template. Verify the SES sender before testing sign-up; if it wasn't verified yet, rerun setup after verification.
4. Start with `npm run dev`. Register the `ADMIN_EMAIL` address at `/my-library`, verify the emailed code, then sign in at `/admin`.

PDFs stay in private S3 storage. Downloads use short lived signed URLs only after account purchase verification. The in-app reader uses a separate short lived inline URL and stores reading progress in the existing DynamoDB users table. Storefront page totals use the uploaded ordered-image count when available and otherwise fall back to the saved page total for the PDF edition.

Admins can add an optional free-text book category or genre to products. API routes use DynamoDB-backed per-IP limits: 100 general requests, 10 authentication requests and 20 purchase requests per 15-minute window. Welcome and purchase emails are sent through SES; Cognito sends the matching OTP verification template.

### Local and Preview testing

Use `.env.example` as the variable-name template for `.env.local`. Set up separate test AWS resources (including a test S3 bucket and DynamoDB tables) and use test-only credentials; do not point local tests at production data.

For Vercel testing, configure the same required AWS and Cognito variables under **Settings → Environment Variables → Preview**, using isolated test resources and credentials. Preview deployments do not inherit Production variables. Set `NEXT_PUBLIC_APP_URL` to the Preview deployment's public URL and use Dodo test-mode values (`DODO_PAYMENTS_API_KEY`, `DODO_PAYMENTS_WEBHOOK_KEY`, and `DODO_PRODUCT_ID`) only if testing checkout. Redeploy after changing variables. Keep the live Dodo variables unset in Preview.

## Dodo Payments setup

Create one reusable USD Dodo digital product in each Dodo environment and enable its **pay what you want** setting. Dodo only honors the checkout line item `amount` override for products with that setting enabled. The app supplies the selected catalog amount in cents. Checkout sessions are created server side; purchases are only granted when the raw webhook passes Dodo SDK signature verification.

Configure these server-only variables. API keys and webhook signing secrets belong in `.env.local` and Vercel Environment Variables. Product IDs can be entered in Admin → Payments or supplied through environment variables:

- Test: `DODO_PAYMENTS_API_KEY`, `DODO_PAYMENTS_WEBHOOK_KEY` (or `DODO_PAYMENTS_SIGNING_SECRET`), `DODO_PRODUCT_ID`
- Live: `DODO_LIVE_API_KEY`, `DODO_LIVE_WEBHOOK_KEY` (or `DODO_LIVE_SIGNING_SECRET`), `DODO_LIVE_PRODUCT_ID`
- Required: `NEXT_PUBLIC_APP_URL`
- Optional: `DODO_PAYMENTS_RETURN_URL`

Choose test or live mode in Admin → Settings. Add `POST https://<your-domain>/api/payments/webhook` to both Dodo webhook configurations and subscribe to `payment.succeeded`, `payment.failed`, and `refund.succeeded`. The webhook endpoint verifies both configured signing secrets and stores each processed event idempotently.

Dodo account approval, test/live API keys, product IDs and webhook endpoint configuration must be completed in the Dodo dashboard. Dodo checkout may show a customer’s local payment currency depending on account-level provider settings; the FYNLOP catalog remains USD and the checkout is requested as USD with currency selection disabled.

Legacy Razorpay orders are preserved as read-only records.

## USD catalog

Catalog prices use integer USD cents. Existing products with legacy INR prices are preserved, but are intentionally unavailable for checkout until an administrator reviews and sets a USD price. Historical INR order records are retained and marked as legacy by the absence of a `currency` field.

## Checks

```bash
npm run lint
npm run build
```
