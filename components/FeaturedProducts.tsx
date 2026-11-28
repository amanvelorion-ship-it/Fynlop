import { connection } from "next/server";
import { getAuthenticatedUser } from "../lib/auth";
import { getOrdersByUser } from "../lib/dynamodb";
import { getProducts } from "../lib/products";
import ProductCard from "./ProductCard";

export default async function FeaturedProducts({ mode = "featured" }: { mode?: "featured" | "new" | "popular" }) {
  await connection();
  const [products, user] = await Promise.all([getProducts(), getAuthenticatedUser()]);
  const orders = user ? await getOrdersByUser(user.id) : [];
  const ownedProductIds = new Set(
    orders.filter((order) => order.status === "paid").map((order) => order.product_id),
  );
  const featured = products.filter((product) => product.featured).slice(0, 6);
  const selection = mode === "featured" && featured.length ? featured
    : mode === "popular" ? [...products].sort((a, b) => b.popularity - a.popularity).slice(0, 6)
    : products.slice(0, 6);

  if (!selection.length) {
    return (
      <div className="empty-cart">
        <h2>New stories are on their way.</h2>
        <p>Check back soon to discover the FYNLOP collection.</p>
      </div>
    );
  }

  return (
    <div className="product-grid">
      {selection.map((product) => <ProductCard key={product.id} product={product} owned={ownedProductIds.has(product.id)} />)}
    </div>
  );
}
