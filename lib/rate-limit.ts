import "server-only";

import { createHash } from "node:crypto";
import { GetCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { dynamo, tableNames } from "./aws-config";

type RateLimitScope = "general" | "auth" | "purchase";

const limits: Record<RateLimitScope, number> = {
  general: 100,
  auth: 10,
  purchase: 20,
};
const windowSeconds = 15 * 60;

function isConditionalFailure(error: unknown): boolean {
  return error instanceof Error && error.name === "ConditionalCheckFailedException";
}

function clientIp(request: Request): string {
  const forwardedIp = request.headers.get("x-forwarded-for")
    ?.split(",")
    .map((ip) => ip.trim())
    .filter(Boolean)
    .pop();
  return request.headers.get("x-real-ip")?.trim() || forwardedIp || "unknown";
}

async function beginWindow(key: { PK: string; SK: string }, now: number): Promise<void> {
  const resetAt = now + windowSeconds;
  await dynamo.send(new UpdateCommand({
    TableName: tableNames.settings,
    Key: key,
    UpdateExpression: "SET #requestCount = :one, #resetAt = :resetAt, #ttl = :ttl",
    ConditionExpression: "attribute_not_exists(#resetAt) OR #resetAt <= :now",
    ExpressionAttributeNames: {
      "#requestCount": "request_count",
      "#resetAt": "reset_at",
      "#ttl": "ttl",
    },
    ExpressionAttributeValues: {
      ":one": 1,
      ":resetAt": resetAt,
      ":ttl": resetAt + 24 * 60 * 60,
      ":now": now,
    },
  }));
}

async function incrementWindow(
  key: { PK: string; SK: string },
  now: number,
  limit: number,
): Promise<void> {
  await dynamo.send(new UpdateCommand({
    TableName: tableNames.settings,
    Key: key,
    UpdateExpression: "ADD #requestCount :one",
    ConditionExpression: "#resetAt > :now AND #requestCount < :limit",
    ExpressionAttributeNames: {
      "#requestCount": "request_count",
      "#resetAt": "reset_at",
    },
    ExpressionAttributeValues: {
      ":one": 1,
      ":now": now,
      ":limit": limit,
    },
  }));
}

export async function enforceApiRateLimit(
  request: Request,
  scope: RateLimitScope,
): Promise<Response | null> {
  const now = Math.floor(Date.now() / 1000);
  const ipHash = createHash("sha256").update(clientIp(request)).digest("hex");
  const key = { PK: `RATE_LIMIT#${ipHash}`, SK: scope };

  try {
    await beginWindow(key, now);
    return null;
  } catch (error) {
    if (!isConditionalFailure(error)) {
      console.error("API rate-limit window could not be initialized:", error);
      return Response.json({ error: "Request protection is temporarily unavailable. Please try again." }, { status: 503 });
    }
  }

  try {
    await incrementWindow(key, now, limits[scope]);
    return null;
  } catch (error) {
    if (!isConditionalFailure(error)) {
      console.error("API rate limit could not be updated:", error);
      return Response.json({ error: "Request protection is temporarily unavailable. Please try again." }, { status: 503 });
    }
  }

  try {
    await beginWindow(key, now);
    return null;
  } catch (error) {
    if (!isConditionalFailure(error)) {
      console.error("API rate-limit window could not be refreshed:", error);
      return Response.json({ error: "Request protection is temporarily unavailable. Please try again." }, { status: 503 });
    }
  }

  let retryAfter = windowSeconds;
  try {
    const result = await dynamo.send(new GetCommand({
      TableName: tableNames.settings,
      Key: key,
      ConsistentRead: true,
      ProjectionExpression: "#resetAt",
      ExpressionAttributeNames: { "#resetAt": "reset_at" },
    }));
    const resetAt = result.Item?.reset_at;
    if (typeof resetAt === "number") retryAfter = Math.max(1, resetAt - now);
  } catch (error) {
    console.error("Could not read the API rate-limit reset time:", error);
  }

  return Response.json(
    { error: "Too many requests. Please try again later." },
    { status: 429, headers: { "Retry-After": String(retryAfter), "Cache-Control": "no-store" } },
  );
}
