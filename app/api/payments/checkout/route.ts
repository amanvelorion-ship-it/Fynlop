import { randomUUID } from "node:crypto";
import { getAuthenticatedUser } from "../../../../lib/auth";
import { getOrdersByUser, getProduct, getStoreSettings, reserveDodoCheckout } from "../../../../lib/dynamodb";
import { dodoClient, dodoProductId } from "../../../../lib/payments";
import type { Order } from "../../../../types";

export async function POST(request: Request) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) return Response.json({ error: "Sign in before purchasing a book." }, { status: 401 });
    const body = await request.json() as { productIds?: unknown };
    if (!Array.isArray(body.productIds) || !body.productIds.every((id) => typeof id === "string")) {
      return Response.json({ error: "Choose valid books to purchase." }, { status: 400 });
    }
    const productIds = [...new Set(body.productIds as string[])];
    if (productIds.some((id) => id.length > 120)) {
      return Response.json({ error: "Invalid product selection." }, { status: 400 });
    }
    if (!productIds.length || productIds.length > 20) return Response.json({ error: "Choose between 1 and 20 books." }, { status: 400 });
    const [products, existingOrders, settings] = await Promise.all([
      Promise.all(productIds.map(getProduct)), getOrdersByUser(user.id), getStoreSettings(),
    ]);
    if (products.some((product) => !product || product.archived || product.published === false || (!product.file_url && !product.page_images?.length) || !Number.isSafeInteger(product.price_usd_cents) || (product.price_usd_cents ?? 0) <= 0 || (product.discount_price_usd_cents != null && (!Number.isSafeInteger(product.discount_price_usd_cents) || product.discount_price_usd_cents <= 0 || product.discount_price_usd_cents >= product.price_usd_cents!)))) {
      return Response.json({ error: "One or more selected books are unavailable or need an administrator to set a USD price." }, { status: 404 });
    }
    const owned = new Set(existingOrders.filter((order) => order.status === "paid").map((order) => order.product_id));
    if (productIds.some((id) => owned.has(id))) return Response.json({ error: "Your library already contains one or more selected books." }, { status: 409 });

    const mode = settings.payment_mode ?? "test";
    const appUrl = process.env.NEXT_PUBLIC_APP_URL;
    if (!appUrl) throw new Error("NEXT_PUBLIC_APP_URL is not configured.");
    const baseUrl = appUrl.replace(/\/$/, "");
    const paymentClient = dodoClient(mode);
    const productId = dodoProductId(
      mode,
      mode === "live" ? settings.dodo_live_product_id : settings.dodo_product_id,
    );
    const orderIds = productIds.map(() => randomUUID());
    const selected = products as NonNullable<(typeof products)[number]>[];
    const createdAt = new Date().toISOString();
    const orders: Order[] = selected.map((product, index) => ({
      id: orderIds[index], user_id: user.id, product_id: product.id, payment_id: "pending",
      amount: product.discount_price_usd_cents ?? product.price_usd_cents!, currency: "USD", payment_provider: "dodo", payment_mode: mode,
      product_title: product.title, product_cover_image_url: product.cover_image_url,
      status: "created", created_at: createdAt,
    }));
    await reserveDodoCheckout(orders);

    const session = await paymentClient.checkoutSessions.create({
      product_cart: selected.map((product) => ({ product_id: productId, quantity: 1, amount: product.discount_price_usd_cents ?? product.price_usd_cents! })),
      customer: { email: user.email },
      billing_currency: "USD",
      feature_flags: { allow_currency_selection: false },
      return_url: process.env.DODO_PAYMENTS_RETURN_URL || `${baseUrl}/checkout/success`,
      cancel_url: `${baseUrl}/shop`,
      metadata: { user_id: user.id, order_ids: JSON.stringify(orderIds), product_ids: JSON.stringify(productIds) },
    });
    if (!session.checkout_url) throw new Error("Dodo Payments did not return a hosted checkout URL.");
    return Response.json({ checkoutUrl: session.checkout_url });
  } catch (error) {
    console.error("Dodo checkout creation failed:", error);
    if (error instanceof Error && error.name === "TransactionCanceledException") return Response.json({ error: "A checkout for one or more selected books is already in progress. Try again after it completes or expires." }, { status: 409 });
    return Response.json({ error: error instanceof Error ? error.message : "Could not start checkout." }, { status: 503 });
  }
}
