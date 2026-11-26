"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { authCookieName, requireAdmin } from "../../lib/auth";
import {
  getOrderById,
  getProduct,
  getStoreSettings,
  deleteProduct as removeProduct,
  putProduct,
  saveStoreSettings,
  updateOrderStatus,
} from "../../lib/dynamodb";
import { setCognitoUserBlocked, signInWithCognito, getUserFromAccessToken } from "../../lib/cognito";
import {
  deleteFiles,
  getFileMetadata,
  getPublicFileUrl,
  getUploadedFileKey,
  hasPdfHeader,
} from "../../lib/s3";
import { isValidProductId } from "../../lib/product-id";
import { dodoClient } from "../../lib/payments";
import { parseUsdCents } from "../../lib/currency";
import type { Product, ProductCategory } from "../../types";

export type AdminLoginState = { error?: string };
export type AdminActionState = AdminLoginState & { success?: string };

function awsErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export async function signInAdmin(
  _previousState: AdminLoginState,
  formData: FormData,
): Promise<AdminLoginState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();

  if (!adminEmail || email !== adminEmail) {
    return { error: "This account is not authorized to access the admin workspace." };
  }
  if (!password) return { error: "Enter your password to continue." };

  try {
    const session = await signInWithCognito(email, password);
    const user = await getUserFromAccessToken(session.accessToken);
    if (!user || user.email.toLowerCase() !== adminEmail) {
      return { error: "The email or password is incorrect." };
    }

    (await cookies()).set(authCookieName, session.accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: session.expiresIn,
    });
  } catch (error) {
    return { error: `Could not sign in: ${awsErrorMessage(error, "AWS Cognito is unavailable.")}` };
  }

  redirect("/admin/dashboard");
}

export async function signOutAdmin() {
  (await cookies()).delete(authCookieName);
  redirect("/admin/login");
}

export async function updateProduct(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const category = String(formData.get("category") ?? "");
  const priceUsdCents = parseUsdCents(String(formData.get("price_usd") ?? ""));
  const discountPriceUsdCents = String(formData.get("discount_price_usd") ?? "").trim() ? parseUsdCents(String(formData.get("discount_price_usd"))) : undefined;
  const author = String(formData.get("author") ?? "").trim();
  const pages = Number(formData.get("pages"));

  if (
    !id ||
    !title ||
    !description ||
    !["Comics", "Books", "Manga"].includes(category) ||
    priceUsdCents === null ||
    (discountPriceUsdCents !== undefined && (discountPriceUsdCents === null || discountPriceUsdCents >= priceUsdCents)) ||
    !Number.isInteger(pages) ||
    pages < 0
  ) {
    return { error: "Check the product details and try again." };
  }

  try {
    const product = await getProduct(id);
    if (!product) return { error: "This product no longer exists." };
    await putProduct({
      ...product,
      title,
      description,
      category: category as ProductCategory,
      price_usd_cents: priceUsdCents,
      discount_price_usd_cents: discountPriceUsdCents ?? undefined,
      published: product.published !== false,
      author,
      pages,
    });
  } catch (error) {
    return { error: `Could not update product: ${awsErrorMessage(error, "DynamoDB request failed.")}` };
  }

  revalidatePath("/admin/products");
  revalidatePath("/shop");
  revalidatePath(`/shop/${id}`);
  return { success: "Product updated." };
}

export async function deleteProduct(id: string) {
  await requireAdmin();
  let product: Product;
  try {
    const existing = await getProduct(id);
    if (!existing) return { error: "This product no longer exists." };
    product = existing;
    await removeProduct(id);
  } catch (error) {
    return { error: `Could not delete product: ${awsErrorMessage(error, "DynamoDB request failed.")}` };
  }

  const keys = [
    getUploadedFileKey(product.cover_image_url),
    getUploadedFileKey(product.file_url),
    ...(product.preview_images || []).map(getUploadedFileKey),
    ...(product.page_images || []).map(getUploadedFileKey),
  ].filter((key): key is string => key !== null);
  revalidatePath("/admin/products");
  revalidatePath("/shop");
  revalidatePath("/");
  try {
    await deleteFiles(keys);
  } catch (error) {
    return {
      error: `Product deleted, but a stored file could not be removed: ${awsErrorMessage(error, "S3 request failed.")}`,
    };
  }

  return { success: "Product and its stored files deleted." };
}

export async function setProductArchived(id: string, archived: boolean) {
  await requireAdmin();
  try {
    const product = await getProduct(id);
    if (!product) return { error: "This product no longer exists." };
    await putProduct({ ...product, archived });
  } catch (error) {
    return { error: `Could not update sale status: ${awsErrorMessage(error, "DynamoDB request failed.")}` };
  }
  revalidatePath("/admin/products");
  revalidatePath("/shop");
  revalidatePath(`/shop/${id}`);
  revalidatePath("/api/products");
  revalidatePath("/");
  return { success: archived ? "Book archived from sale. Existing library access is unchanged." : "Book restored to sale." };
}

