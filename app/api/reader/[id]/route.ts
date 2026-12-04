import { getAuthenticatedUser } from "../../../../lib/auth";
import { getOrdersByUser, getProduct, getReadingProgress, getUser, saveReadingProgress } from "../../../../lib/dynamodb";
import { getProductPageCount } from "../../../../lib/product-page-count";
import { createReaderUrl, fileExists } from "../../../../lib/s3";
import { enforceApiRateLimit } from "../../../../lib/rate-limit";

async function authorized(request: Request, id: string) {
  const user = await getAuthenticatedUser(request.headers.get("authorization"));
  if (!user) return { response: Response.json({ error: "Sign in to read your books." }, { status: 401 }) };
  const userRecord = await getUser(user.id);
  if (userRecord?.blocked === true) return { response: Response.json({ error: "Your account has been suspended." }, { status: 401 }) };
  const orders = await getOrdersByUser(user.id);
  if (!orders.some((order) => order.product_id === id && order.status === "paid")) return { response: Response.json({ error: "This book is not in your library." }, { status: 403 }) };
  const product = await getProduct(id);
  if (!product) return { response: Response.json({ error: "This edition is currently unavailable." }, { status: 404 }) };
  if (!product.file_url && !product.page_images?.length) {
    return { response: Response.json({ error: "Read not available. No PDF or page images have been uploaded for this book." }, { status: 404 }) };
  }
  if (product.file_url && !(await fileExists(product.file_url))) {
    return { response: Response.json({ error: "This edition is currently unavailable." }, { status: 404 }) };
  }
  return { user, product };
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const rateLimitResponse = await enforceApiRateLimit(request, "general");
  if (rateLimitResponse) return rateLimitResponse;
  try {
    const { id } = await context.params;
    const result = await authorized(request, id);
    if (result.response) return result.response;
    const [page] = await Promise.all([getReadingProgress(result.user.id, id)]);
    if (result.product.page_images?.length) {
      const requested = new URL(request.url).searchParams.get("page");
      if (requested) {
        const index = Number(requested) - 1;
        const key = result.product.page_images[index];
        if (!Number.isInteger(index) || !key) return Response.json({ error: "Page number is invalid." }, { status: 400 });
        return Response.json({ pageImageUrl: await createReaderUrl(key, 900) });
      }
      return Response.json({ mode: "images", page, pages: result.product.page_images.length, title: result.product.title });
    }
    const signedUrl = await createReaderUrl(result.product.file_url!, 3600);
    return Response.json({ mode: "pdf", signedUrl, page, pages: getProductPageCount(result.product), title: result.product.title });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Could not open this book." }, { status: 500 });
  }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const rateLimitResponse = await enforceApiRateLimit(request, "general");
  if (rateLimitResponse) return rateLimitResponse;
  try {
    const { id } = await context.params;
    const result = await authorized(request, id);
    if (result.response) return result.response;
    const body = await request.json() as { page?: unknown };
    const pageCount = getProductPageCount(result.product);
    if (!Number.isSafeInteger(body.page) || Number(body.page) < 1 || Number(body.page) > pageCount) return Response.json({ error: "Page number is invalid." }, { status: 400 });
    await saveReadingProgress(result.user.id, id, Number(body.page));
    return Response.json({ saved: true });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Could not save reading progress." }, { status: 500 });
  }
}
