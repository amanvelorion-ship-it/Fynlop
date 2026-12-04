import Link from "next/link";
import { ArrowRight, Compass } from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Page not found | FYNLOP",
  description: "The story you’re looking for could not be found.",
};

export default function NotFound() {
  return (
    <main className="not-found-page page-shell">
      <section className="not-found-card" aria-labelledby="not-found-title">
        <p className="eyebrow"><span className="eyebrow-mark" /> LOST IN THE MULTIVERSE</p>
        <p className="not-found-code" aria-hidden="true">404</p>
        <h1 id="not-found-title">This story doesn’t exist.</h1>
        <p className="not-found-copy">The page you’re looking for may have moved, or the link may have taken a wrong turn.</p>
        <div className="not-found-actions">
          <Link className="button button-gold" href="/">Back to home <ArrowRight size={16} /></Link>
          <Link className="not-found-shop-link" href="/shop"><Compass size={16} /> Explore the shop</Link>
        </div>
      </section>
    </main>
  );
}
