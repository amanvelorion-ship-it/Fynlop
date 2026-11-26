import { Suspense } from "react";
import ReaderRoute from "./reader-route";

export default function ReaderPage() {
  return <Suspense fallback={<div className="reader-state">Preparing your book…</div>}><ReaderRoute /></Suspense>;
}
