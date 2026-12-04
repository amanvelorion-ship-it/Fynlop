import { randomUUID } from "node:crypto";
import { getAuthenticatedUser } from "../../../../lib/auth";
import {
  cancelPendingReservations,
  getOrdersByUser,
  getProduct,
  recordDodoCheckoutSession,
  reserveDodoCheckout,
} from "../../../../lib/dynamodb";
import { inspectDodoCheckout } from "../../../../lib/dodo-checkout-session";
import { dodoClient } from "../../../../lib/payments";
import { ensureDodoProductId } from "../../../../lib/dodo-product-sync";
import { enforceApiRateLimit } from "../../../../lib/rate-limit";
import type { Order } from "../../../../types";

const checkoutTimeoutMs = 30 * 60 * 1000;

function isPendingCheckout(order: Order): boolean {
  return order.payment_provider === "dodo" && order.status === "created" && order.payment_id === "pending";
}

function isOlderThanTimeout(orders: Order[]): boolean {
  const createdAt = Math.min(...orders.map((order) => Date.parse(order.created_at)));
  return !Number.isFinite(createdAt) || Date.now() - createdAt >= checkoutTimeoutMs;
}

function groupByCheckoutSession(orders: Order[]): Order[][] {
  const groups = new Map<string, Order[]>();
  for (const order of orders) {
    const key = order.checkout_session_id ?? `legacy:${order.id}`;
    const group = groups.get(key) ?? [];
    group.push(order);
    groups.set(key, group);
  }
  return [...groups.values()];
}

async function releaseCheckout(orders: Order[]) {
  await cancelPendingReservations(
    orders[0].user_id,
    orders.map((order) => order.product_id),
    orders.map((order) => order.id),
  );
}

function activeCheckoutResponse(orders: Order[]) {
  return Response.json({
    error: "A checkout for this book is already open.",
    checkoutUrl: orders.find((order) => order.checkout_url)?.checkout_url,
    productId: orders[0].product_id,
  }, { status: 409 });
}

async function clearStaleCheckouts(orders: Order[]): Promise<Set<string>> {
  const pendingOrders = orders.filter(isPendingCheckout);
  const paidProductIds = new Set<string>();
  for (const group of groupByCheckoutSession(pendingOrders)) {
    if (!isOlderThanTimeout(group)) continue;
    const sessionId = group[0].checkout_session_id;
    if (!sessionId) {
      await releaseCheckout(group);
      continue;
    }

    const status = await inspectDodoCheckout(sessionId, group);
    if (status.status === "paid") {
      group.forEach((order) => paidProductIds.add(order.product_id));
      continue;
    } else if (status.status === "expired" || status.canExpire) {
      await releaseCheckout(group);
    }
  }
  return paidProductIds;
}

