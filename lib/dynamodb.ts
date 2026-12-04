import "server-only";

import {
  DeleteCommand,
  GetCommand,
  PutCommand,
  QueryCommand,
  ScanCommand,
  TransactWriteCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { dynamo, tableNames } from "./aws-config";
import type {
  Order,
  Product,
  User,
} from "../types";

const productKey = (id: string) => ({ PK: "PRODUCT", SK: id });
const userKey = (id: string) => ({ PK: `USER#${id}`, SK: "PROFILE" });
const orderKey = (userId: string, id: string) => ({
  PK: `USER#${userId}`,
  SK: `ORDER#${id}`,
});

function withoutKeys<T>(item: Record<string, unknown>): T {
  const value = { ...item };
  delete value.PK;
  delete value.SK;
  return value as T;
}

function withoutProductKeys(item: Record<string, unknown>): Product {
  const value = { ...item };
  delete value.PK;
  delete value.SK;
  // price_usd is a legacy field (pre-USD-cents migration). Conversion is
  // handled here for backward compatibility. New products always use price_usd_cents.
  if (!Number.isSafeInteger(value.price_usd_cents) && typeof value.price_usd === "number" && Number.isFinite(value.price_usd)) {
    value.price_usd_cents = Math.round(value.price_usd * 100);
  }
  return value as Product;
}

async function scanAll<T>(
  tableName: string,
  consistentRead = false,
  filterExpression?: string,
  expressionAttributeValues?: Record<string, unknown>,
): Promise<T[]> {
  const items: T[] = [];
  let ExclusiveStartKey: Record<string, unknown> | undefined;
  do {
    const result = await dynamo.send(
      new ScanCommand({
        TableName: tableName,
        ExclusiveStartKey,
        ConsistentRead: consistentRead,
        ...(filterExpression
          ? { FilterExpression: filterExpression, ExpressionAttributeValues: expressionAttributeValues }
          : {}),
      }),
    );
    items.push(...(result.Items || []).map((item) => withoutKeys<T>(item)));
    ExclusiveStartKey = result.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return items;
}

export async function getProducts(): Promise<Product[]> {
  const products: Product[] = [];
  let ExclusiveStartKey: Record<string, unknown> | undefined;
  do {
    const result = await dynamo.send(
      new QueryCommand({
        TableName: tableNames.products,
        KeyConditionExpression: "PK = :pk",
        ExpressionAttributeValues: { ":pk": "PRODUCT" },
        ExclusiveStartKey,
      }),
    );
    products.push(...(result.Items || []).map(withoutProductKeys));
    ExclusiveStartKey = result.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return products.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function getProduct(id: string): Promise<Product | null> {
  const result = await dynamo.send(
    new GetCommand({
      TableName: tableNames.products,
      Key: productKey(id),
    }),
  );
  return result.Item ? withoutProductKeys(result.Item) : null;
}

export async function putProduct(product: Product, createOnly = false): Promise<void> {
  const item = { ...product } as Product & { price_usd?: unknown };
  delete item.price_usd;
  await dynamo.send(
    new PutCommand({
      TableName: tableNames.products,
      Item: { ...item, ...productKey(product.id) },
      ...(createOnly ? { ConditionExpression: "attribute_not_exists(PK)" } : {}),
    }),
  );
}

export async function deleteProduct(id: string): Promise<void> {
  await dynamo.send(
    new DeleteCommand({
      TableName: tableNames.products,
      Key: productKey(id),
      ConditionExpression: "attribute_exists(PK)",
    }),
  );
}

export async function getOrders(): Promise<Order[]> {
  const orders = await scanAll<Order>(
    tableNames.orders,
    false,
    "begins_with(SK, :sk)",
    { ":sk": "ORDER#" },
  );
  return orders.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function hasProductOrderHistory(productId: string): Promise<boolean> {
  let ExclusiveStartKey: Record<string, unknown> | undefined;
  do {
    const result = await dynamo.send(
      new ScanCommand({
        TableName: tableNames.orders,
        FilterExpression: "begins_with(SK, :sk) AND product_id = :productId",
        ExpressionAttributeValues: {
          ":sk": "ORDER#",
          ":productId": productId,
        },
        ProjectionExpression: "PK",
        Limit: 100,
        ExclusiveStartKey,
      }),
    );
    if (result.Items?.length) return true;
    ExclusiveStartKey = result.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return false;
}

export async function getOrdersByUser(userId: string): Promise<Order[]> {
  const orders: Order[] = [];
  let ExclusiveStartKey: Record<string, unknown> | undefined;
  do {
    const result = await dynamo.send(
      new QueryCommand({
        TableName: tableNames.orders,
        KeyConditionExpression: "PK = :pk AND begins_with(SK, :sk)",
        ExpressionAttributeValues: {
          ":pk": `USER#${userId}`,
          ":sk": "ORDER#",
        },
        ConsistentRead: true,
        ExclusiveStartKey,
      }),
    );
    orders.push(...(result.Items || []).map((item) => withoutKeys<Order>(item)));
    ExclusiveStartKey = result.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return orders.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function getOrderById(id: string): Promise<Order | null> {
  const lookup = await dynamo.send(new GetCommand({
    TableName: tableNames.orders,
    Key: { PK: `ORDER_LOOKUP#${id}`, SK: "REF" },
    ConsistentRead: true,
  }));
  const userId = lookup.Item?.user_id;
  if (typeof userId !== "string") return null;
  const result = await dynamo.send(new GetCommand({
    TableName: tableNames.orders,
    Key: orderKey(userId, id),
    ConsistentRead: true,
  }));
  return result.Item ? withoutKeys<Order>(result.Item) : null;
}

export async function saveOrder(order: Order): Promise<boolean> {
  try {
    await dynamo.send(new TransactWriteCommand({
      TransactItems: [
        { Put: {
          TableName: tableNames.orders,
          Item: { ...order, ...orderKey(order.user_id, order.id) },
          ConditionExpression: "attribute_not_exists(PK)",
        } },
        { Put: {
          TableName: tableNames.orders,
          Item: { PK: `ORDER_LOOKUP#${order.id}`, SK: "REF", user_id: order.user_id },
          ConditionExpression: "attribute_not_exists(PK)",
        } },
      ],
    }));
    return true;
  } catch (error) {
    if (error instanceof Error && error.name === "TransactionCanceledException") {
      const existingOrder = await dynamo.send(new GetCommand({
        TableName: tableNames.orders,
        Key: orderKey(order.user_id, order.id),
        ConsistentRead: true,
      }));
      if (existingOrder.Item) return false;
    }
    throw error;
  }
}

export async function reserveDodoCheckout(orders: Order[]): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  await dynamo.send(new TransactWriteCommand({ TransactItems: orders.flatMap((order) => [
    { Put: { TableName: tableNames.orders, Item: { PK: `USER#${order.user_id}`, SK: `PENDING#${order.product_id}`, order_id: order.id, created_at: order.created_at, expires_at: now + 1800 }, ConditionExpression: "attribute_not_exists(PK) OR expires_at < :now", ExpressionAttributeValues: { ":now": now } } },
    { Put: { TableName: tableNames.orders, Item: { ...order, ...orderKey(order.user_id, order.id) }, ConditionExpression: "attribute_not_exists(PK)" } },
    { Put: { TableName: tableNames.orders, Item: { PK: `ORDER_LOOKUP#${order.id}`, SK: "REF", user_id: order.user_id }, ConditionExpression: "attribute_not_exists(PK)" } },
  ]) }));
}

export async function recordDodoCheckoutSession(
  orders: Order[],
  sessionId: string,
  checkoutUrl: string,
): Promise<void> {
  const expiresAt = Math.floor(Date.now() / 1000) + 1800;
  await dynamo.send(new TransactWriteCommand({
    TransactItems: orders.flatMap((order) => [
      { Update: {
        TableName: tableNames.orders,
        Key: orderKey(order.user_id, order.id),
        UpdateExpression: "SET checkout_session_id = :sessionId, checkout_url = :checkoutUrl",
        ConditionExpression: "#status = :created AND payment_id = :pending",
        ExpressionAttributeNames: { "#status": "status" },
        ExpressionAttributeValues: {
          ":sessionId": sessionId,
          ":checkoutUrl": checkoutUrl,
          ":created": "created",
          ":pending": "pending",
        },
      } },
      { Update: {
        TableName: tableNames.orders,
        Key: { PK: `USER#${order.user_id}`, SK: `PENDING#${order.product_id}` },
        UpdateExpression: "SET expires_at = :expiresAt",
        ConditionExpression: "order_id = :orderId",
        ExpressionAttributeValues: {
          ":expiresAt": expiresAt,
          ":orderId": order.id,
        },
      } },
    ]),
  }));
}

export async function cancelPendingReservations(
  userId: string,
  productIds: string[],
  orderIds: string[] = [],
): Promise<void> {
  if (!productIds.length && !orderIds.length) return;
  await dynamo.send(
    new TransactWriteCommand({
      TransactItems: [
        ...productIds.map((productId) => ({
          Delete: {
            TableName: tableNames.orders,
            Key: {
              PK: `USER#${userId}`,
              SK: `PENDING#${productId}`,
            },
          },
        })),
        ...orderIds.map((orderId) => ({
          Update: {
            TableName: tableNames.orders,
            Key: orderKey(userId, orderId),
            UpdateExpression: "SET #status = :failed, payment_id = :checkoutFailed REMOVE checkout_session_id, checkout_url",
            ConditionExpression: "#status = :created AND payment_id = :pending",
            ExpressionAttributeNames: { "#status": "status" },
            ExpressionAttributeValues: {
              ":failed": "failed",
              ":created": "created",
              ":pending": "pending",
              ":checkoutFailed": "checkout_failed",
            },
          },
        })),
      ],
    }),
  );
}

export async function settleDodoEvent(input: {
  eventId: string;
  eventType: string;
  userId: string;
  orderIds: string[];
  productIds?: string[];
  paymentId: string;
  status: "paid" | "failed" | "refunded";
}): Promise<boolean> {
  const eventKey = { PK: `DODO_EVENT#${input.eventId}`, SK: "EVENT" };
  async function clearMatchingReservations() {
    if (input.status === "refunded" || !input.productIds) return;
    await Promise.all(input.orderIds.map(async (orderId, index) => {
      const productId = input.productIds?.[index];
      if (!productId) return;
      try {
        await dynamo.send(new DeleteCommand({
          TableName: tableNames.orders,
          Key: { PK: `USER#${input.userId}`, SK: `PENDING#${productId}` },
          ConditionExpression: "order_id = :orderId",
          ExpressionAttributeValues: { ":orderId": orderId },
        }));
      } catch (error) {
        if (error instanceof Error && error.name === "ConditionalCheckFailedException") return;
        throw error;
      }
    }));
  }

  try {
    await dynamo.send(new TransactWriteCommand({
      TransactItems: [
        { Put: { TableName: tableNames.settings, Item: { ...eventKey, event_type: input.eventType, created_at: new Date().toISOString() }, ConditionExpression: "attribute_not_exists(PK)" } },
        ...input.orderIds.map((id) => ({ Update: {
            TableName: tableNames.orders,
            Key: orderKey(input.userId, id),
            UpdateExpression: "SET #status = :next, payment_id = :paymentId REMOVE checkout_session_id, checkout_url",
            ConditionExpression: input.status === "refunded"
              ? "#status IN (:expectedPaid, :expectedRefunding) AND payment_provider = :provider"
              : input.status === "paid"
                ? "(#status = :expected OR (#status = :failed AND payment_id = :checkoutFailed)) AND payment_provider = :provider"
              : "(#status = :expected OR (#status = :failed AND payment_id = :checkoutFailed)) AND payment_provider = :provider",
            ExpressionAttributeNames: { "#status": "status" },
            ExpressionAttributeValues: {
              ":next": input.status,
              ...(input.status === "refunded"
                ? { ":expectedPaid": "paid", ":expectedRefunding": "refunding" }
                : { ":expected": "created", ":failed": "failed", ":checkoutFailed": "checkout_failed" }),
              ":paymentId": input.paymentId,
              ":provider": "dodo",
            },
          } })),
      ],
    }));
    await clearMatchingReservations();
    return true;
  } catch (error) {
    if (error instanceof Error && error.name === "TransactionCanceledException") {
      const result = await dynamo.send(new GetCommand({ TableName: tableNames.settings, Key: eventKey, ConsistentRead: true }));
      if (result.Item) {
        await clearMatchingReservations();
        return false;
      }
      const currentOrders = await Promise.all(input.orderIds.map((id) => getOrderById(id)));
      const alreadySettled = currentOrders.every((order) =>
        order !== null &&
        order.user_id === input.userId &&
        order.payment_provider === "dodo" &&
        order.status === input.status &&
        order.payment_id === input.paymentId,
      );
      if (alreadySettled) {
        try {
          await dynamo.send(new PutCommand({
            TableName: tableNames.settings,
            Item: { ...eventKey, event_type: input.eventType, created_at: new Date().toISOString() },
            ConditionExpression: "attribute_not_exists(PK)",
          }));
        } catch (recordError) {
          if (!(recordError instanceof Error && recordError.name === "ConditionalCheckFailedException")) {
            throw recordError;
          }
        }
        await clearMatchingReservations();
        return false;
      }
    }
    throw error;
  }
}

export async function updateOrderStatus(
  order: Order,
  nextStatus: Order["status"],
  expectedStatus: Order["status"],
): Promise<Order> {
  const result = await dynamo.send(
    new UpdateCommand({
      TableName: tableNames.orders,
      Key: orderKey(order.user_id, order.id),
      UpdateExpression: "SET #status = :nextStatus",
      ConditionExpression: "#status = :expectedStatus",
      ExpressionAttributeNames: { "#status": "status" },
      ExpressionAttributeValues: {
        ":nextStatus": nextStatus,
        ":expectedStatus": expectedStatus,
      },
      ReturnValues: "ALL_NEW",
    }),
  );
  return result.Attributes ? withoutKeys<Order>(result.Attributes) : order;
}

export async function getUser(id: string): Promise<User | null> {
  const result = await dynamo.send(
    new GetCommand({ TableName: tableNames.users, Key: userKey(id) }),
  );
  return result.Item ? withoutKeys<User>(result.Item) : null;
}

export async function saveUser(user: User, createOnly = false): Promise<void> {
  await dynamo.send(
    new PutCommand({
      TableName: tableNames.users,
      Item: { ...user, ...userKey(user.id) },
      ...(createOnly ? { ConditionExpression: "attribute_not_exists(PK)" } : {}),
    }),
  );
}

export async function getReadingProgress(userId: string, productId: string): Promise<number> {
  const result = await dynamo.send(new GetCommand({ TableName: tableNames.users, Key: { PK: `USER#${userId}`, SK: `READING#${productId}` } }));
  return Number.isSafeInteger(result.Item?.page) && Number(result.Item?.page) > 0 ? Number(result.Item?.page) : 1;
}

export async function saveReadingProgress(userId: string, productId: string, page: number): Promise<void> {
  await dynamo.send(new PutCommand({ TableName: tableNames.users, Item: { PK: `USER#${userId}`, SK: `READING#${productId}`, user_id: userId, product_id: productId, page, updated_at: new Date().toISOString() } }));
}

