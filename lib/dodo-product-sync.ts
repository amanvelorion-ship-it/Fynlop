import "server-only";

// The live Dodo API key must have Products: Create/Read/Write scope enabled.
import { dodoClient, dodoEnvironment } from "./payments";
import { putProduct } from "./dynamodb";
import type { Product } from "../types";

export async function ensureDodoProductId(product: Product): Promise<string> {
  const productIdField = dodoEnvironment() === "test_mode"
    ? "dodo_test_product_id"
    : "dodo_live_product_id";
  const existingId = product[productIdField];
  if (existingId?.trim()) return existingId.trim();

  const paymentClient = dodoClient();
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
      throw new Error("Dodo Payments rejected the live API key (401). Check the production key configured in Vercel.");
    }
    if (status === 403) {
      throw new Error("Dodo Payments denied product creation (403). Confirm that the live key has Products write access.");
    }
    throw new Error(`Dodo product creation failed${status ? ` (${status})` : ""}: ${message}`);
  }

  try {
    await putProduct({ ...product, [productIdField]: dodoProductId });
  } catch (error) {
    console.error("Dodo product was created, but its ID could not be saved to DynamoDB:", error);
    throw new Error("Dodo created the product, but Fynlop could not save its ID. Check the products table write permissions.");
  }

  return dodoProductId;
}
