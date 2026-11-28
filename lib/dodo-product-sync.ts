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

  try {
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
    const dodoProduct = await paymentClient.products.create(createParams);
    const dodoProductId = dodoProduct.product_id;
    if (!dodoProductId) throw new Error("Dodo did not return a product ID.");

    await putProduct(
      mode === "live"
        ? { ...product, dodo_live_product_id: dodoProductId }
        : { ...product, dodo_product_id: dodoProductId },
    );
    return dodoProductId;
  } catch (error) {
    console.error("Dodo product registration failed:", error);
    throw new Error("Could not register this book with the payment provider.");
  }
}