export async function setProductPublished(id: string, published: boolean) {
  await requireAdmin();
  try {
    const product = await getProduct(id);
    if (!product) return { error: "This product no longer exists." };
    await putProduct({ ...product, published });
  } catch (error) {
    return { error: `Could not update storefront visibility: ${awsErrorMessage(error, "DynamoDB request failed.")}` };
  }
  revalidatePath("/admin/products"); revalidatePath("/shop"); revalidatePath(`/shop/${id}`); revalidatePath("/");
  return { success: published ? "Product published." : "Product unpublished. Existing purchases remain in customer libraries." };
}

export async function setProductFeatured(id: string, featured: boolean) {
  await requireAdmin();
  try {
    const product = await getProduct(id);
    if (!product) return { error: "This product no longer exists." };
    await putProduct({ ...product, featured });
  } catch (error) {
    return { error: `Could not update featured status: ${awsErrorMessage(error, "DynamoDB request failed.")}` };
  }
  revalidatePath("/admin/products");
  revalidatePath("/");
  revalidatePath("/shop");
  return { success: "Featured status updated." };
}

export async function setUserBlocked(userId: string, blocked: boolean) {
  const admin = await requireAdmin();
  if (userId === admin.id) {
    return { error: "You cannot block the active administrator account." };
  }

  try {
    await setCognitoUserBlocked(userId, blocked);
  } catch (error) {
    return { error: `Could not update account status: ${awsErrorMessage(error, "Cognito request failed.")}` };
  }
  revalidatePath("/admin/users");
  return { success: blocked ? "User blocked." : "User unblocked." };
}

export async function saveAdminSettings(
  _previousState: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  await requireAdmin();
  const siteName = String(formData.get("site_name") ?? "").trim();
  const tagline = String(formData.get("tagline") ?? "").trim();
  const supportEmail = String(formData.get("support_email") ?? "").trim();
  const mode = String(formData.get("payment_mode") ?? "");
  const maintenanceMode = formData.get("maintenance_mode") === "on";

  if (
    !siteName ||
    !tagline ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail) ||
    !["test", "live"].includes(mode)
  ) {
    return { error: "Enter a site name, tagline, valid support email, and payment mode." };
  }

  try {
    const current = await getStoreSettings();
    await saveStoreSettings({
      ...current,
      site_name: siteName,
      tagline,
      support_email: supportEmail,
      payment_mode: mode === "live" ? "live" : "test",
      maintenance_mode: maintenanceMode,
      updated_at: new Date().toISOString(),
    });
  } catch (error) {
    return { error: `Could not save settings: ${awsErrorMessage(error, "DynamoDB request failed.")}` };
  }
  revalidatePath("/admin/settings");
  return { success: "Settings saved." };
}

export async function refundOrder(orderId: string) {
  await requireAdmin();
  const order = await getOrderById(orderId);
  if (!order || order.status !== "paid") {
    return { error: "Only paid orders can be refunded." };
  }

  let claimedOrder;
  try {
    claimedOrder = await updateOrderStatus(order, "refunding", "paid");
  } catch (error) {
    return { error: `Could not reserve this refund: ${awsErrorMessage(error, "DynamoDB request failed.")}` };
  }

  if (order.payment_provider !== "dodo" || order.payment_id === "pending") {
    try { await updateOrderStatus(claimedOrder, "paid", "refunding"); } catch { /* status will be reviewed manually */ }
    return { error: "This is a historical Razorpay payment. Issue its refund from the Razorpay dashboard." };
  }
  try {
    await dodoClient(order.payment_mode ?? "test").refunds.create({ payment_id: order.payment_id });
  } catch (refundError) {
    try {
      await updateOrderStatus(claimedOrder, "paid", "refunding");
    } catch (rollbackError) {
      return {
        error: `Dodo refund failed: ${refundError}. Could not restore the order status: ${awsErrorMessage(rollbackError, "DynamoDB request failed.")}`,
      };
    }
    return { error: `Dodo refund failed: ${awsErrorMessage(refundError, "Payment provider request failed.")}` };
  }

  try {
    await updateOrderStatus(claimedOrder, "refunded", "refunding");
  } catch (error) {
    return {
      error: `The payment was refunded, but the order status could not be updated: ${awsErrorMessage(error, "DynamoDB request failed.")}`,
    };
  }
  revalidatePath("/admin/orders");
  revalidatePath("/admin/dashboard");
  return { success: "Refund issued." };
}

