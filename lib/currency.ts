export function formatUsdCents(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents < 0) return "Price pending";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

export function formatAdminMoney(cents: number, currency: "USD" | "INR" = "USD"): string {
  if (currency === "INR") {
    // Legacy INR orders stored whole rupees (not paise). Do not divide by 100.
    if (cents > 100000) {
      console.warn("formatAdminMoney: suspiciously large INR value, verify this is whole rupees not paise:", cents);
    }
    return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 2 }).format(cents);
  }
  return formatUsdCents(cents);
}

export function formatAdminAxisMoney(cents: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(cents / 100);
}

export function parseUsdCents(value: string): number | null {
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(value.trim())) return null;
  const [whole, fraction = ""] = value.trim().split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}
