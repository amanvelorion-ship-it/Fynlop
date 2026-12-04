import DodoPayments from "dodopayments";
import { getOrderById, getUser, settleDodoEvent } from "../../../../lib/dynamodb";
import { dodoEnvironment, dodoWebhookKey } from "../../../../lib/payments";
import { sendPurchaseFailureEmail, sendPurchaseSuccessEmail } from "../../../../lib/ses";
import { enforceApiRateLimit } from "../../../../lib/rate-limit";
import type { Order } from "../../../../types";

type DodoEvent = { type?: string; data?: Record<string, unknown> };

export async function POST(request: Request) {
  const rateLimitResponse = await enforceApiRateLimit(request, "general");
  if (rateLimitResponse) return rateLimitResponse;
  const eventId = request.headers.get("webhook-id");
  const signature = request.headers.get("webhook-signature");
  const timestamp = request.headers.get("webhook-timestamp");
  if (!eventId || !signature || !timestamp) return Response.json({ error: "Missing webhook signature headers." }, { status: 400 });
  const rawBody = await request.text();
  try {
    const headers = { "webhook-id": eventId, "webhook-signature": signature, "webhook-timestamp": timestamp };
    const client = new DodoPayments({
      webhookKey: dodoWebhookKey(),
      environment: dodoEnvironment(),
    });
    let event: DodoEvent;
    try {
      event = client.webhooks.unwrap(rawBody, { headers }) as unknown as DodoEvent;
    } catch (error) {
      console.error("Dodo webhook signature verification failed:", {
        eventId,
        error: error instanceof Error ? error.message : "verification failed",
      });
      return Response.json({ error: "Invalid webhook signature." }, { status: 401 });
    }
    console.info("Dodo webhook received:", { eventId, eventType: event.type });
    const data = event.data ?? {};
    const paymentId = typeof data.payment_id === "string" ? data.payment_id : "";

    if (event.type === "payment.cancelled" || event.type === "checkout.expired") {
      const metadata = data.metadata as Record<string, unknown> | undefined;
      const userId = typeof metadata?.user_id === "string" ? metadata.user_id : "";
      let orderIds: string[] = [];
      let productIds: string[] = [];
      try { orderIds = JSON.parse(String(metadata?.order_ids ?? "[]")) as string[]; } catch { /* rejected below */ }
      try { productIds = JSON.parse(String(metadata?.product_ids ?? "[]")) as string[]; } catch { /* rejected below */ }
      if (
        !userId ||
        !orderIds.length ||
        orderIds.length !== productIds.length ||
        !orderIds.every((id) => typeof id === "string") ||
        !productIds.every((id) => typeof id === "string")
      ) {
        console.error("Dodo checkout termination event has incomplete metadata:", { eventId, eventType: event.type });
        return Response.json({ received: true, ignored: true });
      }
      const currentOrders = await Promise.all(orderIds.map((id) => getOrderById(id)));
      const expected = currentOrders.filter((order): order is Order =>
        order !== null &&
        order.user_id === userId &&
        order.payment_provider === "dodo" &&
        (order.status === "created" || (order.status === "failed" && order.payment_id === "checkout_failed")),
      );
      if (
        expected.length !== orderIds.length ||
        expected.some((order, index) => order.product_id !== productIds[index])
      ) {
        console.warn("Dodo checkout termination event did not match pending orders:", { eventId, eventType: event.type });
        return Response.json({ received: true, ignored: true });
      }
      await settleDodoEvent({
        eventId,
        eventType: event.type,
        userId,
        orderIds,
        productIds,
        paymentId: "checkout_failed",
        status: "failed",
      });
      return Response.json({ received: true });
    }

    if (!paymentId) return Response.json({ received: true, ignored: true });

    if (event.type === "payment.succeeded" || event.type === "payment.failed") {
      const metadata = data.metadata as Record<string, unknown> | undefined;
      const userId = typeof metadata?.user_id === "string" ? metadata.user_id : "";
      let orderIds: string[] = [];
      let productIds: string[] = [];
      let expected: Order[] = [];
      try { orderIds = JSON.parse(String(metadata?.order_ids ?? "[]")) as string[]; } catch { /* rejected below */ }
      try { productIds = JSON.parse(String(metadata?.product_ids ?? "[]")) as string[]; } catch { /* rejected below */ }
      if (!userId || !orderIds.length || orderIds.length !== productIds.length || !orderIds.every((id) => typeof id === "string") || !productIds.every((id) => typeof id === "string")) {
        console.error("Dodo payment webhook has incomplete order metadata:", { eventId, paymentId, eventType: event.type });
        return Response.json({ error: "Payment metadata is incomplete." }, { status: 400 });
      }
      if (event.type === "payment.succeeded") {
        if (data.currency !== "USD" || !Number.isSafeInteger(data.total_amount)) {
          console.error("Dodo payment webhook has an invalid amount or currency:", { eventId, paymentId, currency: data.currency, totalAmount: data.total_amount });
          return Response.json({ error: "Payment amount or currency is invalid." }, { status: 400 });
        }
        const orderResults = await Promise.all(orderIds.map(id => getOrderById(id)));
        expected = orderResults.filter((o): o is Order =>
          o !== null &&
          o.user_id === userId &&
          (o.status === "created" || (o.status === "failed" && o.payment_id === "checkout_failed")) &&
          o.payment_provider === "dodo",
        );
        const subtotal = expected.reduce((sum, o) => sum + (o.amount ?? 0), 0);
        if (expected.length !== orderIds.length || expected.some((order, index) => order.product_id !== productIds[index]) || (data.total_amount as number) < subtotal) {
          console.error("Dodo payment does not match its Fynlop order:", { eventId, paymentId, expectedOrders: orderIds.length, foundOrders: expected.length, currency: data.currency, totalAmount: data.total_amount, expectedSubtotal: subtotal });
          return Response.json({ error: "Payment does not match the pending order." }, { status: 400 });
        }
      } else {
        const orderResults = await Promise.all(orderIds.map((id) => getOrderById(id)));
        expected = orderResults.filter((order): order is Order =>
          order !== null &&
          order.user_id === userId &&
          (order.status === "created" || (order.status === "failed" && order.payment_id === "checkout_failed")) &&
          order.payment_provider === "dodo",
        );
      }
      const settled = await settleDodoEvent({ eventId, eventType: event.type, userId, orderIds, productIds, paymentId, status: event.type === "payment.succeeded" ? "paid" : "failed" });
      if (!settled) {
        return Response.json({ received: true, duplicate: true });
      }
      if (settled && event.type === "payment.succeeded") {
        const userRecord = await getUser(userId);
        if (userRecord?.email && expected.length) {
          try {
            await sendPurchaseSuccessEmail(userRecord.email, expected);
          } catch (error) {
            console.error("Could not send purchase confirmation email:", error);
          }
        }
      } else if (settled && event.type === "payment.failed") {
        const userRecord = await getUser(userId);
        if (userRecord?.email && expected.length) {
          const reason = [data.failure_message, data.failure_reason, data.error_message]
            .find((value): value is string => typeof value === "string" && value.trim().length > 0)
            ?? "The payment could not be completed. Please check your payment details and try again.";
          try {
            await sendPurchaseFailureEmail(userRecord.email, expected, reason);
          } catch (error) {
            console.error("Could not send purchase failure email:", error);
          }
        }
      }
    } else if (event.type === "refund.succeeded") {
      const metadata = data.metadata as Record<string, unknown> | undefined;
      let affected: Order[] = [];
      if (metadata?.order_ids && metadata?.user_id) {
        try {
          const ids = JSON.parse(String(metadata.order_ids)) as string[];
          const refundUserId = String(metadata.user_id);
          affected = (await Promise.all(ids.map(id => getOrderById(id))))
            .filter((o): o is Order =>
              o !== null &&
              o.user_id === refundUserId &&
              o.payment_id === paymentId &&
              (o.status === "paid" || o.status === "refunding"),
            );
          if (affected.length) {
            const settled = await settleDodoEvent({ eventId, eventType: event.type, userId: refundUserId, orderIds: affected.map((order) => order.id), paymentId, status: "refunded" });
            if (!settled) {
              return Response.json({ received: true, duplicate: true });
            }
          }
        } catch (error) {
          console.error("refund.succeeded: invalid refund metadata:", error);
        }
      }
      if (!affected.length) {
        console.warn("refund.succeeded: no matching orders found for payment", paymentId);
        return Response.json({ received: true, ignored: true });
      }
    }
    return Response.json({ received: true });
  } catch (error) {
    console.error("Dodo webhook verification or processing failed:", error);
    return Response.json({ error: "Webhook event processing failed." }, { status: 500 });
  }
}
