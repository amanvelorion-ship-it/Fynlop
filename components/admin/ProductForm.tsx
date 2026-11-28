"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useEffect, useMemo, useState, useTransition, type FormEvent } from "react";
import { createProduct, type AdminLoginState } from "../../app/admin/actions";

type SignedUpload = { key: string; url: string; contentType: string };
type SignedUploadSet = {
  productId: string;
  cover: SignedUpload;
  pdf: SignedUpload | null;
  previews: SignedUpload[];
  pages: SignedUpload[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isSignedUpload(value: unknown): value is SignedUpload {
  return (
    isRecord(value) &&
    typeof value.key === "string" &&
    typeof value.url === "string" &&
    typeof value.contentType === "string"
  );
}

function isSignedUploadSet(value: unknown): value is SignedUploadSet {
  return (
    isRecord(value) &&
    typeof value.productId === "string" &&
    isSignedUpload(value.cover) &&
    (value.pdf === null || isSignedUpload(value.pdf)) &&
    Array.isArray(value.previews) &&
    value.previews.every(isSignedUpload) &&
    Array.isArray(value.pages) && value.pages.every(isSignedUpload)
  );
}

async function responseError(response: Response, action: string): Promise<string> {
  const text = await response.text();
  try {
    const payload: unknown = JSON.parse(text);
    if (isRecord(payload) && typeof payload.error === "string") return payload.error;
  } catch {
    return `${action} failed (HTTP ${response.status}).`;
  }
  return `${action} failed (HTTP ${response.status}).`;
}

async function uploadFile(file: File, upload: SignedUpload): Promise<void> {
  let response: Response;
  try {
    response = await fetch(upload.url, {
      method: "PUT",
      headers: { "Content-Type": upload.contentType },
      body: file,
    });
  } catch {
    throw new Error(`Could not reach storage while uploading ${file.name}. Check the bucket CORS setup and retry.`);
  }
  if (!response.ok) {
    throw new Error(`Could not upload ${file.name} to storage (HTTP ${response.status}).`);
  }
}

export default function ProductForm() {
  const [state, setState] = useState<AdminLoginState & { success?: string; productId?: string }>({});
  const [pending, startTransition] = useTransition();
  const [pageFiles, setPageFiles] = useState<File[]>([]);
  const [draggedPage, setDraggedPage] = useState<number | null>(null);
  const [previewFiles, setPreviewFiles] = useState<File[]>([]);
  const [draggedPreview, setDraggedPreview] = useState<number | null>(null);
  const pagePreviews = useMemo(() => pageFiles.map((file) => ({ file, url: URL.createObjectURL(file) })), [pageFiles]);
  const storefrontPreviews = useMemo(() => previewFiles.map((file) => ({ file, url: URL.createObjectURL(file) })), [previewFiles]);
  useEffect(() => () => pagePreviews.forEach((page) => URL.revokeObjectURL(page.url)), [pagePreviews]);
  useEffect(() => () => storefrontPreviews.forEach((preview) => URL.revokeObjectURL(preview.url)), [storefrontPreviews]);

  function movePreview(from: number, to: number) {
    setPreviewFiles((items) => {
      if (from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
      const next = [...items];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const title = String(formData.get("title") ?? "").trim();
    const cover = formData.get("cover");
    const pdf = formData.get("pdf");
    const previews = previewFiles;
    const orderedPages = pageFiles;
    formData.delete("cover");
    formData.delete("pdf");
    formData.delete("previews");

    if (!(cover instanceof File) || (!(pdf instanceof File) && !orderedPages.length)) {
      setState({ error: "Add a cover and either a PDF edition or at least one ordered page image." });
      return;
    }
    if (previews.length < 3 || previews.length > 5) {
      setState({ error: "Choose between 3 and 5 preview pages for the storefront." });
      return;
    }

    startTransition(async () => {
      setState({});
      let productId = "";
      try {
        const prepareResponse = await fetch("/api/admin/product-uploads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title,
            cover: { size: cover.size, type: cover.type },
            pdf: pdf instanceof File ? { size: pdf.size, type: pdf.type } : undefined,
            previews: previews.map((file) => ({ size: file.size, type: file.type })),
            pages: orderedPages.map((file) => ({ size: file.size, type: file.type })),
          }),
        });
        if (!prepareResponse.ok) {
          throw new Error(await responseError(prepareResponse, "Could not prepare uploads"));
        }
        const payload: unknown = await prepareResponse.json();
        if (!isSignedUploadSet(payload)) {
          throw new Error("The upload service returned an invalid response. Please try again.");
        }
        productId = payload.productId;

        const uploadResults = await Promise.allSettled([
          uploadFile(cover, payload.cover),
          ...(pdf instanceof File && payload.pdf ? [uploadFile(pdf, payload.pdf)] : []),
          ...previews.map((file, index) => {
            const upload = payload.previews[index];
            if (!upload) throw new Error("The upload service did not prepare a preview upload.");
            return uploadFile(file, upload);
          }),
          ...orderedPages.map((file, index) => {
            const upload = payload.pages[index];
            if (!upload) throw new Error("The upload service did not prepare this book page.");
            return uploadFile(file, upload);
          }),
        ]);
        const failedUpload = uploadResults.find(
          (result): result is PromiseRejectedResult => result.status === "rejected",
        );
        if (failedUpload) throw failedUpload.reason;

        formData.set("product_id", payload.productId);
        formData.set("pages", String(orderedPages.length || formData.get("pages") || 1));
        formData.set("cover_key", payload.cover.key);
        formData.set("pdf_key", payload.pdf?.key ?? "");
        payload.previews.forEach((upload) => formData.append("preview_key", upload.key));
        payload.pages.forEach((upload) => formData.append("page_key", upload.key));

        const result = await createProduct({}, formData);
        if (result.error) throw new Error(result.error);
        setState(result);
        setPreviewFiles([]);
        setPageFiles([]);
        form.reset();
      } catch (error) {
        const message = error instanceof Error ? error.message : "Product upload failed.";
        if (productId) {
          try {
            const cleanupResponse = await fetch("/api/admin/product-uploads", {
              method: "DELETE",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ productId }),
            });
            if (cleanupResponse.status === 409) {
              setState({ error: `${message} The product may already be saved. Check the product list before retrying.` });
              return;
            }
            if (!cleanupResponse.ok) {
              throw new Error(await responseError(cleanupResponse, "Upload cleanup failed"));
            }
          } catch {
            setState({ error: `${message} Incomplete files may remain in storage; please contact support if the problem continues.` });
            return;
          }
        }
        setState({ error: message });
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="admin-product-form" aria-busy={pending}>
      <div className="admin-setting-panel">
        <div className="admin-form-grid">
          <label className="wide">Title<input className="admin-input" name="title" required maxLength={100} /></label>
          <label className="wide">Description<textarea className="admin-textarea" name="description" required maxLength={5000} /></label>
          <label>Category
            <select className="admin-select" name="category" defaultValue="Comics">
              <option>Comics</option><option>Books</option>
            </select>
          </label>
          <label>Author<input className="admin-input" name="author" required maxLength={120} /></label>
          <label>Price (USD)<input className="admin-input" name="price_usd" type="number" min="0.01" step="0.01" placeholder="9.99" required /></label>
          <label>Discounted price (optional)<input className="admin-input" name="discount_price_usd" type="number" min="0.01" step="0.01" placeholder="7.99" /></label>
          <label>Pages<input className="admin-input" name="pages" type="number" min="1" step="1" required /></label>
          <label className="admin-switch-row">
            <input type="checkbox" name="featured" />
            Mark as featured
          </label>
        </div>
      </div>
      <div className="admin-setting-panel">
        <h2>Cover and digital edition</h2>
        <p className="admin-muted">Paid products remain in a customer’s library permanently.</p>
        <div className="admin-form-grid">
          <label className="admin-upload">Cover image (JPG, PNG, WebP · 1600 × 2400 px recommended · max 50 MB)
            <input name="cover" type="file" accept="image/jpeg,image/png,image/webp" required />
          </label>
          <label className="admin-upload">PDF edition (optional · max 100 MB)
            <input name="pdf" type="file" accept="application/pdf,.pdf" />
          </label>
          <label className="admin-upload wide">Or upload ordered page images (JPG, PNG, WebP · max 100 MB each · up to 200)
            <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => setPageFiles((current) => [...current, ...Array.from(event.target.files ?? [])].slice(0, 200))} />
          </label>
          {pagePreviews.length > 0 && <div className="book-page-sorter wide" aria-label="Uploaded page order">
            {pagePreviews.map((page, index) => <div key={`${page.file.name}-${index}`} draggable onDragStart={() => setDraggedPage(index)} onDragOver={(event) => event.preventDefault()} onDrop={() => { if (draggedPage === null || draggedPage === index) return; setPageFiles((items) => { const next = [...items]; const [item] = next.splice(draggedPage, 1); next.splice(index, 0, item); return next; }); setDraggedPage(null); }}>
              <img src={page.url} alt={`Page ${index + 1} preview`} /><strong>{String(index + 1).padStart(2, "0")}</strong><span>{page.file.name}</span>
              <button type="button" aria-label={`Remove page ${index + 1}`} onClick={() => setPageFiles((items) => items.filter((_, pageIndex) => pageIndex !== index))}>Remove</button>
            </div>)}
          </div>}
          <label className="admin-upload wide">Preview pages (choose 3–5 · JPG, PNG, WebP · max 50 MB each)
            <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => {
              const incoming = Array.from(event.currentTarget.files ?? []);
              const remaining = Math.max(0, 5 - previewFiles.length);
              if (incoming.length > remaining) {
                setState({ error: "You can add up to 5 preview pages. Remove a page before adding another." });
              } else if (incoming.length) {
                setState((current) => ({ ...current, error: undefined }));
              }
              setPreviewFiles((current) => [...current, ...incoming.slice(0, remaining)]);
              event.currentTarget.value = "";
            }} />
          </label>
          {storefrontPreviews.length > 0 && <>
            <p className="admin-muted wide">Storefront preview · drag pages to set their display order. Use the arrows for precise positioning.</p>
            <div className="book-page-sorter preview-page-sorter wide" aria-label="Storefront preview order">
              {storefrontPreviews.map((preview, index) => <div
                className="preview-image-card"
                key={`${preview.file.name}-${index}`}
                draggable
                onDragStart={() => setDraggedPreview(index)}
                onDragOver={(event) => event.preventDefault()}
                onDrop={() => {
                  if (draggedPreview !== null) movePreview(draggedPreview, index);
                  setDraggedPreview(null);
                }}
                onDragEnd={() => setDraggedPreview(null)}
              >
                <img src={preview.url} alt={`Storefront preview page ${index + 1}`} />
                <strong>Preview {String(index + 1).padStart(2, "0")}</strong>
                <span>{preview.file.name}</span>
                <div className="preview-order-actions">
                  <button type="button" aria-label={`Move preview ${index + 1} left`} disabled={index === 0} onClick={() => movePreview(index, index - 1)}>← Move left</button>
                  <button type="button" aria-label={`Move preview ${index + 1} right`} disabled={index === storefrontPreviews.length - 1} onClick={() => movePreview(index, index + 1)}>Move right →</button>
                  <button type="button" aria-label={`Remove preview ${index + 1}`} onClick={() => setPreviewFiles((items) => items.filter((_, previewIndex) => previewIndex !== index))}>Remove</button>
                </div>
              </div>)}
            </div>
          </>}
        </div>
        <p className="admin-muted">Set the one-time catalog price in USD. Customers can download the PDF when supplied or read ordered page images online. Ask customers to save their own downloaded copies.</p>
      </div>
      {state.error && <p className="admin-error" role="alert">{state.error}</p>}
      {state.success && (
        <p className="admin-message" role="status">
          {state.success} <Link href="/admin/products">View products <ArrowRight size={14} /></Link>
        </p>
      )}
      <button className="admin-button admin-button-primary" disabled={pending}>
        {pending ? "Uploading and saving…" : "Create product"}
      </button>
    </form>
  );
}
