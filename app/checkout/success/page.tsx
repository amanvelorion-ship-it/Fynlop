import { Suspense } from "react";
import CheckoutReturn from "./checkout-return";

export default function CheckoutReturnPage() {
  return <Suspense fallback={<main className="page-width checkout-success-page"><p>Loading checkout status…</p></main>}><CheckoutReturn /></Suspense>;
}
