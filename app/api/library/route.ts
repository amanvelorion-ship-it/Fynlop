import { getAuthenticatedUser } from "../../../lib/auth";
import { getOrdersByUser } from "../../../lib/dynamodb";
import { getProducts } from "../../../lib/products";
import { enforceApiRateLimit } from "../../../lib/rate-limit";

export async function GET(request: Request) {
  const rateLimitResponse = await enforceApiRateLimit(request, "general");
  if (rateLimitResponse) return rateLimitResponse;
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return Response.json({ error: "Sign in to open your library." }, { status: 401 });
    }

    const orders = await getOrdersByUser(user.id);
    const purchasedOrders = orders.filter((order) => order.status === "paid");
    const purchasedIds = new Set(purchasedOrders.map((order) => order.product_id));
    const products = await getProducts(true);
    const current = products.filter((product) => purchasedIds.has(product.id));
    const currentIds = new Set(current.map((product) => product.id));
    const missing = purchasedOrders.filter((order) => !currentIds.has(order.product_id)).map((order) => ({
      id: order.product_id,
      title: order.product_title ?? "Removed digital edition",
      description: "This product has been permanently removed from the store.",
      cover_image_url: order.product_cover_image_url ?? "",
      price_usd_cents: order.currency === "USD" ? order.amount : undefined,
      category: "Books" as const,
      author: "FYNLOP",
      pages: 0,
      popularity: 0,
      created_at: order.created_at,
      featured: false,
      deleted_content: true,
    }));
    return Response.json([...current, ...missing]);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load your library.";
    return Response.json({ error: message }, { status: 500 });
  }
}
