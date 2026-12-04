"use client";

import Link from "next/link";
import { ArrowRight, LoaderCircle } from "lucide-react";
import { useState } from "react";
import CheckoutInProgressNotice from "./CheckoutInProgressNotice";

export default function BookPurchaseButton({ productId, disabled = false }: { productId: string; title?: string; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState<{ checkoutUrl?: string } | null>(null);

  async function purchase() {
    setBusy(true); setError(""); setConflict(null);
    try {
      const response = await fetch("/api/payments/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productIds: [productId] }) });
      const payload = await response.json() as { checkoutUrl?: string; redirectUrl?: string; productId?: string; error?: string };
      if (payload.redirectUrl) {
        window.location.assign(payload.redirectUrl);
        return;
      }
      if (response.status === 409 && payload.productId) {
        setConflict({ checkoutUrl: payload.checkoutUrl });
        setBusy(false);
        return;
      }
      if (!response.ok || !payload.checkoutUrl) throw new Error(payload.error ?? "Could not open secure checkout.");
      window.location.assign(payload.checkoutUrl);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not open secure checkout."); setBusy(false);
    }
  }

  return <div className="book-purchase-action">
    <button className="button button-gold" type="button" onClick={() => void purchase()} disabled={busy || disabled}>
      {busy ? <><LoaderCircle className="spin" size={16} /> Opening secure checkout…</> : "Buy now"}<ArrowRight size={16} />
    </button>
    {conflict && <CheckoutInProgressNotice
      checkoutUrl={conflict.checkoutUrl}
    />}
    {error && <p className="checkout-error" role="alert">{error} {error.includes("Sign in") && <Link href="/my-library">Sign in to continue</Link>}</p>}
  </div>;
}