export async function POST(request: Request) {
  const rateLimitResponse = await enforceApiRateLimit(request, "purchase");
  if (rateLimitResponse) return rateLimitResponse;
  try {
    const appUrl = process.env.NEXT_PUBLIC_APP_URL;
    if (!appUrl) {
      return Response.json(
        { error: "Store checkout is not configured. Please contact support." },
        { status: 500 },
      );
    }
    const baseUrl = appUrl.replace(/\/$/, "");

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

    let existingOrders = await getOrdersByUser(user.id);
    const reconciledPaidProducts = await clearStaleCheckouts(existingOrders);
    existingOrders = await getOrdersByUser(user.id);
    if (productIds.some((id) => reconciledPaidProducts.has(id))) {
      return Response.json({ redirectUrl: `${baseUrl}/my-library`, purchased: true });
    }
    const paidProducts = new Set(existingOrders.filter((order) => order.status === "paid").map((order) => order.product_id));
    if (productIds.some((id) => paidProducts.has(id))) {
      return Response.json({ error: "Your library already contains one or more selected books." }, { status: 409 });
    }

    const pendingForSelection = existingOrders.filter(
      (order) => isPendingCheckout(order) && productIds.includes(order.product_id),
    );
    for (const selectedGroup of groupByCheckoutSession(pendingForSelection)) {
      const sessionId = selectedGroup[0].checkout_session_id;
      const group = sessionId
        ? existingOrders.filter((order) => isPendingCheckout(order) && order.checkout_session_id === sessionId)
        : selectedGroup;
      if (!sessionId) return activeCheckoutResponse(group);

      const status = await inspectDodoCheckout(sessionId, group);
      if (status.status === "paid") {
        return Response.json({ redirectUrl: `${baseUrl}/my-library`, purchased: true });
      }
      if (status.status === "expired") {
        await releaseCheckout(group);
        continue;
      }
      return activeCheckoutResponse(group);
    }

    existingOrders = await getOrdersByUser(user.id);
    const owned = new Set(existingOrders.filter((order) => order.status === "paid").map((order) => order.product_id));
    if (productIds.some((id) => owned.has(id))) {
      return Response.json({ redirectUrl: `${baseUrl}/my-library`, purchased: true });
    }

    const products = await Promise.all(productIds.map(getProduct));
    if (products.some((product) =>
      !product ||
      product.archived ||
      product.published === false ||
      (!product.file_url && !product.page_images?.length) ||
      !Number.isSafeInteger(product.price_usd_cents) ||
      (product.price_usd_cents ?? 0) <= 0 ||
      (product.discount_price_usd_cents != null &&
        (!Number.isSafeInteger(product.discount_price_usd_cents) ||
          product.discount_price_usd_cents <= 0 ||
          product.discount_price_usd_cents >= product.price_usd_cents!)),
    )) {
      return Response.json({ error: "One or more selected books are unavailable or need an administrator to set a USD price." }, { status: 404 });
    }

    const paymentClient = dodoClient();
    const orderIds = productIds.map(() => randomUUID());
    const selected = products as NonNullable<(typeof products)[number]>[];
    const dodoProductIds = await Promise.all(selected.map((product) => ensureDodoProductId(product)));
    const createdAt = new Date().toISOString();
    const orders: Order[] = selected.map((product, index) => ({
      id: orderIds[index],
      user_id: user.id,
      product_id: product.id,
      payment_id: "pending",
      amount: product.discount_price_usd_cents ?? product.price_usd_cents!,
      currency: "USD",
      payment_provider: "dodo",
      product_title: product.title,
      product_cover_image_url: product.cover_image_url,
      status: "created",
      created_at: createdAt,
    }));

    try {
      await reserveDodoCheckout(orders);
    } catch (error) {
      if (error instanceof Error && error.name === "TransactionCanceledException") {
        const latestOrders = await getOrdersByUser(user.id);
        const pending = latestOrders.find(
          (order) => isPendingCheckout(order) && productIds.includes(order.product_id),
        );
        if (pending?.checkout_url) return activeCheckoutResponse([pending]);
        return Response.json({
          error: "A checkout for one or more selected books is already being prepared. Please retry shortly.",
        }, { status: 409 });
      }
      throw error;
    }

    let session: Awaited<ReturnType<typeof paymentClient.checkoutSessions.create>>;
    try {
      session = await paymentClient.checkoutSessions.create({
        product_cart: selected.map((product, index) => ({
          product_id: dodoProductIds[index],
          quantity: 1,
          amount: product.discount_price_usd_cents ?? product.price_usd_cents!,
        })),
        customer: { email: user.email },
        billing_currency: "USD",
        feature_flags: { allow_currency_selection: false },
        return_url: process.env.DODO_PAYMENTS_RETURN_URL || `${baseUrl}/checkout/success`,
        cancel_url: `${baseUrl}/shop`,
        metadata: { user_id: user.id, order_ids: JSON.stringify(orderIds), product_ids: JSON.stringify(productIds) },
      });
    } catch (dodoError) {
      await releaseCheckout(orders);
      throw dodoError;
    }
    if (!session.checkout_url) {
      await releaseCheckout(orders);
      throw new Error("Dodo Payments did not return a hosted checkout URL.");
    }

    try {
      await recordDodoCheckoutSession(orders, session.session_id, session.checkout_url);
    } catch (error) {
      await releaseCheckout(orders);
      throw error;
    }
    return Response.json({ checkoutUrl: session.checkout_url });
  } catch (error) {
    console.error("Dodo checkout creation or recovery failed:", error);
    if (error instanceof Error && error.name === "TransactionCanceledException") {
      return Response.json({ error: "Checkout status changed while processing. Please retry." }, { status: 409 });
    }
    return Response.json({ error: error instanceof Error ? error.message : "Could not start checkout." }, { status: 503 });
  }
}
