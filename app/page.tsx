import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUpRight, Zap } from "lucide-react";
import FeaturedProducts from "../components/FeaturedProducts";

export default function Home() {
  return (
    <main className="page-shell">
      <section className="hero">
        <div className="hero-content">
          <div className="hero-copy">
            <p className="eyebrow"><span className="eyebrow-mark" /> AN UNIVERSE OF STORIES</p>
            <h1><Image src="/fynlop-logo.png" alt="FYNLOP" width={2146} height={733} priority /></h1>
            <p className="hero-tagline">Stories Beyond Reality</p>
            <p className="hero-description">
              Discover original comics and books, and keep the stories that stay with you.
            </p>
            <div className="hero-actions">
              <Link className="button button-gold" href="/shop">Explore the shop <ArrowUpRight aria-hidden="true" size={16} /></Link>
              <Link className="hero-secondary" href="/my-library">My library <ArrowRight aria-hidden="true" size={16} /></Link>
            </div>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="hero-art-image" />
            <div className="hero-art-orbit" />
            <div className="hero-art-orbit orbit-two" />
            <span className="hero-art-label">A WORLD APART</span>
          </div>
          <span className="hero-stamp" aria-hidden="true"><Zap size={28} /></span>
        </div>
        <div className="hero-foot">
          <span>INDEPENDENT WORLDS. INFINITE WONDER.</span>
          <span>SCROLL TO EXPLORE <ArrowDown size={12} /></span>
        </div>
      </section>

      <section className="page-width section" aria-labelledby="books-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow"><span className="eyebrow-mark" /> ONE-TIME PURCHASES</p>
            <h2 id="books-title">Stories to <em>keep.</em></h2>
          </div>
          <Link className="text-link" href="/shop">Browse all stories <ArrowUpRight aria-hidden="true" size={16} /></Link>
        </div>
        <Suspense fallback={<p className="checkout-help">Loading the books…</p>}>
          <FeaturedProducts />
        </Suspense>
      </section>

      <section className="page-width section home-shelf" aria-labelledby="new-title">
        <div className="section-heading"><div><p className="eyebrow"><span className="eyebrow-mark" /> JUST ARRIVED</p><h2 id="new-title">New <em>worlds.</em></h2></div><Link className="text-link" href="/shop">See every story <ArrowUpRight size={16} /></Link></div>
        <Suspense fallback={<p className="checkout-help">Opening recent releases…</p>}><FeaturedProducts mode="new" /></Suspense>
      </section>

      <section className="page-width genre-band" aria-labelledby="genre-title">
        <div><p className="eyebrow"><span className="eyebrow-mark" /> PICK YOUR PORTAL</p><h2 id="genre-title">Find your <em>universe.</em></h2></div>
        <div className="genre-links"><Link href="/shop?category=Comics"><span>01</span> Comics <ArrowUpRight size={16} /></Link><Link href="/shop?category=Books"><span>02</span> Books <ArrowUpRight size={16} /></Link><Link href="/shop"><span>03</span> Browse all <ArrowUpRight size={16} /></Link></div>
      </section>

      <section className="page-width about-band" id="about">
        <div>
          <p className="eyebrow"><span className="eyebrow-mark" /> THE STORY BEHIND THE STORIES</p>
          <h2>Independent voices.<br /><span>Infinite realities.</span></h2>
        </div>
        <p className="hero-description">
          Fynlop is a home for stories that take the long way around. Discover a new perspective, meet a world unlike your own, and keep the stories that stay with you.
        </p>
        <Link className="button button-gold" href="/shop">Find your next story <ArrowUpRight aria-hidden="true" size={16} /></Link>
      </section>
    </main>
  );
}
