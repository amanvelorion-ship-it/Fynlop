// Note: legacy DynamoDB records may still carry category "Manga".
// The app displays these as "Comics" on the storefront.
export type ProductCategory = "Comics" | "Books";

export type Product = {
  id: string;
  title: string;
  description: string;
  cover_image_url: string;
  /** Catalog price in USD cents. Older records may still have price_inr until reviewed by an admin. */
  price_usd_cents?: number;
  discount_price_usd_cents?: number;
  price_inr?: number;
  category: ProductCategory;
  author: string;
  pages: number;
  popularity: number;
  created_at: string;
  featured: boolean;
  published?: boolean;
  archived?: boolean;
  preview_images?: string[];
  file_url?: string | null;
  page_images?: string[];
  has_pdf?: boolean;
  page_count?: number;
  deleted_content?: boolean;
};

export type Order = {
  id: string;
  user_id: string;
  product_id: string;
  payment_id: string;
  amount: number;
  status: "created" | "paid" | "failed" | "refunding" | "refunded";
  payment_provider?: "dodo";
  payment_mode?: "test" | "live";
  currency?: "USD" | "INR";
  checkout_session_id?: string;
  product_title?: string;
  product_cover_image_url?: string;
  created_at: string;
};

export type User = {
  id: string;
  email: string;
  created_at: string;
  blocked?: boolean;
  auth_username?: string;
};

export type AdminSettings = {
  PK: string;
  SK: string;
  site_name: string;
  tagline: string;
  logo_url: string | null;
  support_email: string;
  payment_mode: "test" | "live";
  maintenance_mode: boolean;
  updated_at: string;
};
