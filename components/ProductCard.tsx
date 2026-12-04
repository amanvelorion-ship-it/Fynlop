"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowUpRight, BookOpen } from "lucide-react";
import ReactMarkdown from "react-markdown";
import type { CSSProperties } from "react";
import type { Product } from "../types";
import AddToCartButton from "./AddToCartButton";
import { formatUsdCents } from "../lib/currency";
import { getProductPageCount } from "../lib/product-page-count";

export default function ProductCard({
  product,
  owned = false,
}: {
  product: Product;
  owned?: boolean;
}) {
  const pageCount = getProductPageCount(product);
  return (
    <motion.article
      className="product-card"
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      whileHover={{ y: -7, scale: 1.02 }}
    >
      <Link
        className="product-cover"
        href={`/shop/${product.id}`}
        style={
          { "--cover-image": `url("${product.cover_image_url}")` } as CSSProperties
        }
        aria-label={`View ${product.title}`}
      >
        <span className="category-badge">{product.book_category || product.category}</span>
        <span className="cover-view">View story <ArrowUpRight aria-hidden="true" size={16} /></span>
      </Link>
      <div className="product-info">
        <div className="product-meta">
          <span>{product.author}</span>
          <span>{pageCount > 0 ? `${pageCount} pages` : "Page count unavailable"}</span>
        </div>
        <Link href={`/shop/${product.id}`} className="product-title">
          {product.title}
        </Link>
        <div className="product-description product-card-description">
          <ReactMarkdown>{product.description}</ReactMarkdown>
        </div>
        <div className="product-card-bottom">
          <div className="product-price">
            <strong>{formatUsdCents(product.discount_price_usd_cents ?? product.price_usd_cents ?? -1)}</strong>
            {product.discount_price_usd_cents != null && <span className="product-compare-price">{formatUsdCents(product.price_usd_cents ?? -1)}</span>}
          </div>
          {owned ? (
            <Link className="button button-secondary add-button" href="/my-library">
              <BookOpen aria-hidden="true" size={16} /> Open library
            </Link>
          ) : (
            <AddToCartButton productId={product.id} disabled={product.price_usd_cents == null} />
          )}
        </div>
      </div>
    </motion.article>
  );
}
