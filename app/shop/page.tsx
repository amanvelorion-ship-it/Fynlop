import { Suspense } from "react";
import { connection } from "next/server";
import ShopCatalog from "../../components/ShopCatalog";
import { getAuthenticatedUser } from "../../lib/auth";
import { getOrdersByUser } from "../../lib/dynamodb";
import { getProducts } from "../../lib/products";

async function ShopContent({ searchParams }: { searchParams: PageProps<"/shop">["searchParams"] }) {
  await connection();
  const { category } = await searchParams;
  const initialCategory = category === "Comics" || category === "Books" ? category : "All";
  const [products, user] = await Promise.all([getProducts(), getAuthenticatedUser()]);
  const orders = user ? await getOrdersByUser(user.id) : [];
  const ownedProductIds = orders
    .filter((order) => order.status === "paid")
    .map((order) => order.product_id);
  return <ShopCatalog initialCategory={initialCategory} products={products} ownedProductIds={ownedProductIds} />;
}

export default function ShopPage({ searchParams }: PageProps<"/shop">) {
  return (
    <Suspense
      fallback={
        <main className="page-shell page-width">
          <div className="page-heading"><p className="eyebrow">OPENING THE COLLECTION…</p></div>
        </main>
      }
    >
      <ShopContent searchParams={searchParams} />
    </Suspense>
  );
}
