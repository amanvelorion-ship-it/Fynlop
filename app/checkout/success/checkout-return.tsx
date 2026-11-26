"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, CircleAlert, Library, ShoppingBag } from "lucide-react";

export default function CheckoutReturn() {
  const status = useSearchParams().get("status");
  const failed = status === "failed" || status === "cancelled";
  return <main className="page-width checkout-success-page">
    <div className="success-orbit">{failed ? <CircleAlert size={34} /> : <CheckCircle2 size={34} />}</div>
    <p className="eyebrow">{failed ? "CHECKOUT NOT COMPLETED" : "CHECKOUT RETURNED"}</p>
    <h1>{failed ? <>Try again when you&apos;re <em>ready.</em></> : <>Welcome to your <em>next world.</em></>}</h1>
    <p>{failed ? "No library access was added. You can return to the shop and try again." : "Your library updates after FYNLOP verifies Dodo’s signed payment notice. This page alone does not confirm a purchase."}</p>
    <Link className="button button-gold" href={failed ? "/shop" : "/my-library"}>{failed ? <ShoppingBag size={17} /> : <Library size={17} />}{failed ? " Return to the shop" : " Open my library"}</Link>
  </main>;
}
