import type { Product } from "../types";

function isPositivePageCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

export function getProductPageCount(
  product: Pick<Product, "pages" | "page_count" | "page_images">,
): number {
  const imagePageCount = product.page_images?.length ?? 0;
  if (isPositivePageCount(imagePageCount)) return imagePageCount;
  if (isPositivePageCount(product.pages)) return product.pages;
  if (isPositivePageCount(product.page_count)) return product.page_count;
  return 0;
}
