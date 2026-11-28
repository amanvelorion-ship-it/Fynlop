"use client";

import { ArrowDownToLine, ArrowRight, BookOpen, LoaderCircle, LogOut } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Product } from "../../types";

const pendingVerificationKey = "fynlop_pending_verification_email";

function getPendingVerificationEmail(): string | null {
  try {
    return window.sessionStorage.getItem(pendingVerificationKey);
  } catch {
    return null;
  }
}

function rememberPendingVerificationEmail(email: string) {
  try {
    window.sessionStorage.setItem(pendingVerificationKey, email.trim().toLowerCase());
  } catch {
    // Verification can continue in the current page even when browser storage is unavailable.
  }
}

function clearPendingVerificationEmail() {
  try {
    window.sessionStorage.removeItem(pendingVerificationKey);
  } catch {
    // Ignore storage restrictions; they must not block sign-in or confirmation.
  }
}

type Account = { id: string; email: string };
type AuthResponse = {
  user?: Account | null;
  confirmationRequired?: boolean;
  error?: string;
};
type LibraryState = "loading" | "ready";

export default function MyLibraryPage() {
  const [user, setUser] = useState<Account | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmationRequired, setConfirmationRequired] = useState(false);
  const [confirmationDigits, setConfirmationDigits] = useState<string[]>(Array(6).fill(""));
  const confirmationInputs = useRef<Array<HTMLInputElement | null>>([]);
  const [state, setState] = useState<LibraryState>("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [downloading, setDownloading] = useState<string | null>(null);

  async function loadLibrary() {
    const response = await fetch("/api/library");
    const payload: unknown = await response.json();
    if (!response.ok || !Array.isArray(payload)) {
      throw new Error(
        typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string"
          ? payload.error
          : "Could not load your library.",
      );
    }
    setProducts(payload as Product[]);
    setState("ready");
  }

  useEffect(() => {
    let active = true;
    const pendingEmail = getPendingVerificationEmail();
    fetch("/api/auth")
      .then(async (response) => {
        const payload = (await response.json()) as AuthResponse;
        if (!response.ok) throw new Error(payload.error ?? "Could not check your account.");
        if (!active) return;
        if (payload.user) {
          clearPendingVerificationEmail();
          setUser(payload.user);
          setEmail(payload.user.email);
          await loadLibrary();
        } else {
          if (pendingEmail) {
            setEmail(pendingEmail);
            setMode("sign-up");
            setConfirmationRequired(true);
            setNotice("Welcome back. Enter the verification code we sent to finish creating your account.");
          }
          setState("ready");
        }
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setError(reason instanceof Error ? reason.message : "Could not check your account.");
        if (pendingEmail) {
          setEmail(pendingEmail);
          setMode("sign-up");
          setConfirmationRequired(true);
        }
        setState("ready");
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (confirmationRequired) confirmationInputs.current[0]?.focus();
  }, [confirmationRequired]);

  function handleConfirmationInput(index: number, value: string) {
    const digits = value.replace(/\D/g, "").slice(0, 6);
    if (!digits) {
      setConfirmationDigits((current) => current.map((digit, i) => i === index ? "" : digit));
      return;
    }
    const next = Array(6).fill("") as string[];
    if (digits.length > 1) {
      digits.split("").forEach((digit, i) => { next[i] = digit; });
    } else {
      confirmationDigits.forEach((digit, i) => { next[i] = digit; });
      next[index] = digits;
    }
    setConfirmationDigits(next);
    const firstEmpty = next.findIndex((digit) => !digit);
    confirmationInputs.current[firstEmpty === -1 ? 5 : firstEmpty]?.focus();
  }

  function pasteConfirmationCode(event: React.ClipboardEvent<HTMLInputElement>) {
    const digits = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!digits) return;
    event.preventDefault();
    const next = Array(6).fill("") as string[];
    digits.split("").forEach((digit, index) => { next[index] = digit; });
    setConfirmationDigits(next);
    confirmationInputs.current[Math.min(digits.length, 5)]?.focus();
  }

  async function authenticate(action: "sign-in" | "sign-up"): Promise<AuthResponse> {
    const response = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, email, password }),
    });
    const payload = (await response.json()) as AuthResponse;
    if (!response.ok) throw new Error(payload.error ?? "Could not authenticate your account.");
    return payload;
  }

  async function resendConfirmationCode() {
    setBusy(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "resend", email }),
      });
      const payload = (await response.json()) as AuthResponse;
      if (!response.ok) throw new Error(payload.error ?? "Could not resend your verification code.");
      setNotice("A new verification code has been sent to your email.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not resend your verification code.");
    } finally {
      setBusy(false);
    }
  }

  async function submitAuth(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");

    try {
      if (confirmationRequired) {
        const code = confirmationDigits.join("");
        if (!/^\d{6}$/.test(code)) {
          setError("Enter all 6 digits from your verification email.");
          setBusy(false);
          return;
        }
        const response = await fetch("/api/auth", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "confirm", email, code }),
        });
        const confirmation = (await response.json()) as AuthResponse;
        if (!response.ok) throw new Error(confirmation.error ?? "Could not verify your email.");
        clearPendingVerificationEmail();
        setConfirmationRequired(false);
        setConfirmationDigits(Array(6).fill(""));
        setMode("sign-in");
        setPassword("");
        setNotice("Your email is verified. Sign in to open your library.");
        return;
      }

      const result = await authenticate(mode);
      if (result.confirmationRequired) {
        rememberPendingVerificationEmail(email);
        setConfirmationRequired(true);
        setConfirmationDigits(Array(6).fill(""));
        setNotice(
          mode === "sign-up"
            ? "Check your inbox for the verification code. If you already started signup, a new code was sent."
            : "This account needs email verification. Enter your code or request a new one below.",
        );
      } else if (result.user) {
        clearPendingVerificationEmail();
        setConfirmationRequired(false);
        setUser(result.user);
        setEmail(result.user.email);
        window.dispatchEvent(new Event("fynlop-auth-change"));
        await loadLibrary();
        setNotice(mode === "sign-up" ? "Your account is ready." : "Welcome back.");
      } else {
        throw new Error("Cognito did not return an authenticated account.");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not authenticate your account.");
    } finally {
      setBusy(false);
    }
  }

  async function downloadProduct(productId: string) {
    setDownloading(productId);
    setError("");

    try {
      const response = await fetch(`/api/download/${encodeURIComponent(productId)}`, {
        method: "POST",
      });
      const payload = (await response.json()) as { signedUrl?: string; error?: string };
      if (!response.ok || !payload.signedUrl) {
        throw new Error(payload.error ?? "Could not prepare your download.");
      }
      window.location.assign(payload.signedUrl);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Download could not be prepared.");
    } finally {
      setDownloading(null);
    }
  }

  async function signOut() {
    try {
      const response = await fetch("/api/auth", { method: "DELETE" });
      if (!response.ok) throw new Error("Could not sign out.");
      clearPendingVerificationEmail();
      setUser(null);
      setProducts([]);
      window.dispatchEvent(new Event("fynlop-auth-change"));
      setNotice("You have signed out.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not sign out.");
    }
  }

  return (
    <main className="page-shell page-width">
      <header className="library-heading">
        <p className="eyebrow"><span className="eyebrow-mark" /> YOUR DIGITAL BOOKSHELF</p>
        <h1>My <em>library.</em></h1>
      </header>

      {state === "loading" ? (
        <div className="library-empty"><LoaderCircle className="spin" size={22} /><p>Opening your bookshelf…</p></div>
      ) : user ? (
        <section className="library-content">
          <div className="section-heading">
            <div>
              <p className="eyebrow">SIGNED IN AS {user.email.toUpperCase()}</p>
              <h2>Stories collected.</h2>
            </div>
            <button className="hero-secondary" onClick={signOut}><LogOut size={15} /> Sign out</button>
          </div>
          {error && <p className="checkout-error" role="alert">{error}</p>}
          {notice && <p className="checkout-success" role="status">{notice}</p>}
          {products.length ? (
            <>
              <div className="section-heading">
                <div>
                  <p className="eyebrow"><span className="eyebrow-mark" /> PREVIOUS PURCHASES</p>
                  <h2>Books you own.</h2>
                </div>
              </div>
              <div className="library-list">
                {products.map((product) => (
                  <article className="library-item" key={product.id}>
                    <div
                      className="library-cover"
                      role="img"
                      aria-label={`${product.title} cover`}
                      style={{ backgroundImage: `url("${product.cover_image_url}")` }}
                    />
                    <div>
                      <h2>{product.title}</h2>
                      <p>{product.category} · by {product.author}</p>
                      {product.deleted_content ? <p className="library-availability">This title and its stored file were removed by the store administrator. Your purchase history remains available, but online reading and downloads are no longer available.</p> : (product.archived || product.published === false) && <p className="library-availability">This title is no longer listed in the storefront. Download and save your own copy after purchase.</p>}
                      {!product.deleted_content && <a className="button button-secondary" href={`/reader/${encodeURIComponent(product.id)}`}><BookOpen size={16} /> Read online</a>}
                      {product.has_pdf !== false && !product.deleted_content && <button
                        className="button button-gold"
                        onClick={() => void downloadProduct(product.id)}
                        disabled={downloading === product.id || product.deleted_content}
                      >
                        {downloading === product.id ? "Preparing download…" : "Download PDF"}
                        {downloading === product.id ? <LoaderCircle className="spin" size={16} /> : <ArrowDownToLine size={16} />}
                      </button>}
                    </div>
                  </article>
                ))}
              </div>
            </>
          ) : null}
        </section>
      ) : (
        <section className="auth-layout">
          <div className="auth-panel">
            <p className="eyebrow"><span className="eyebrow-mark" /> YOUR STORIES, TO KEEP</p>
            <h2>{confirmationRequired ? "Verify your email." : mode === "sign-in" ? "Welcome back." : "Join the story."}</h2>
            <form onSubmit={submitAuth}>
              <div>
                <label className="checkout-label" htmlFor="account-email">Email address</label>
                <input
                  className="form-control"
                  id="account-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  readOnly={confirmationRequired}
                />
              </div>
              {confirmationRequired ? (
                <fieldset className="verification-code-fieldset">
                  <legend className="checkout-label">Email verification code</legend>
                  <div className="verification-code-inputs" role="group" aria-label="6-digit email verification code">
                    {confirmationDigits.map((digit, index) => (
                      <input
                        key={index}
                        ref={(element) => { confirmationInputs.current[index] = element; }}
                        className="form-control"
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={6}
                        autoComplete={index === 0 ? "one-time-code" : "off"}
                        aria-label={`Digit ${index + 1} of 6`}
                        value={digit}
                        onChange={(event) => handleConfirmationInput(index, event.target.value)}
                        onPaste={pasteConfirmationCode}
                        onKeyDown={(event) => {
                          if (event.key === "Backspace" && !digit && index > 0) {
                            confirmationInputs.current[index - 1]?.focus();
                          } else if (event.key === "ArrowLeft" && index > 0) {
                            event.preventDefault();
                            confirmationInputs.current[index - 1]?.focus();
                          } else if (event.key === "ArrowRight" && index < 5) {
                            event.preventDefault();
                            confirmationInputs.current[index + 1]?.focus();
                          }
                        }}
                        required
                      />
                    ))}
                  </div>
                  <p className="checkout-help">Enter the 6-digit code from your email. You can paste the full code into any box.</p>
                </fieldset>
              ) : (
                <div>
                  <label className="checkout-label" htmlFor="account-password">Password</label>
                  <input
                    className="form-control"
                    id="account-password"
                    type="password"
                    autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
                    minLength={8}
                    required
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </div>
              )}
              {error && <p className="checkout-error" role="alert">{error}</p>}
              {notice && <p className="checkout-success" role="status">{notice}</p>}
              <button className="button button-gold" type="submit" disabled={busy || (confirmationRequired && confirmationDigits.join("").length !== 6)}>
                {busy ? "One moment…" : confirmationRequired ? "Verify email" : mode === "sign-in" ? "Sign in" : "Create account"}
                {busy ? <LoaderCircle className="spin" size={16} /> : <ArrowRight size={16} />}
              </button>
              {confirmationRequired && (
                <>
                  <p className="auth-switch">
                    Didn’t receive the code?{" "}
                    <button type="button" onClick={resendConfirmationCode} disabled={busy}>
                      Resend verification code
                    </button>
                  </p>
                  <p className="auth-switch">
                    Already verified?{" "}
                    <button type="button" onClick={() => {
                      setConfirmationRequired(false);
                      setConfirmationDigits(Array(6).fill(""));
                      setMode("sign-in");
                      setError("");
                      setNotice("Sign in with your password to continue.");
                    }}>
                      Sign in
                    </button>
                  </p>
                </>
              )}
            </form>
            {!confirmationRequired && (
              <p className="auth-switch">
                {mode === "sign-in" ? "New to Fynlop?" : "Already have an account?"}{" "}
                <button onClick={() => { setMode(mode === "sign-in" ? "sign-up" : "sign-in"); setError(""); setNotice(""); }}>
                  {mode === "sign-in" ? "Create an account" : "Sign in"}
                </button>
              </p>
            )}
          </div>
        </section>
      )}
    </main>
  );
}
