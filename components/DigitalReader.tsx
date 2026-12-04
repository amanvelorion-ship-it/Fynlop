"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ArrowLeft, ArrowRight, Expand, LoaderCircle, Minus, Plus, Scan } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";

type ReaderPayload = { mode: "pdf" | "images"; signedUrl?: string; page: number; pages: number; title: string; error?: string };

export default function DigitalReader({ productId }: { productId: string }) {
  const shell = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const task = useRef<{ cancel: () => void } | null>(null);
  const pdfDocument = useRef<PDFDocumentProxy | null>(null);
  const pdfLoadingTask = useRef<{ destroy: () => Promise<void> } | null>(null);
  const [payload, setPayload] = useState<ReaderPayload | null>(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [fit, setFit] = useState<"width" | "page">("width");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [pageImageUrl, setPageImageUrl] = useState("");
  const [pageImagePage, setPageImagePage] = useState(0);
  const [pdfReady, setPdfReady] = useState(false);
  const swipeX = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/reader/${encodeURIComponent(productId)}`, { cache: "no-store" }).then(async (response) => {
      const data = await response.json() as ReaderPayload;
      if (!response.ok) throw new Error(data.error ?? "Could not open this book.");
      if (active) { setPdfReady(false); setPayload(data); setPage(Math.min(data.page, data.pages)); }
    }).catch((reason) => active && setError(reason instanceof Error ? reason.message : "Could not open this book.")).finally(() => active && setBusy(false));
    return () => { active = false; task.current?.cancel(); };
  }, [productId]);

  useEffect(() => {
    if (!payload || payload.mode !== "pdf" || !payload.signedUrl) return;
    const pdfUrl = payload.signedUrl;
    let active = true;
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        const loadingTask = pdfjs.getDocument({ url: pdfUrl });
        pdfLoadingTask.current = loadingTask;
        const pdf = await loadingTask.promise;
        if (!active) { await loadingTask.destroy(); return; }
        pdfDocument.current = pdf;
        setPdfReady(true);
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load your book.");
      }
    })();
    return () => { active = false; task.current?.cancel(); void pdfLoadingTask.current?.destroy(); pdfLoadingTask.current = null; pdfDocument.current = null; };
  }, [payload]);

  useEffect(() => {
    if (!payload || payload.mode !== "pdf" || !pdfReady || !canvas.current || !pdfDocument.current) return;
    const pdf = pdfDocument.current;
    let active = true;
    task.current?.cancel();
    (async () => {
      try {
        const pdfPage = await pdf.getPage(page);
        const base = pdfPage.getViewport({ scale: 1 });
        const availableWidth = Math.max(280, (canvas.current?.parentElement?.clientWidth ?? 720) - 48);
        const availableHeight = Math.max(400, window.innerHeight - 230);
        const fitScale = fit === "width" ? availableWidth / base.width : Math.min(availableWidth / base.width, availableHeight / base.height);
        const viewport = pdfPage.getViewport({ scale: Math.max(0.3, Math.min(3.5, fitScale * zoom)) });
        const current = canvas.current;
        if (!current || !active) return;
        const context = current.getContext("2d");
        if (!context) throw new Error("Your browser could not create the page renderer.");
        current.width = Math.floor(viewport.width * devicePixelRatio);
        current.height = Math.floor(viewport.height * devicePixelRatio);
        current.style.width = `${viewport.width}px`;
        current.style.height = `${viewport.height}px`;
        const rendering = pdfPage.render({ canvas: current, canvasContext: context, viewport, transform: devicePixelRatio > 1 ? [devicePixelRatio, 0, 0, devicePixelRatio, 0, 0] : undefined });
        task.current = rendering;
        await rendering.promise;
      } catch (reason) {
        if (active && !(reason instanceof Error && reason.name === "RenderingCancelledException")) setError(reason instanceof Error ? reason.message : "Could not render this page.");
      }
    })();
    return () => { active = false; task.current?.cancel(); };
  }, [payload, page, zoom, fit, pdfReady]);

  useEffect(() => {
    if (!payload || payload.mode !== "images") return;
    let active = true;
    fetch(`/api/reader/${encodeURIComponent(productId)}?page=${page}`, { cache: "no-store" }).then(async (response) => {
      const data = await response.json() as { pageImageUrl?: string; error?: string };
      if (!response.ok || !data.pageImageUrl) throw new Error(data.error ?? "Could not load this page.");
      if (active) { setPageImageUrl(data.pageImageUrl); setPageImagePage(page); }
    }).catch((reason) => active && setError(reason instanceof Error ? reason.message : "Could not load this page."));
    return () => { active = false; };
  }, [payload, page, productId]);

  useEffect(() => {
    if (!payload || page < 1) return;
    const timeout = window.setTimeout(() => {
      void fetch(`/api/reader/${encodeURIComponent(productId)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ page }) });
    }, 500);
    return () => window.clearTimeout(timeout);
  }, [page, payload, productId]);

  const move = useCallback((delta: number) => setPage((current) => Math.max(1, Math.min(payload?.pages ?? current, current + delta))), [payload?.pages]);
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "ArrowRight") move(1);
      if (event.key === "ArrowLeft") move(-1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [move]);

  if (busy) return <div className="reader-state"><LoaderCircle className="spin" /> Preparing your book…</div>;
  if (error || !payload) {
    const readUnavailable = error.startsWith("Read not available.");
    return <div className="reader-state reader-error">
      {readUnavailable
        ? <><h1>Read not available</h1><p>{error.slice("Read not available. ".length)}</p></>
        : <p>{error || "This book is unavailable."}</p>}
      <a href="/my-library">Return to your library</a>
    </div>;
  }

  return <main className="reader-shell" ref={shell}>
    <header className="reader-topbar"><a href="/my-library" className="reader-back"><ArrowLeft size={17} /> Library</a><div><span className="reader-kicker">NOW READING</span><strong>{payload.title}</strong></div><button type="button" className="reader-icon" aria-label="Toggle full screen" onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : shell.current?.requestFullscreen())}><Expand size={17} /></button></header>
    <div className="reader-stage" onTouchStart={(event) => { swipeX.current = event.changedTouches[0]?.clientX ?? null; }} onTouchEnd={(event) => { const end = event.changedTouches[0]?.clientX; if (swipeX.current != null && end != null && Math.abs(end - swipeX.current) > 55) move(end < swipeX.current ? 1 : -1); swipeX.current = null; }}>
      <button className="reader-page-arrow" type="button" onClick={() => move(-1)} disabled={page <= 1} aria-label="Previous page"><ArrowLeft /></button>
      <div className="reader-page-wrap">{payload.mode === "images" ? (pageImagePage === page && pageImageUrl ? <Image className="reader-image-page" src={pageImageUrl} alt={`${payload.title}, page ${page}`} width={1200} height={1800} unoptimized style={{ transform: `scale(${zoom})` }} /> : <LoaderCircle className="reader-page-loading spin" aria-label="Loading page" />) : <canvas ref={canvas} aria-label={`Page ${page}`} />}<button className="reader-page-corner reader-corner-left" onClick={() => move(-1)} aria-label="Previous page" /><button className="reader-page-corner reader-corner-right" onClick={() => move(1)} aria-label="Next page" /></div>
      <button className="reader-page-arrow" type="button" onClick={() => move(1)} disabled={page >= payload.pages} aria-label="Next page"><ArrowRight /></button>
    </div>
    <footer className="reader-controls"><div className="reader-control-group"><button className="reader-icon" aria-label="Zoom out" onClick={() => setZoom((current) => Math.max(0.5, current - 0.15))}><Minus size={16} /></button><span>{Math.round(zoom * 100)}%</span><button className="reader-icon" aria-label="Zoom in" onClick={() => setZoom((current) => Math.min(2.5, current + 0.15))}><Plus size={16} /></button></div><div className="reader-page-input"><span>PAGE</span><input aria-label="Go to page" type="number" min={1} max={payload.pages} value={page} onChange={(event) => setPage(Math.max(1, Math.min(payload.pages, Number(event.target.value) || 1)))} /><span>/ {payload.pages}</span></div><div className="reader-control-group"><button className={`reader-fit ${fit === "width" ? "active" : ""}`} onClick={() => { setFit("width"); setZoom(1); }}><Scan size={15} /> Fit width</button><button className={`reader-fit ${fit === "page" ? "active" : ""}`} onClick={() => { setFit("page"); setZoom(1); }}>Fit page</button></div></footer>
  </main>;
}
