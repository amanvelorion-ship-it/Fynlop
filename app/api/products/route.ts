import { getProducts } from "../../../lib/products";
import { enforceApiRateLimit } from "../../../lib/rate-limit";

export async function GET(request: Request) {
  const rateLimitResponse = await enforceApiRateLimit(request, "general");
  if (rateLimitResponse) return rateLimitResponse;
  try {
    return Response.json(await getProducts());
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load the product catalog.";
    return Response.json({ error: message }, { status: 503 });
  }
}