export async function createProduct(
  _previousState: AdminLoginState,
  formData: FormData,
): Promise<AdminLoginState & { success?: string; productId?: string }> {
  await requireAdmin();

  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const category = String(formData.get("category") ?? "");
  const priceUsdCents = parseUsdCents(String(formData.get("price_usd") ?? ""));
  const discountPriceUsdCents = String(formData.get("discount_price_usd") ?? "").trim() ? parseUsdCents(String(formData.get("discount_price_usd"))) : undefined;
  const author = String(formData.get("author") ?? "").trim();
  const pages = Number(formData.get("pages"));
  const featured = formData.get("featured") === "on";
  const productId = String(formData.get("product_id") ?? "");
  const coverKey = String(formData.get("cover_key") ?? "");
  const pdfKey = String(formData.get("pdf_key") ?? "");
  const previewKeys = formData.getAll("preview_key").map(String);
  const pageKeys = formData.getAll("page_key").map(String);

  if (
    !isValidProductId(productId) ||
    !title ||
    title.length > 100 ||
    !description ||
    description.length > 5000 ||
    !author ||
    !["Comics", "Books", "Manga"].includes(category) ||
    priceUsdCents === null ||
    (discountPriceUsdCents !== undefined && (discountPriceUsdCents === null || discountPriceUsdCents >= priceUsdCents)) ||
    !Number.isInteger(pages) ||
    pages < 1 ||
    !new RegExp(`^covers/${productId}/cover\\.(jpg|png|webp)$`).test(coverKey) ||
    (pdfKey && pdfKey !== `pdfs/${productId}/edition.pdf`) ||
    (!pdfKey && pageKeys.length === 0) || pageKeys.length > 200 ||
    pageKeys.some((key, index) => !new RegExp(`^pages/${productId}/page-${String(index + 1).padStart(4, "0")}\\.(jpg|png|webp)$`).test(key)) ||
    previewKeys.length > 3 ||
    previewKeys.some(
      (key, index) =>
        !new RegExp(`^previews/${productId}/preview-${index + 1}\\.(jpg|png|webp)$`).test(key),
    )
  ) {
    return { error: "Check the product details and uploads, then try again." };
  }

  const uploadedKeys = [coverKey, ...(pdfKey ? [pdfKey] : []), ...previewKeys, ...pageKeys];

  try {
    const uploads = await Promise.all(uploadedKeys.map(getFileMetadata));
    const coverUpload = uploads[0];
    const pdfUpload = pdfKey ? uploads[1] : null;
    const previewOffset = pdfKey ? 2 : 1;
    const previewUploads = uploads.slice(previewOffset, previewOffset + previewKeys.length);
    const pageUploads = uploads.slice(previewOffset + previewKeys.length);
    const allowedImageTypes = ["image/jpeg", "image/png", "image/webp"];
    if (
      !coverUpload.contentLength ||
      coverUpload.contentLength > 3 * 1024 * 1024 ||
      !allowedImageTypes.includes(coverUpload.contentType ?? "")
    ) {
      throw new Error("The cover upload is missing or exceeds the 3 MB image limit.");
    }
    if (pdfUpload && (
      !pdfUpload.contentLength || pdfUpload.contentLength > 50 * 1024 * 1024 ||
      pdfUpload.contentType !== "application/pdf" || !(await hasPdfHeader(pdfKey))
    )) {
      throw new Error("The PDF upload is missing, invalid, or exceeds the 50 MB limit.");
    }
    if (
      previewUploads.some(
        (upload) =>
          !upload.contentLength ||
          upload.contentLength > 2 * 1024 * 1024 ||
          !allowedImageTypes.includes(upload.contentType ?? ""),
      )
    ) {
      throw new Error("A preview upload is missing or exceeds the 2 MB image limit.");
    }
    if (pageUploads.some((upload) => !upload.contentLength || upload.contentLength > 8 * 1024 * 1024 || !allowedImageTypes.includes(upload.contentType ?? ""))) throw new Error("A page image is missing, invalid, or exceeds the 8 MB limit.");

    const product: Product = {
      id: productId,
      title,
      description,
      category: category as ProductCategory,
      price_usd_cents: priceUsdCents,
      discount_price_usd_cents: discountPriceUsdCents ?? undefined,
      author,
      pages: pageKeys.length || pages,
      featured,
      published: true,
      popularity: 0,
      created_at: new Date().toISOString(),
      cover_image_url: getPublicFileUrl(coverKey),
      file_url: pdfKey || null,
      page_images: pageKeys,
      preview_images: previewKeys.map(getPublicFileUrl),
    };
    await putProduct(product, true);
  } catch (error) {
    const message = awsErrorMessage(error, "The AWS request failed.");
    try {
      if (await getProduct(productId)) {
        return { error: `Product creation failed: ${message}. The product already exists, so its files were left untouched.` };
      }
      await deleteFiles(uploadedKeys);
    } catch (cleanupError) {
      return {
        error: `Product creation failed: ${message}. S3 cleanup failed: ${awsErrorMessage(cleanupError, "S3 request failed.")}`,
      };
    }
    return { error: `Product creation failed: ${message}` };
  }

  revalidatePath("/admin/products");
  revalidatePath("/");
  revalidatePath("/shop");
  return { success: `Created “${title}”.`, productId };
}
