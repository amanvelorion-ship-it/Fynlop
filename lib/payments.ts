import "server-only";
import DodoPayments from "dodopayments";

export type PaymentMode = "test" | "live";

export function dodoClient(mode: PaymentMode) {
  const bearerToken = mode === "live"
    ? process.env.DODO_LIVE_API_KEY
    : process.env.DODO_PAYMENTS_API_KEY;
  if (!bearerToken) throw new Error(`Dodo Payments ${mode} API key is not configured.`);
  return new DodoPayments({ bearerToken, environment: mode === "live" ? "live_mode" : "test_mode" });
}

export function dodoProductId(mode: PaymentMode, configuredId?: string) {
  const id = configuredId?.trim() || (mode === "live" ? process.env.DODO_LIVE_PRODUCT_ID : process.env.DODO_PRODUCT_ID);
  if (!id) throw new Error(`Dodo Payments ${mode} product ID is not configured.`);
  return id;
}

export function dodoWebhookKey(mode: PaymentMode) {
  const key = mode === "live"
    ? process.env.DODO_LIVE_WEBHOOK_KEY || process.env.DODO_LIVE_SIGNING_SECRET
    : process.env.DODO_PAYMENTS_WEBHOOK_KEY || process.env.DODO_PAYMENTS_SIGNING_SECRET;
  if (!key) throw new Error(`Dodo Payments ${mode} webhook key is not configured.`);
  return key;
}
