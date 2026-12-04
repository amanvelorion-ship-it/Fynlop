import "server-only";
import DodoPayments from "dodopayments";

type DodoMode = "test" | "live";

function getDodoMode(): DodoMode {
  const configuredMode = process.env.DODO_PAYMENTS_ENVIRONMENT?.trim().toLowerCase() || "test";
  if (configuredMode !== "test" && configuredMode !== "live") {
    throw new Error('DODO_PAYMENTS_ENVIRONMENT must be either "test" or "live".');
  }
  if (
    configuredMode === "live" &&
    (process.env.NODE_ENV !== "production" ||
      (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production"))
  ) {
    throw new Error("Live Dodo Payments are available only in production deployments.");
  }
  return configuredMode;
}

function getCredential(mode: DodoMode, kind: "api" | "webhook"): string | undefined {
  if (mode === "test") {
    return kind === "api"
      ? process.env.DODO_PAYMENTS_TEST_API_KEY
      : process.env.DODO_PAYMENTS_TEST_WEBHOOK_SECRET;
  }

  if (kind === "api") {
    return process.env.DODO_PAYMENTS_LIVE_API_KEY || process.env.DODO_PAYMENTS_API_KEY;
  }
  return process.env.DODO_PAYMENTS_LIVE_WEBHOOK_SECRET || process.env.DODO_WEBHOOK_SECRET;
}

export function dodoEnvironment(): "test_mode" | "live_mode" {
  return getDodoMode() === "test" ? "test_mode" : "live_mode";
}

export function dodoClient() {
  const mode = getDodoMode();
  const bearerToken = getCredential(mode, "api");
  if (!bearerToken) throw new Error(`Dodo Payments ${mode} API key is not configured.`);
  return new DodoPayments({
    bearerToken,
    environment: mode === "test" ? "test_mode" : "live_mode",
  });
}

export function dodoWebhookKey() {
  const mode = getDodoMode();
  const key = getCredential(mode, "webhook");
  if (!key) throw new Error(`Dodo Payments ${mode} webhook secret is not configured.`);
  return key;
}
