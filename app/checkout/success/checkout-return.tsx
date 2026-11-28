"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, CircleAlert, Library, ShoppingBag } from "lucide-react";

export default function CheckoutReturn() {
  const status = useSearchParams().get("status");
  const failed = status === "failed" || status === "cancelled";
  return <main className="page-width checkout-success-page">
    <div className="success-orbit">{failed ? <CircleAlert size={34} /> : <CheckCircle2 size={34} />}</div>
    <p className="eyebrow">{failed ? "CHECKOUT NOT COMPLETED" : "THANK YOU FOR CHOOSING FYNLOP"}</p>
    <h1>{failed ? <>Try again when you&apos;re <em>ready.</em></> : <>Your next story is <em>almost ready.</em></>}</h1>
    <p>{failed ? "It looks like checkout wasn’t completed. No worries—you can return to the shop and try again whenever you’re ready." : "Thanks for your order. Once Dodo confirms your payment, your book will appear in My Library, ready to read. It can take a few moments to arrive. If you don’t see it shortly, our support team will be happy to help."}</p>
    <Link className="button button-gold" href={failed ? "/shop" : "/my-library"}>{failed ? <ShoppingBag size={17} /> : <Library size={17} />}{failed ? " Return to the shop" : " Visit my library"}</Link>
  </main>;
}
