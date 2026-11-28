import "server-only";

// Dodo API keys must have Products: Create/Read/Write scope enabled in
// both test and live dashboards before per-book products can be created.
import { dodoClient } from "./payments";
import { putProduct } from "./dynamodb";
import type { PaymentMode } from "./payments";
import type { Product } from "../types";

export async function ensureDodoProductId(
  product: Product,
  mode: PaymentMode,
): Promise<string> {
  const existingId = mode === "live"
    ? product.dodo_live_product_id
    : product.dodo_product_id;
  if (existingId?.trim()) return existingId.trim();

  const paymentClient = dodoClient(mode);
  const amount = product.discount_price_usd_cents ?? product.price_usd_cents;
  if (!Number.isSafeInteger(amount) || (amount ?? 0) <= 0) {
    throw new Error("The book does not have a valid USD price.");
  }
  const createParams = {
    name: product.title,
    description: product.description,
    tax_category: "digital_products",
    price: {
      currency: "USD",
      price: amount!,
      type: "one_time_price",
    },
  } satisfies Parameters<typeof paymentClient.products.create>[0];

  let dodoProductId: string;
  try {
    const dodoProduct = await paymentClient.products.create(createParams);
    dodoProductId = dodoProduct.product_id;
    if (!dodoProductId) throw new Error("Dodo did not return a product ID.");
  } catch (error) {
    console.error("Dodo product API request failed:", error);
    const status = typeof error === "object" && error !== null && "status" in error
      ? Number(error.status)
      : undefined;
    const message = error instanceof Error ? error.message : "Unknown Dodo API error.";
    if (status === 401) {
      throw new Error(`Dodo Payments rejected the ${mode} API key (401). Check that the deployed ${mode} key is valid and matches the selected payment mode.`);
    }
    if (status === 403) {
      throw new Error(`Dodo Payments denied product creation for the ${mode} key (403). Confirm that this key has Products write access in the ${mode} account.`);
    }
    throw new Error(`Dodo product creation failed${status ? ` (${status})` : ""}: ${message}`);
  }

  try {
    await putProduct(
      mode === "live"
        ? { ...product, dodo_live_product_id: dodoProductId }
        : { ...product, dodo_product_id: dodoProductId },
    );
  } catch (error) {
    console.error("Dodo product was created, but its ID could not be saved to DynamoDB:", error);
    throw new Error("Dodo created the product, but Fynlop could not save its ID. Check the products table write permissions.");
  }

  return dodoProductId;
}
