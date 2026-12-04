import "server-only";

import { getOrderById, getUser, settleDodoEvent } from "./dynamodb";
import { dodoClient } from "./payments";
import { sendPurchaseSuccessEmail } from "./ses";
import type { Order } from "../types";

export type ExistingDodoCheckoutStatus =
  | { status: "active"; canExpire: boolean }
  | { status: "expired" }
  | { status: "paid" };

function metadataString(metadata: unknown, key: string): string | undefined {
  if (typeof metadata !== "object" || metadata === null || !(key in metadata)) return undefined;
  const value = (metadata as Record<string, unknown>)[key];
  return typeof value === "string" ? value : undefined;
}

function metadataIds(metadata: unknown, key: string): string[] | undefined {
  const value = metadataString(metadata, key);
  if (!value) return undefined;
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) && parsed.every((id) => typeof id === "string")
      ? parsed
      : undefined;
  } catch {
    return undefined;
  }
}

export async function inspectDodoCheckout(
  sessionId: string,
  orders: Order[],
): Promise<ExistingDodoCheckoutStatus> {
  const client = dodoClient();
  const session = await client.checkoutSessions.retrieve(sessionId);
  if (session.id !== sessionId) {
    throw new Error("Dodo returned a different checkout session than the pending Fynlop order.");
  }
  if (session.payment_status === "failed" || session.payment_status === "cancelled") {
    return { status: "expired" };
  }
  if (session.payment_status !== "succeeded") {
    return { status: "active", canExpire: session.payment_status == null };
  }
  if (!session.payment_id) {
    throw new Error("Dodo reported a completed checkout without a payment ID.");
  }

  const payment = await client.payments.retrieve(session.payment_id);
  if (payment.status === "failed" || payment.status === "cancelled") {
    return { status: "expired" };
  }
  if (payment.status !== "succeeded") {
    return { status: "active", canExpire: false };
  }

  const userId = orders[0]?.user_id;
  const orderIds = metadataIds(payment.metadata, "order_ids");
  const productIds = metadataIds(payment.metadata, "product_ids");
  const metadataUserId = metadataString(payment.metadata, "user_id");
  const orderById = new Map(orders.map((order) => [order.id, order]));
  const orderedOrders = orderIds?.map((id) => orderById.get(id));
  const resolvedOrders = orderedOrders?.filter((order): order is Order => order !== undefined);

  if (
    !userId ||
    metadataUserId !== userId ||
    !orderIds ||
    orderIds.length === 0 ||
    new Set(orderIds).size !== orderIds.length ||
    !productIds ||
    orderIds.length !== orders.length ||
    productIds.length !== orderIds.length ||
    resolvedOrders?.length !== orderIds.length ||
    !resolvedOrders?.every((order, index) =>
      order.user_id === userId &&
      order.payment_provider === "dodo" &&
      order.product_id === productIds[index],
    ) ||
    payment.payment_provider !== "dodo" ||
    payment.currency !== "USD" ||
    !Number.isSafeInteger(payment.total_amount) ||
    payment.total_amount < orders.reduce((total, order) => total + order.amount, 0) ||
    (payment.checkout_session_id && payment.checkout_session_id !== sessionId)
  ) {
    throw new Error("Dodo checkout details do not match the pending Fynlop order.");
  }

  const settled = await settleDodoEvent({
    eventId: `checkout-reconcile:${sessionId}:${payment.payment_id}`,
    eventType: "checkout.session.reconciled",
    userId,
    orderIds,
    productIds,
    paymentId: payment.payment_id,
    status: "paid",
  });
  if (settled) {
    const user = await getUser(userId);
    if (user?.email && resolvedOrders.length) {
      try {
        await sendPurchaseSuccessEmail(user.email, resolvedOrders);
      } catch (error) {
        console.error("Could not send purchase confirmation email:", error);
      }
    }
  } else {
    const currentOrders = await Promise.all(orderIds.map((id) => getOrderById(id)));
    if (!currentOrders.every((order) => order?.status === "paid" && order.payment_id === payment.payment_id)) {
      throw new Error("Dodo reports this checkout as paid, but Fynlop could not confirm the purchase.");
    }
  }

  return { status: "paid" };
}
