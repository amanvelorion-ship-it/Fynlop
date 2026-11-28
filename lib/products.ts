import "server-only";

import { getProduct as getStoredProduct, getProducts as getStoredProducts } from "./dynamodb";
import type { Product } from "../types";

function withoutPrivateFile(product: Product): Product {
  const publicProduct = { ...product };
  if ((publicProduct as { category?: string }).category === "Manga") {
    publicProduct.category = "Comics";
  }
  publicProduct.has_pdf = Boolean(product.file_url);
  publicProduct.has_pages = Boolean(product.page_images?.length);
  publicProduct.readable = Boolean(product.file_url || product.page_images?.length);
  publicProduct.page_count = product.page_images?.length ?? product.pages;
  delete publicProduct.file_url;
  delete publicProduct.page_images;
  return publicProduct;
}

export async function getProducts(includeArchived = false): Promise<Product[]> {
  const products = await getStoredProducts();
  return products
    .filter((product) => includeArchived || (!product.archived && product.published !== false))
    .map(withoutPrivateFile);
}

export async function getProduct(
  id: string,
  includeArchived = false,
): Promise<Product | null> {
  const product = await getStoredProduct(id);
  return product && (includeArchived || (!product.archived && product.published !== false))
    ? withoutPrivateFile(product)
    : null;
}
