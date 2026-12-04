import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowDownToLine, ArrowLeft, BookOpen, ShoppingBag } from "lucide-react";
import ReactMarkdown from "react-markdown";
import { connection } from "next/server";
import AddToCartButton from "../../../components/AddToCartButton";
import BookPurchaseButton from "../../../components/BookPurchaseButton";
import { formatUsdCents } from "../../../lib/currency";
import { getProductPageCount } from "../../../lib/product-page-count";
import { getProduct } from "../../../lib/products";
import { getAuthenticatedUser } from "../../../lib/auth";
import { getOrdersByUser } from "../../../lib/dynamodb";

async function ProductDetails({ id }: { id: string }) {
  await connection();
  const product = await getProduct(id);
  if (!product) notFound();
  const pageCount = getProductPageCount(product);
  const user = await getAuthenticatedUser();
  let alreadyOwned = false;
  if (user) {
    const orders = await getOrdersByUser(user.id);
    alreadyOwned = orders.some(
      o => o.product_id === product.id && o.status === "paid",
    );
  }

  return (
    <main className="page-shell page-width">
      <Link className="text-link collection-back" href="/shop"><ArrowLeft size={15} /> Back to shop</Link>
      <section className="detail-layout">
        <div
          className="detail-cover"
          role="img"
          aria-label={`${product.title} cover`}
        >
          <Image
            src={product.cover_image_url}
            alt=""
            fill
            sizes="(max-width: 700px) 100vw, 40vw"
            style={{ objectFit: "contain" }}
            unoptimized
          />
          <span className="detail-cover-mark">{product.title}</span>
        </div>
        <div className="detail-copy">
          <p className="eyebrow"><span className="eyebrow-mark" /> STANDALONE EDITION · ONE-TIME PURCHASE</p>
          <h1>{product.title}</h1>
          <p className="detail-byline">By {product.author}</p>
          <div className="detail-description">
            <ReactMarkdown>{product.description}</ReactMarkdown>
          </div>
          <div className="detail-facts">
            <span><strong>{product.category}</strong></span>
            {product.book_category && <span className="book-category-tag">{product.book_category}</span>}
            <span><BookOpen size={14} aria-hidden="true" /> {pageCount > 0 ? <><strong>{pageCount}</strong> pages</> : <strong>Page count unavailable</strong>}</span>
          </div>
          <div className="detail-price">
            <strong>{formatUsdCents(product.discount_price_usd_cents ?? product.price_usd_cents ?? -1)}</strong>
            {product.discount_price_usd_cents != null && <del className="product-compare-price">{formatUsdCents(product.price_usd_cents ?? -1)}</del>}
            <span>one-time · yours to keep in My Library</span>
          </div>
          <div className="detail-actions">
            {alreadyOwned ? (
              <Link className="button button-gold" href="/my-library">
                <ArrowDownToLine size={16} aria-hidden="true" /> Download PDF from My Library
              </Link>
            ) : (
              <>
                <BookPurchaseButton productId={product.id} disabled={product.price_usd_cents == null || !product.has_pdf} />
                <AddToCartButton productId={product.id} disabled={product.price_usd_cents == null || !product.has_pdf} />
              </>
            )}
          </div>
          {alreadyOwned
            ? <p className="checkout-help">You already own this book. Find it in your library.</p>
            : <p className="checkout-help">{!product.has_pdf ? "This listing has no PDF edition and is unavailable for purchase." : product.price_usd_cents == null ? "This legacy listing needs an administrator to set its USD catalog price before it can be purchased." : "Your PDF download appears in My Library after payment is verified. Save your own copy after purchase."}</p>}
        </div>
      </section>
      {product.preview_images?.length ? (
        <section className="preview-section">
          <p className="eyebrow"><span className="eyebrow-mark" /> A FIRST LOOK</p>
          <h2 className="section-heading-title">Preview pages</h2>
          <div className="preview-grid" role="region" aria-label="Preview pages">
            {product.preview_images.map((image, index) => (
              <div className="product-preview-image" key={image}>
                <img
                  src={image}
                  alt={`${product.title} preview ${index + 1}`}
                />
              </div>
            ))}
          </div>
        </section>
      ) : null}
      <div className="standalone-detail-note">
        <ShoppingBag size={17} aria-hidden="true" />
        This standalone book is purchased separately and is not included in collection subscriptions.
      </div>
    </main>
  );
}

async function ProductRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProductDetails id={id} />;
}

export default function ProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<main className="page-shell page-width"><p className="eyebrow">OPENING THE BOOK…</p></main>}>
      <ProductRoute params={params} />
    </Suspense>
  );
}
