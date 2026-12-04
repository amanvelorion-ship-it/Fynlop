"use client";

export default function CheckoutInProgressNotice({ checkoutUrl }: { checkoutUrl?: string }) {
  return (
    <div className="checkout-session-notice" role="status">
      <p>A checkout for this book is already in progress.</p>
      {checkoutUrl && (
        <div className="checkout-session-actions">
          <a className="button button-gold" href={checkoutUrl}>
            Resume checkout →
          </a>
        </div>
      )}
      <p className="checkout-session-message">
        {checkoutUrl
          ? "A new checkout can start after this session is confirmed unpaid or expired. Resume it above, or contact support if it remains stuck."
          : "We could not recover the checkout link. Please contact support so we can check its payment status."}
      </p>
    </div>
  );
}
